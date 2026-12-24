import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq, inArray, or } from "drizzle-orm";
import {
  auditLogsTable,
  customersTable,
  db,
  deliveriesTable,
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

describe("order deletion organization isolation", () => {
  it("rejects foreign deletion and soft-deletes exactly once for the owning manager", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      productIds: [] as number[],
      orderIds: [] as number[],
      visitIds: [] as number[],
      deliveryIds: [] as number[],
    };
    const role = "مدیر عامل";

    async function seedTenant() {
      const tag = randomUUID();
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-DELETE-TENANT-ORG-${tag}`, vatRate: 0 }).returning();
      ids.organizationIds.push(org!.id);
      const [manager] = await db.insert(usersTable).values({
        username: `test_delete_tenant_${tag}`,
        password: "not-a-real-hash",
        name: `Synthetic order deletion manager ${tag}`,
        organizationId: org!.id,
        role,
      }).returning();
      ids.userIds.push(manager!.id);
      await db.insert(userOrganizationsTable).values({
        userId: manager!.id, organizationId: org!.id,
        role: defaultMembershipRole(role),
        approvedBy: manager!.id, approvedAt: new Date(),
      });

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-DELETE-TENANT-CUST-${tag}`,
        name: `Synthetic order deletion customer ${tag}`,
        phone: "0000000000",
        organizationId: org!.id,
        creditLimit: 100_000,
        balance: 0,
      }).returning();
      ids.customerIds.push(customer!.id);
      const [product] = await db.insert(productsTable).values({
        code: `TEST-DELETE-TENANT-PROD-${tag}`,
        name: `Synthetic order deletion product ${tag}`,
        category: "TEST",
        organizationId: org!.id,
        price: 10_000,
        stock: 100,
      }).returning();
      ids.productIds.push(product!.id);
      return { org: org!, manager: manager!, customer: customer!, product: product! };
    }

    async function captureWrites() {
      // Include any row connected to the exact synthetic org, actor or customer, even soft-deleted.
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
          inArray(visitsTable.orderId, ids.orderIds),
        )).orderBy(visitsTable.id);
      ids.visitIds = visits.map((row) => row.id);
      const deliveries = await db.select().from(deliveriesTable)
        .where(or(
          inArray(deliveriesTable.organizationId, ids.organizationIds),
          inArray(deliveriesTable.driverId, ids.userIds),
          inArray(deliveriesTable.customerId, ids.customerIds),
          inArray(deliveriesTable.orderId, ids.orderIds),
        )).orderBy(deliveriesTable.id);
      ids.deliveryIds = deliveries.map((row) => row.id);
      return { orders, visits, deliveries };
    }

    async function captureAudit() {
      return db.select().from(auditLogsTable).where(or(
        inArray(auditLogsTable.organizationId, ids.organizationIds),
        inArray(auditLogsTable.userId, ids.userIds),
        and(eq(auditLogsTable.entity, "order"),
          inArray(auditLogsTable.entityId, ids.orderIds.map(String))),
        and(eq(auditLogsTable.entity, "visit"),
          inArray(auditLogsTable.entityId, ids.visitIds.map(String))),
        and(eq(auditLogsTable.entity, "delivery"),
          inArray(auditLogsTable.entityId, ids.deliveryIds.map(String))),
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
      const own = await seedTenant();
      const foreign = await seedTenant();
      expect(own.org.id).not.toBe(foreign.org.id);
      expect(own.customer.id).not.toBe(foreign.customer.id);
      expect(own.product.id).not.toBe(foreign.product.id);

      const foreignToken = tokenFor(foreign.manager, foreign.org.id);
      attempted = true;
      // Create the real stock/credit baseline through the owning organization's API.
      const created = await request(app).post("/api/orders")
        .set("Authorization", `Bearer ${foreignToken}`)
        .send({
          customerId: foreign.customer.id,
          paymentMethod: "CREDIT",
          items: [{ productId: foreign.product.id, productName: foreign.product.name, qty: 2, price: 10_000 }],
        });
      expect(created.status).toBe(201);

      const before = await snapshot();
      expect(before.orders).toHaveLength(1);
      expect(before.visits).toEqual([]);
      expect(before.deliveries).toEqual([]);
      const order = before.orders[0]!;
      expect(order).toMatchObject({
        id: created.body.id, organizationId: foreign.org.id, userId: foreign.manager.id,
        customerId: foreign.customer.id, visitId: null, paymentMethod: "CREDIT",
        status: "در انتظار", subtotal: 20_000, total: 20_000, vatRate: 0, vatAmount: 0, deletedAt: null,
      });
      expect(before.customers).toEqual([own.customer, { ...foreign.customer, balance: 20_000 }]);
      expect(before.products).toEqual([own.product, { ...foreign.product, stock: 98 }]);
      expect(before.sequences).toHaveLength(1);
      expect(before.sequences[0]).toMatchObject({ organizationId: foreign.org.id, lastNumber: 1 });
      expect(before.audit).toHaveLength(1);
      expect(before.audit[0]).toMatchObject({
        organizationId: foreign.org.id, userId: foreign.manager.id, actorName: foreign.manager.name,
        action: "ORDER_CREATE", entity: "order", entityId: String(order.id),
      });

      const remove = (token: string) => request(app).delete(`/api/orders/${order.id}`)
        .set("Authorization", `Bearer ${token}`);
      const denied = await remove(tokenFor(own.manager, own.org.id));
      expect(denied.status).toBe(404);
      expect(denied.body).toEqual({ error: "Order not found" });
      expect(await snapshot()).toEqual(before);

      // Positive control: same ID/path, with the owning manager's JWT.
      const accepted = await remove(foreignToken);
      expect(accepted.status).toBe(204);
      expect(accepted.text).toBe("");

      const after = await snapshot();
      expect(after.orders).toHaveLength(1);
      const deleted = after.orders[0]!;
      expect(deleted.deletedAt).toBeInstanceOf(Date);
      expect(Number.isFinite(deleted.deletedAt!.getTime())).toBe(true);
      // Soft-delete only; the original order/status/financial fields remain stored.
      expect(deleted).toEqual({ ...order, deletedAt: deleted.deletedAt });
      expect(after.customers).toEqual([own.customer, foreign.customer]);
      expect(after.products).toEqual([own.product, foreign.product]);
      expect(after.visits).toEqual(before.visits);
      expect(after.deliveries).toEqual(before.deliveries);
      expect(after.sequences).toEqual(before.sequences);
      expect(after.audit).toHaveLength(2);
      expect(after.audit[0]).toEqual(before.audit[0]);
      const audit = after.audit[1]!;
      expect(audit).toMatchObject({
        organizationId: foreign.org.id, userId: foreign.manager.id, actorName: foreign.manager.name,
        action: "ORDER_DELETE", entity: "order", entityId: String(order.id),
      });
      expect(JSON.parse(audit.details!)).toEqual({ code: order.code, customerName: order.customerName });

      // Sequential replay is rejected; no second restore, deletion timestamp or extra audit.
      const replay = await remove(foreignToken);
      expect(replay.status).toBe(404);
      expect(replay.body).toEqual({ error: "Order not found" });
      expect(await snapshot()).toEqual(after);
    } finally {
      try {
        if (attempted) {
          await captureWrites();
          // Remove only exact synthetic audit primary keys before their parent tenants.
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
