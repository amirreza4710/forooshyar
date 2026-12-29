import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { and, asc, eq } from "drizzle-orm";
import { auditLogsTable, collectionsTable, customersTable, db, pool } from "@workspace/db";
import app from "../app";
import { getHistory } from "../lib/notifications";
import { cleanup, createTestCustomer, createTestProduct, createTestUser, getTestOrg, tokenFor } from "../test/fixtures";

type Waiting = { pid: number; blockers: number[] };
type HttpRequest = ReturnType<ReturnType<typeof request>["patch"]>;

// Observe actual PostgreSQL lock waits, not a guessed delay. A request reaches
// this specific lock only after its initial active-collection lookup.
async function waitForCustomerLock(blocker: number, exclude: number[] = []): Promise<Waiting> {
  const deadline = Date.now() + 6_000;
  while (Date.now() < deadline) {
    const result = await pool.query<Waiting>(
      "SELECT pid, pg_blocking_pids(pid) AS blockers FROM pg_stat_activity " +
      "WHERE datname = current_database() AND wait_event_type = 'Lock' " +
      "AND query ILIKE 'SELECT id FROM customers WHERE id = % FOR UPDATE'",
    );
    const waiting = result.rows.find(row => !exclude.includes(row.pid) && row.blockers.includes(blocker));
    if (waiting) return waiting;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error("Expected application customer lock wait was not observed");
}

// Hold the same customer lock as the routes. In PostgreSQL the observed first
// waiter holds/queues for the tuple before the second; require the second's
// blocking chain to include the first, then release the external lock.
async function orderedRace(
  customerId: number,
  organizationId: number,
  first: () => HttpRequest,
  second: () => HttpRequest,
) {
  const lock = await pool.connect();
  const started: Promise<request.Response>[] = [];
  function launch(makeRequest: () => HttpRequest) {
    const response = Promise.resolve(makeRequest().timeout({ response: 16_000, deadline: 18_000 }));
    // Avoid an unhandled rejection while observing lock waits; await below/finally.
    void response.catch(() => {});
    started.push(response);
    return response;
  }
  let held = false;
  try {
    await lock.query("BEGIN");
    held = true;
    const result = await lock.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    const holder = result.rows[0]!.pid;
    const row = await lock.query("SELECT id FROM customers WHERE id = $1 AND organization_id = $2 FOR UPDATE", [customerId, organizationId]);
    expect(row.rowCount).toBe(1);

    const a = launch(first);
    const waitA = await waitForCustomerLock(holder, [holder]);
    const b = launch(second);
    const waitB = await waitForCustomerLock(waitA.pid, [holder, waitA.pid]);
    expect(waitA.pid).not.toBe(waitB.pid);
    // Only synthetic process IDs; this receipt demonstrates the wait ordering.
    console.info("collection lock barrier", { holder, first: waitA.pid, firstBlockers: waitA.blockers, second: waitB.pid, secondBlockers: waitB.blockers });
    await lock.query("COMMIT");
    held = false;
    return await Promise.all([a, b]);
  } finally {
    try {
      if (held) await lock.query("ROLLBACK");
    } finally {
      lock.release();
      await Promise.allSettled(started);
    }
  }
}

describe("collections: authorization is current under the customer lock", () => {
  const userIds: number[] = [];
  const customerIds: number[] = [];
  const productIds: number[] = [];
  const orderIds: number[] = [];
  const collectionIds: number[] = [];
  let organizationId: number;

  afterEach(async () => {
    // Remove only audit rows for the exact synthetic collection IDs.
    for (const id of collectionIds) {
      await db.delete(auditLogsTable).where(and(
        eq(auditLogsTable.organizationId, organizationId),
        eq(auditLogsTable.entity, "collection"),
        eq(auditLogsTable.entityId, String(id)),
      ));
    }
    await cleanup({
      collectionIds: collectionIds.splice(0),
      orderIds: orderIds.splice(0),
      productIds: productIds.splice(0),
      customerIds: customerIds.splice(0),
      userIds: userIds.splice(0),
    });
  });

  async function setup(method: "CASH" | "CARD" | "CHEQUE" = "CASH") {
    const org = await getTestOrg();
    organizationId = org.id;
    const rep = await createTestUser("نماینده فروش");
    userIds.push(rep.id);
    const finance = await createTestUser("حسابدار");
    userIds.push(finance.id);
    const customer = await createTestCustomer("TEST-collection-concurrency");
    customerIds.push(customer.id);
    const product = await createTestProduct(20, 10_000);
    productIds.push(product.id);
    const repToken = tokenFor(rep, org.id);
    const financeToken = tokenFor(finance, org.id);
    const order = await request(app).post("/api/orders")
      .set("Authorization", `Bearer ${repToken}`)
      .send({ customerId: customer.id, paymentMethod: "CREDIT", items: [{ productId: product.id, productName: product.name, qty: 10, price: 10_000 }] });
    expect(order.status).toBe(201);
    orderIds.push(order.body.id);
    const collection = await request(app).post("/api/collections")
      .set("Authorization", `Bearer ${repToken}`)
      .send({ customerId: customer.id, orderId: order.body.id, method, amount: 40_000, notes: "TEST-original", ...(method === "CHEQUE" ? { chequeNumber: "TEST-123" } : {}) });
    expect(collection.status).toBe(201);
    collectionIds.push(collection.body.id);
    expect(collection.body.status).toBe("PENDING");
    const id: number = collection.body.id;
    const path = `/api/collections/${id}`;
    const readRow = async () => (await db.select().from(collectionsTable).where(and(eq(collectionsTable.id, id), eq(collectionsTable.organizationId, org.id))))[0];
    const audit = () => db.select().from(auditLogsTable).where(and(
      eq(auditLogsTable.organizationId, org.id),
      eq(auditLogsTable.entity, "collection"),
      eq(auditLogsTable.entityId, String(id)),
    )).orderBy(asc(auditLogsTable.id));
    const notifications = () => getHistory().filter(n => n.meta?.collectionId === id);
    const patch = (token: string, data: object) => request(app).patch(path).set("Authorization", `Bearer ${token}`).send(data);
    const remove = () => request(app).delete(path).set("Authorization", `Bearer ${financeToken}`);
    const approve = () => patch(financeToken, { status: "CLEARED" });
    const race = (a: () => HttpRequest, b: () => HttpRequest) => orderedRace(customer.id, org.id, a, b);
    async function assertLedger(cleared: boolean) {
      const [current] = await db.select().from(customersTable).where(eq(customersTable.id, customer.id));
      expect(current?.balance).toBe(cleared ? 60_000 : 100_000);
      const summary = await request(app).get("/api/commissions/summary").set("Authorization", `Bearer ${repToken}`);
      expect(summary.status).toBe(200);
      expect(summary.body).toHaveLength(1);
      expect(summary.body[0]).toMatchObject({
        userId: rep.id, validSalesTotal: 100_000,
        clearedCollectionsTotal: cleared ? 40_000 : 0,
        earnedCommission: cleared ? 800 : 0,
      });
    }
    const beforeAudit = await audit();
    expect(beforeAudit.map(row => row.action)).toEqual(["COLLECTION_CREATE"]);
    const beforeNotifications = notifications();
    expect(beforeNotifications.map(row => row.type)).toEqual(["collection_created"]);
    await assertLedger(false);
    return { id, readRow, audit, notifications, patch, remove, approve, race, repToken, financeToken, finance, beforeAudit, beforeNotifications, assertLedger, code: collection.body.code };
  }

  it.each(["CASH", "CARD"] as const)("rejects stale %s representative notes after finance approves", async method => {
    const f = await setup(method);
    const [approved, edited] = await f.race(f.approve, () => f.patch(f.repToken, { notes: "TEST-stale" }));
    expect.soft(approved.status).toBe(200);
    expect.soft(edited.status).toBe(403);
    expect.soft(edited.body).toEqual({ error: expect.stringContaining("فقط توسط واحد مالی") });
    expect.soft(await f.readRow()).toMatchObject({ status: "CLEARED", notes: "TEST-original", deletedAt: null });
    await f.assertLedger(true);
    const rows = await f.audit();
    expect.soft(rows.slice(0, f.beforeAudit.length)).toEqual(f.beforeAudit);
    expect.soft(rows.slice(f.beforeAudit.length).map(row => ({ action: row.action, userId: row.userId, details: JSON.parse(row.details!) }))).toEqual([
      { action: "COLLECTION_UPDATE", userId: f.finance.id, details: { code: f.code, status: "CLEARED" } },
    ]);
    expect.soft(f.notifications()).toEqual(f.beforeNotifications);
  });

  it("returns 404 for an approval queued behind soft deletion", async () => {
    const f = await setup();
    const [deleted, approved] = await f.race(f.remove, f.approve);
    expect.soft(deleted.status).toBe(204);
    expect.soft(approved.status).toBe(404);
    expect.soft(approved.body).toEqual({ error: "رکورد وصولی یافت نشد" });
    expect.soft(await f.readRow()).toMatchObject({ status: "PENDING", notes: "TEST-original", deletedAt: expect.any(Date) });
    await f.assertLedger(false);
    const rows = await f.audit();
    expect.soft(rows.slice(0, f.beforeAudit.length)).toEqual(f.beforeAudit);
    expect.soft(rows.slice(f.beforeAudit.length).map(row => row.action)).toEqual(["COLLECTION_DELETE"]);
    expect.soft(f.notifications()).toEqual(f.beforeNotifications);
  });

  it("allows approval followed by an authorized deletion and restores ledger once", async () => {
    const f = await setup("CARD");
    const [approved, deleted] = await f.race(f.approve, f.remove);
    expect(approved.status).toBe(200);
    expect(deleted.status).toBe(204);
    expect(await f.readRow()).toMatchObject({ status: "CLEARED", notes: "TEST-original", deletedAt: expect.any(Date) });
    await f.assertLedger(false);
    expect((await f.audit()).map(row => row.action)).toEqual(["COLLECTION_CREATE", "COLLECTION_UPDATE", "COLLECTION_DELETE"]);
    expect(f.notifications()).toEqual(f.beforeNotifications);
  });

  it("serializes repeated concurrent approval without double balance or commission", async () => {
    const f = await setup("CARD");
    const [first, second] = await f.race(f.approve, f.approve);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await f.readRow()).toMatchObject({ status: "CLEARED", notes: "TEST-original", deletedAt: null });
    await f.assertLedger(true);
    expect((await f.audit()).map(row => row.action)).toEqual(["COLLECTION_CREATE", "COLLECTION_UPDATE", "COLLECTION_UPDATE"]);
    expect(f.notifications()).toEqual(f.beforeNotifications);
  });

  it("returns 404 on the second queued delete without repeated audit or effects", async () => {
    const f = await setup();
    expect.soft((await f.approve()).status).toBe(200);
    await f.assertLedger(true);
    const before = await f.audit();
    const [first, second] = await f.race(f.remove, f.remove);
    expect.soft(first.status).toBe(204);
    expect.soft(second.status).toBe(404);
    expect.soft(second.body).toEqual({ error: "رکورد وصولی یافت نشد" });
    expect.soft(await f.readRow()).toMatchObject({ status: "CLEARED", notes: "TEST-original", deletedAt: expect.any(Date) });
    await f.assertLedger(false);
    const rows = await f.audit();
    expect.soft(rows.slice(0, before.length)).toEqual(before);
    expect.soft(rows.slice(before.length).map(row => row.action)).toEqual(["COLLECTION_DELETE"]);
    expect.soft(f.notifications()).toEqual(f.beforeNotifications);
  });

  it("does not broadcast or audit a cheque bounce queued behind deletion", async () => {
    const f = await setup("CHEQUE");
    const [deleted, bounced] = await f.race(f.remove, () => f.patch(f.financeToken, { status: "BOUNCED" }));
    expect.soft(deleted.status).toBe(204);
    expect.soft(bounced.status).toBe(404);
    expect.soft(bounced.body).toEqual({ error: "رکورد وصولی یافت نشد" });
    expect.soft(await f.readRow()).toMatchObject({ status: "PENDING", notes: "TEST-original", deletedAt: expect.any(Date) });
    await f.assertLedger(false);
    expect.soft((await f.audit()).map(row => row.action)).toEqual(["COLLECTION_CREATE", "COLLECTION_DELETE"]);
    expect.soft(f.notifications()).toEqual(f.beforeNotifications);
  });
});
