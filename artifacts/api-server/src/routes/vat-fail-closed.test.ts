import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq } from "drizzle-orm";
import {
  auditLogsTable,
  customersTable,
  db,
  invoiceSequencesTable,
  ordersTable,
  organizationsTable,
  productsTable,
  userOrganizationsTable,
  usersTable,
  visitsTable,
} from "@workspace/db";
import app from "../app";
import { defaultMembershipRole } from "../lib/organizations";
import { cleanup, tokenFor } from "../test/fixtures";

describe("invalid persisted organization VAT fails closed", () => {
  it.each(["orders", "sync"] as const)("rejects %s and leaves financial writes uncommitted", async (route) => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      productIds: [] as number[],
      orderIds: [] as number[],
      visitIds: [] as number[],
    };
    const role = "مدیر عامل";
    const tag = randomUUID();

    async function captureWrites(actorId: number, customerId: number) {
      // Both IDs belong only to this test; include soft-deletes and even a wrong org.
      const orders = await db.select().from(ordersTable)
        .where(and(eq(ordersTable.userId, actorId), eq(ordersTable.customerId, customerId)));
      ids.orderIds = orders.map((row) => row.id);
      const visits = await db.select().from(visitsTable)
        .where(and(eq(visitsTable.userId, actorId), eq(visitsTable.customerId, customerId)));
      ids.visitIds = visits.map((row) => row.id);
      return { orders, visits };
    }

    let attemptedWrite: { actorId: number; customerId: number } | undefined;
    try {
      // Deliberately simulate invalid persisted state, not a management API input.
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-VAT-FAIL-CLOSED-ORG-${tag}`, vatRate: 101 }).returning();
      ids.organizationIds.push(org!.id);
      expect(org!.vatRate).toBe(101);

      const [actor] = await db.insert(usersTable).values({
        username: `test_vat_fail_closed_${tag}`,
        password: "not-a-real-hash",
        name: "Synthetic VAT actor",
        role,
        organizationId: org!.id,
      }).returning();
      ids.userIds.push(actor!.id);
      await db.insert(userOrganizationsTable).values({
        userId: actor!.id, organizationId: org!.id,
        role: defaultMembershipRole(role),
        approvedBy: actor!.id, approvedAt: new Date(),
      });

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-VAT-FAIL-CLOSED-CUST-${tag}`,
        name: "Synthetic VAT customer",
        phone: "0000000000",
        organizationId: org!.id,
        balance: 0,
      }).returning();
      ids.customerIds.push(customer!.id);

      const [product] = await db.insert(productsTable).values({
        code: `TEST-VAT-FAIL-CLOSED-PROD-${tag}`,
        name: "Synthetic VAT product",
        category: "TEST",
        price: 10_000,
        stock: 100,
        organizationId: org!.id,
      }).returning();
      ids.productIds.push(product!.id);

      let visitId: number | undefined;
      if (route === "orders") {
        const [visit] = await db.insert(visitsTable).values({
          code: `TEST-VAT-FAIL-CLOSED-VIS-${tag}`,
          organizationId: org!.id,
          customerId: customer!.id,
          customerName: customer!.name,
          userId: actor!.id,
          repName: actor!.name,
          status: "COMPLETED",
          result: "NO_ORDER",
        }).returning();
        ids.visitIds.push(visit!.id);
        visitId = visit!.id;
      }

      async function snapshot() {
        const { orders, visits } = await captureWrites(actor!.id, customer!.id);
        const [productRow] = await db.select().from(productsTable)
          .where(eq(productsTable.id, product!.id));
        const [customerRow] = await db.select().from(customersTable)
          .where(eq(customersTable.id, customer!.id));
        const audit = await db.select().from(auditLogsTable)
          .where(eq(auditLogsTable.organizationId, org!.id));
        const sequences = await db.select().from(invoiceSequencesTable)
          .where(eq(invoiceSequencesTable.organizationId, org!.id));
        return { orders, visits, productRow, customerRow, audit, sequences };
      }

      const before = await snapshot();
      expect(before.orders).toEqual([]);
      expect(before.visits).toHaveLength(route === "orders" ? 1 : 0);
      if (route === "orders") {
        expect(before.visits[0]).toMatchObject({ id: visitId, orderId: null, result: "NO_ORDER" });
      }
      expect(before.productRow?.stock).toBe(100);
      expect(before.customerRow?.balance).toBe(0);
      expect(before.audit).toEqual([]);
      expect(before.sequences).toEqual([]);

      const order = {
        customerId: customer!.id,
        paymentMethod: "CREDIT",
        items: [{ productId: product!.id, productName: product!.name, qty: 2, price: 10_000 }],
      };
      const clientVisitId = `cv-${tag}`;
      attemptedWrite = { actorId: actor!.id, customerId: customer!.id };
      const authorization = `Bearer ${tokenFor(actor!, org!.id)}`;
      const path = route === "orders" ? "/api/orders" : "/api/sync/batch";
      const payload = route === "orders"
        ? { ...order, visitId, notes: `TEST-VAT-FAIL-CLOSED-${tag}` }
        : {
            clientBatchId: `batch-${tag}`,
            visits: [{
              clientVisitId, customerId: customer!.id, status: "COMPLETED",
              result: "ORDERED", notes: `TEST-VAT-FAIL-CLOSED-VIS-${tag}`,
            }],
            orders: [{ ...order, clientOrderId: `co-${tag}`, clientVisitId }],
          };
      const submit = () => request(app).post(path).set("Authorization", authorization).send(payload);
      const response = await submit();

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        error: route === "orders"
          ? "Internal server error"
          : "خطای داخلی سرور در پردازش همگام‌سازی آفلاین",
      });

      // For the batch, the visit and audit written before the VAT read must roll back too.
      expect(await snapshot()).toEqual(before);

      // Positive control: only the synthetic persisted rate changes, not the JWT or payload.
      const [validOrg] = await db.update(organizationsTable).set({ vatRate: 0 })
        .where(eq(organizationsTable.id, org!.id)).returning();
      expect(validOrg?.vatRate).toBe(0);
      const accepted = await submit();
      expect(accepted.status).toBe(route === "orders" ? 201 : 200);

      const after = await snapshot();
      expect(after.orders).toHaveLength(1);
      expect(after.visits).toHaveLength(1);
      const savedOrder = after.orders[0]!;
      const savedVisit = after.visits[0]!;
      if (route === "orders") {
        expect(accepted.body).toMatchObject({
          id: savedOrder.id, vatRate: 0, vatAmount: 0, total: 20_000,
        });
        expect(savedVisit.id).toBe(visitId);
      } else {
        expect(accepted.body).toMatchObject({ success: true, conflicts: [] });
        expect(accepted.body.syncedOrders).toHaveLength(1);
        expect(accepted.body.syncedOrders[0]).toMatchObject({
          clientOrderId: `co-${tag}`, serverId: savedOrder.id,
          isNew: true, total: 20_000, creditStatus: "APPROVED",
        });
        expect(accepted.body.syncedVisits).toHaveLength(1);
        expect(accepted.body.syncedVisits[0]).toMatchObject({
          clientVisitId, serverId: savedVisit.id, isNew: true,
        });
      }
      expect(savedOrder).toMatchObject({
        organizationId: org!.id, customerId: customer!.id, userId: actor!.id,
        visitId: savedVisit.id, paymentMethod: "CREDIT", subtotal: 20_000,
        vatRate: 0, vatAmount: 0, total: 20_000,
      });
      expect(savedVisit).toMatchObject({ orderId: savedOrder.id, result: "ORDERED" });
      expect(after.productRow?.stock).toBe(98);
      expect(after.customerRow?.balance).toBe(20_000);
      expect(after.sequences).toHaveLength(1);
      expect(after.sequences[0]).toMatchObject({ organizationId: org!.id, lastNumber: 1 });
      expect(after.audit).toHaveLength(route === "orders" ? 1 : 2);
      expect(after.audit).toEqual(expect.arrayContaining([
        expect.objectContaining({
          action: route === "orders" ? "ORDER_CREATE" : "SYNC_OFFLINE_ORDER",
          entity: "order", entityId: String(savedOrder.id), userId: actor!.id,
        }),
      ]));
      if (route === "sync") {
        expect(after.audit).toEqual(expect.arrayContaining([
          expect.objectContaining({
            action: "SYNC_OFFLINE_VISIT", entity: "visit",
            entityId: String(savedVisit.id), userId: actor!.id,
          }),
        ]));
      }
    } finally {
      try {
        // Collect exact synthetic record IDs even if rejection/assertions regress.
        if (attemptedWrite) await captureWrites(attemptedWrite.actorId, attemptedWrite.customerId);
      } finally {
        await cleanup(ids);
      }
    }
  });
});
