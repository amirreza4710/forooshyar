import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq, inArray, or } from "drizzle-orm";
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

describe("offline batch organization isolation", () => {
  it("syncs only own-customer visits and credit orders in a mixed batch, including replay", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      productIds: [] as number[],
      orderIds: [] as number[],
      visitIds: [] as number[],
    };

    async function seedTenant(role: string) {
      const tag = randomUUID();
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-SYNC-TENANT-ORG-${tag}`, vatRate: 0 }).returning();
      ids.organizationIds.push(org!.id);

      const [user] = await db.insert(usersTable).values({
        username: `test_sync_tenant_${tag}`,
        password: "not-a-real-hash",
        name: `Synthetic sync actor ${tag}`,
        organizationId: org!.id,
        role,
      }).returning();
      ids.userIds.push(user!.id);
      await db.insert(userOrganizationsTable).values({
        userId: user!.id, organizationId: org!.id,
        role: defaultMembershipRole(role),
        approvedBy: user!.id, approvedAt: new Date(),
      });

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-SYNC-TENANT-CUST-${tag}`,
        name: `Synthetic sync customer ${tag}`,
        phone: "0000000000",
        organizationId: org!.id,
        balance: 0,
        creditLimit: 100_000,
      }).returning();
      ids.customerIds.push(customer!.id);

      const [product] = await db.insert(productsTable).values({
        code: `TEST-SYNC-TENANT-PROD-${tag}`,
        name: `Synthetic sync product ${tag}`,
        category: "TEST",
        organizationId: org!.id,
        price: 10_000,
        stock: 100,
      }).returning();
      ids.productIds.push(product!.id);
      return { org: org!, user: user!, customer: customer!, product: product! };
    }

    async function captureWrites() {
      // Exact synthetic organizations, actors or customer IDs; even soft-deleted/misattributed rows.
      const orders = await db.select().from(ordersTable)
        .where(or(
          inArray(ordersTable.organizationId, ids.organizationIds),
          inArray(ordersTable.userId, ids.userIds),
          inArray(ordersTable.customerId, ids.customerIds),
        )).orderBy(ordersTable.id);
      ids.orderIds = orders.map((row) => row.id);
      const visits = await db.select().from(visitsTable)
        .where(or(
          inArray(visitsTable.organizationId, ids.organizationIds),
          inArray(visitsTable.userId, ids.userIds),
          inArray(visitsTable.customerId, ids.customerIds),
        )).orderBy(visitsTable.id);
      ids.visitIds = visits.map((row) => row.id);
      return { orders, visits };
    }

    async function captureAudit() {
      return db.select().from(auditLogsTable)
        .where(or(
          inArray(auditLogsTable.organizationId, ids.organizationIds),
          inArray(auditLogsTable.userId, ids.userIds),
          and(eq(auditLogsTable.entity, "order"),
            inArray(auditLogsTable.entityId, ids.orderIds.map(String))),
          and(eq(auditLogsTable.entity, "visit"),
            inArray(auditLogsTable.entityId, ids.visitIds.map(String))),
        )).orderBy(auditLogsTable.id);
    }

    async function snapshot() {
      const writes = await captureWrites();
      const customers = await db.select().from(customersTable)
        .where(inArray(customersTable.id, ids.customerIds)).orderBy(customersTable.id);
      const products = await db.select().from(productsTable)
        .where(inArray(productsTable.id, ids.productIds)).orderBy(productsTable.id);
      const sequences = await db.select().from(invoiceSequencesTable)
        .where(inArray(invoiceSequencesTable.organizationId, ids.organizationIds))
        .orderBy(invoiceSequencesTable.organizationId);
      return { ...writes, customers, products, sequences, audit: await captureAudit() };
    }

    let attempted = false;
    try {
      const own = await seedTenant("نماینده فروش");
      const foreign = await seedTenant("مدیر عامل");
      expect(own.org.id).not.toBe(foreign.org.id);
      expect(own.customer.id).not.toBe(foreign.customer.id);
      expect(own.product.id).not.toBe(foreign.product.id);

      const before = await snapshot();
      expect(before.orders).toEqual([]);
      expect(before.visits).toEqual([]);
      expect(before.sequences).toEqual([]);
      expect(before.audit).toEqual([]);
      expect(before.customers).toHaveLength(2);
      expect(before.products).toHaveLength(2);
      expect(before.customers).toEqual([own.customer, foreign.customer]);
      expect(before.products).toEqual([own.product, foreign.product]);

      const ownVisit = `cv-${randomUUID()}`;
      const foreignVisit = `cv-${randomUUID()}`;
      const ownOrder = `co-${randomUUID()}`;
      const foreignOrder = `co-${randomUUID()}`;
      const clientBatchId = `batch-${randomUUID()}`;
      // Both orders use a valid A product so rejection is attributable to the foreign customer guard.
      const items = [{ productId: own.product.id, productName: own.product.name, qty: 2, price: 10_000 }];
      const payload = {
        clientBatchId,
        visits: [
          { clientVisitId: ownVisit, customerId: own.customer.id, status: "COMPLETED", result: "ORDERED" },
          { clientVisitId: foreignVisit, customerId: foreign.customer.id, status: "COMPLETED", result: "ORDERED" },
        ],
        orders: [
          { clientOrderId: ownOrder, clientVisitId: ownVisit, customerId: own.customer.id, paymentMethod: "CREDIT", items },
          { clientOrderId: foreignOrder, clientVisitId: foreignVisit, customerId: foreign.customer.id, paymentMethod: "CREDIT", items },
        ],
      };
      const token = tokenFor(own.user, own.org.id);
      const submit = () => request(app).post("/api/sync/batch").set("Authorization", `Bearer ${token}`).send(payload);

      const reason = `مشتری با شناسه ${foreign.customer.id} در سامانه یافت نشد`;
      const conflicts = [
        { type: "visit", clientId: foreignVisit, reason, actionTaken: "IGNORED" },
        { type: "order", clientId: foreignOrder, reason, actionTaken: "IGNORED" },
      ];
      attempted = true;
      const response = await submit();
      expect(response.status).toBe(200);

      const after = await snapshot();
      expect(after.orders).toHaveLength(1);
      expect(after.visits).toHaveLength(1);
      const order = after.orders[0]!;
      const visit = after.visits[0]!;
      expect(order).toMatchObject({
        organizationId: own.org.id, userId: own.user.id, customerId: own.customer.id,
        visitId: visit.id, paymentMethod: "CREDIT", status: "در انتظار",
        subtotal: 20_000, total: 20_000, vatRate: 0, vatAmount: 0, deletedAt: null,
      });
      expect(visit).toMatchObject({
        organizationId: own.org.id, userId: own.user.id, customerId: own.customer.id,
        orderId: order.id, status: "COMPLETED", result: "ORDERED", deletedAt: null,
      });
      expect(order.notes).toContain(`[CLIENT_ID:${ownOrder}]`);
      expect(visit.notes).toContain(`[CLIENT_ID:${ownVisit}]`);

      const expectedBody = (isNew: boolean) => ({
        success: true,
        clientBatchId,
        serverTimestamp: expect.any(String),
        syncedVisits: [{
          clientVisitId: ownVisit, serverId: visit.id, code: visit.code, status: "COMPLETED", isNew,
        }],
        syncedOrders: [{
          clientOrderId: ownOrder, serverId: order.id, code: order.code, total: 20_000,
          status: "در انتظار", creditStatus: "APPROVED", isNew,
        }],
        conflicts,
        summary: { totalVisits: 1, totalOrders: 1, totalAmount: 20_000 },
      });
      expect(response.body).toEqual(expectedBody(true));

      expect(after.customers).toEqual([{ ...own.customer, balance: 20_000 }, foreign.customer]);
      expect(after.products).toEqual([{ ...own.product, stock: 98 }, foreign.product]);
      expect(after.sequences).toHaveLength(1);
      expect(after.sequences[0]).toMatchObject({ organizationId: own.org.id, lastNumber: 1 });
      expect(after.audit).toEqual([
        expect.objectContaining({
          organizationId: own.org.id, userId: own.user.id, actorName: own.user.name,
          action: "SYNC_OFFLINE_VISIT", entity: "visit", entityId: String(visit.id),
        }),
        expect.objectContaining({
          organizationId: own.org.id, userId: own.user.id, actorName: own.user.name,
          action: "SYNC_OFFLINE_ORDER", entity: "order", entityId: String(order.id),
        }),
      ]);
      expect(JSON.parse(after.audit[0]!.details!)).toEqual({ clientVisitId: ownVisit, code: visit.code });
      expect(JSON.parse(after.audit[1]!.details!)).toEqual({
        clientOrderId: ownOrder, code: order.code, vatRate: 0, vatAmount: 0, total: 20_000, creditStatus: "APPROVED",
      });

      // Identical JWT and payload; own rows reused and foreign items remain ignored.
      const replay = await submit();
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(expectedBody(false));
      expect(await snapshot()).toEqual(after);
    } finally {
      try {
        if (attempted) {
          await captureWrites();
          // Remove only exact synthetic audit primary keys before shared cleanup.
          for (const audit of await captureAudit()) {
            await db.delete(auditLogsTable).where(eq(auditLogsTable.id, audit.id));
          }
        }
      } finally {
        await cleanup(ids);
      }
    }
  });
});
