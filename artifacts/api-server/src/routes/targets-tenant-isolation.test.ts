import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq, inArray, or } from "drizzle-orm";
import {
  auditLogsTable,
  collectionsTable,
  customersTable,
  db,
  invoiceSequencesTable,
  ordersTable,
  organizationsTable,
  productsTable,
  targetsTable,
  userOrganizationsTable,
  usersTable,
} from "@workspace/db";
import app from "../app";
import { defaultMembershipRole } from "../lib/organizations";
import { cleanup, tokenFor } from "../test/fixtures";

describe("sales target organization isolation", () => {
  it("rejects foreign target changes and changes commission tier only for the owning organization", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      productIds: [] as number[],
      orderIds: [] as number[],
      collectionIds: [] as number[],
      targetIds: [] as number[],
    };
    const now = Date.now();

    async function seedUser(organizationId: number, role: string, tag: string) {
      const [user] = await db.insert(usersTable).values({
        username: `test_target_tenant_${tag}_${randomUUID()}`,
        password: "not-a-real-hash",
        name: `Synthetic target ${role} ${tag}`,
        organizationId, role,
      }).returning();
      ids.userIds.push(user!.id);
      await db.insert(userOrganizationsTable).values({
        userId: user!.id, organizationId,
        role: defaultMembershipRole(role),
        approvedBy: user!.id, approvedAt: new Date(now),
      });
      return user!;
    }

    async function seedTenant(targetAmount: number, qty: number, cleared: number) {
      const tag = randomUUID();
      const sales = qty * 10_000;
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-TARGET-TENANT-ORG-${tag}`, vatRate: 0 }).returning();
      ids.organizationIds.push(org!.id);
      const manager = await seedUser(org!.id, "مدیر عامل", tag);
      const rep = await seedUser(org!.id, "نماینده فروش", tag);

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-TARGET-TENANT-CUST-${tag}`,
        name: `Synthetic target customer ${tag}`,
        phone: "0000000000", organizationId: org!.id,
        balance: sales - cleared,
      }).returning();
      ids.customerIds.push(customer!.id);

      const [product] = await db.insert(productsTable).values({
        code: `TEST-TARGET-TENANT-PROD-${tag}`,
        name: `Synthetic target product ${tag}`, category: "TEST",
        organizationId: org!.id, price: 10_000, stock: 100 - qty,
      }).returning();
      ids.productIds.push(product!.id);

      const [order] = await db.insert(ordersTable).values({
        code: `TEST-TARGET-TENANT-ORDER-${tag}`,
        organizationId: org!.id, customerId: customer!.id, customerName: customer!.name,
        userId: rep.id, repName: rep.name,
        subtotal: sales, total: sales, paymentMethod: "CREDIT", status: "تایید شده",
        items: [{ productId: product!.id, productName: product!.name, qty, price: 10_000 }],
        createdAt: new Date(now),
      }).returning();
      ids.orderIds.push(order!.id);

      const [collection] = await db.insert(collectionsTable).values({
        code: `TEST-TARGET-TENANT-COL-${tag}`,
        organizationId: org!.id, customerId: customer!.id, customerName: customer!.name,
        orderId: order!.id, userId: manager.id, collectorName: manager.name,
        method: "CASH", status: "CLEARED", amount: cleared,
      }).returning();
      ids.collectionIds.push(collection!.id);

      const [target] = await db.insert(targetsTable).values({
        code: `TEST-TARGET-TENANT-TAR-${tag}`,
        organizationId: org!.id, userId: rep.id, repName: rep.name,
        title: `Synthetic target ${tag}`, targetType: "AMOUNT", targetAmount, targetQuantity: 0,
        achievedAmount: 0, achievedQuantity: 0, status: "IN_PROGRESS",
        startDate: new Date(now - 86_400_000), endDate: new Date(now + 86_400_000),
      }).returning();
      ids.targetIds.push(target!.id);
      return { org: org!, manager, rep, customer: customer!, product: product!, order: order!, collection: collection!, target: target! };
    }

    async function captureWrites() {
      // Full rows scoped to exact synthetic tenants, users, customers or order links.
      const orders = await db.select().from(ordersTable).where(or(
        inArray(ordersTable.organizationId, ids.organizationIds),
        inArray(ordersTable.userId, ids.userIds),
        inArray(ordersTable.customerId, ids.customerIds),
      )).orderBy(ordersTable.id);
      ids.orderIds = orders.map((row) => row.id);
      const collections = await db.select().from(collectionsTable).where(or(
        inArray(collectionsTable.organizationId, ids.organizationIds),
        inArray(collectionsTable.userId, ids.userIds),
        inArray(collectionsTable.customerId, ids.customerIds),
        inArray(collectionsTable.orderId, ids.orderIds),
      )).orderBy(collectionsTable.id);
      ids.collectionIds = collections.map((row) => row.id);
      const targets = await db.select().from(targetsTable).where(or(
        inArray(targetsTable.organizationId, ids.organizationIds),
        inArray(targetsTable.userId, ids.userIds),
      )).orderBy(targetsTable.id);
      ids.targetIds = targets.map((row) => row.id);
      return { orders, collections, targets };
    }

    async function captureAudit() {
      return db.select().from(auditLogsTable).where(or(
        inArray(auditLogsTable.organizationId, ids.organizationIds),
        inArray(auditLogsTable.userId, ids.userIds),
        and(eq(auditLogsTable.entity, "target"), inArray(auditLogsTable.entityId, ids.targetIds.map(String))),
        and(eq(auditLogsTable.entity, "order"), inArray(auditLogsTable.entityId, ids.orderIds.map(String))),
        and(eq(auditLogsTable.entity, "collection"), inArray(auditLogsTable.entityId, ids.collectionIds.map(String))),
        and(eq(auditLogsTable.entity, "customer"), inArray(auditLogsTable.entityId, ids.customerIds.map(String))),
      )).orderBy(auditLogsTable.id);
    }

    async function snapshot() {
      const writes = await captureWrites();
      const orgs = await db.select().from(organizationsTable)
        .where(inArray(organizationsTable.id, ids.organizationIds)).orderBy(organizationsTable.id);
      const customers = await db.select().from(customersTable)
        .where(inArray(customersTable.id, ids.customerIds)).orderBy(customersTable.id);
      const products = await db.select().from(productsTable)
        .where(inArray(productsTable.id, ids.productIds)).orderBy(productsTable.id);
      const sequences = await db.select().from(invoiceSequencesTable)
        .where(inArray(invoiceSequencesTable.organizationId, ids.organizationIds)).orderBy(invoiceSequencesTable.organizationId);
      return { ...writes, orgs, customers, products, sequences, audit: await captureAudit() };
    }

    let attempted = false;
    try {
      const a = await seedTenant(100_000, 5, 20_000);
      const b = await seedTenant(200_000, 10, 50_000);
      expect(a.org.id).not.toBe(b.org.id);
      expect(a.rep.id).not.toBe(b.rep.id);
      expect(a.target.id).not.toBe(b.target.id);

      const before = await snapshot();
      expect(before.orgs).toEqual([a.org, b.org]);
      expect(before.customers).toEqual([a.customer, b.customer]);
      expect(before.products).toEqual([a.product, b.product]);
      expect(before.orders).toEqual([a.order, b.order]);
      expect(before.collections).toEqual([a.collection, b.collection]);
      expect(before.targets).toEqual([a.target, b.target]);
      expect(before.sequences).toEqual([]);
      expect(before.audit).toEqual([]);

      const tokenA = tokenFor(a.manager, a.org.id);
      const tokenB = tokenFor(b.manager, b.org.id);
      const summaryA = [{
        userId: a.rep.id, repName: a.rep.name,
        validSalesTotal: 50_000, clearedCollectionsTotal: 20_000,
        commissionRate: 2, earnedCommission: 400, targetAchievementRate: 50,
      }];
      const summaryB = [{
        userId: b.rep.id, repName: b.rep.name,
        validSalesTotal: 100_000, clearedCollectionsTotal: 50_000,
        commissionRate: 2, earnedCommission: 1_000, targetAchievementRate: 50,
      }];
      const assertCommission = async (token: string, expected: unknown) => {
        const response = await request(app).get("/api/commissions/summary")
          .set("Authorization", `Bearer ${token}`);
        expect(response.status).toBe(200);
        expect(response.body).toEqual(expected);
      };

      attempted = true;
      await assertCommission(tokenA, summaryA);
      await assertCommission(tokenB, summaryB);

      const payload = { targetAmount: 100_000 };
      const update = (token: string) => request(app).patch(`/api/targets/${b.target.id}`)
        .set("Authorization", `Bearer ${token}`).send(payload);
      const denied = await update(tokenA);
      expect(denied.status).toBe(404);
      expect(denied.body).toEqual({ error: "تارگت مورد نظر یافت نشد" });
      await assertCommission(tokenA, summaryA);
      await assertCommission(tokenB, summaryB);
      expect(await snapshot()).toEqual(before);

      // Same target ID and request, authorized only by its owning manager.
      const accepted = await update(tokenB);
      expect(accepted.status).toBe(200);
      expect(accepted.body).toEqual({
        id: b.target.id, code: b.target.code, userId: b.rep.id, repName: b.rep.name,
        title: b.target.title, targetType: "AMOUNT", targetAmount: 100_000, targetQuantity: 0,
        achievedAmount: 100_000, achievedQuantity: 10,
        startDate: b.target.startDate.toISOString(), endDate: b.target.endDate.toISOString(),
        status: "ACHIEVED", achievementRate: 100, quantityAchievementRate: 0,
        notes: b.target.notes, createdAt: b.target.createdAt.toISOString(),
      });
      await assertCommission(tokenA, summaryA);
      await assertCommission(tokenB, [{
        ...summaryB[0]!, commissionRate: 3, earnedCommission: 1_500, targetAchievementRate: 100,
      }]);

      const after = await snapshot();
      // Computed target metrics are serialized, not persisted; only targetAmount changes.
      expect(after.targets).toEqual([a.target, { ...b.target, ...payload }]);
      expect(after.orgs).toEqual(before.orgs);
      expect(after.customers).toEqual(before.customers);
      expect(after.products).toEqual(before.products);
      expect(after.orders).toEqual(before.orders);
      expect(after.collections).toEqual(before.collections);
      expect(after.sequences).toEqual(before.sequences);
      expect(after.audit).toHaveLength(1);
      expect(after.audit[0]).toMatchObject({
        organizationId: b.org.id, userId: b.manager.id, actorName: b.manager.name,
        action: "UPDATE_TARGET", entity: "target", entityId: String(b.target.id),
        details: `ویرایش تارگت ${b.target.title}`, ipAddress: null,
      });
    } finally {
      try {
        if (attempted) {
          await captureWrites();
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
