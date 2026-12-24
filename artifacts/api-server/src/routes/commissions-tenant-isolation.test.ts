import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import {
  collectionsTable,
  customersTable,
  db,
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

describe("commissions organization isolation", () => {
  it("shows each manager only their organization rep and correctly attributed cleared commission", async () => {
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
        username: `test_commission_${tag}_${randomUUID()}`,
        password: "not-a-real-hash",
        name: `Synthetic commission ${role} ${tag}`,
        organizationId,
        role,
      }).returning();
      ids.userIds.push(user!.id);
      await db.insert(userOrganizationsTable).values({
        userId: user!.id, organizationId,
        role: defaultMembershipRole(role),
        approvedBy: user!.id, approvedAt: new Date(now),
      });
      return user!;
    }

    async function seedTenant(targetAmount: number, sales: number, cleared: number, pending: number) {
      const tag = randomUUID();
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-COMMISSION-ORG-${tag}` }).returning();
      ids.organizationIds.push(org!.id);
      const manager = await seedUser(org!.id, "مدیر عامل", tag);
      const rep = await seedUser(org!.id, "نماینده فروش", tag);

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-COMMISSION-CUST-${tag}`,
        name: `Synthetic commission customer ${tag}`,
        phone: "0000000000",
        organizationId: org!.id,
        balance: sales - cleared,
      }).returning();
      ids.customerIds.push(customer!.id);

      // A valid synthetic credit sale of two units already reflected in stock.
      const [product] = await db.insert(productsTable).values({
        code: `TEST-COMMISSION-PROD-${tag}`,
        name: "Synthetic commission product",
        category: "TEST",
        organizationId: org!.id,
        price: sales / 2,
        stock: 98,
      }).returning();
      ids.productIds.push(product!.id);
      const [order] = await db.insert(ordersTable).values({
        code: `TEST-COMMISSION-ORDER-${tag}`,
        organizationId: org!.id,
        customerId: customer!.id,
        customerName: customer!.name,
        userId: rep.id,
        repName: rep.name,
        subtotal: sales,
        total: sales,
        paymentMethod: "CREDIT",
        status: "تایید شده",
        items: [{ productId: product!.id, productName: product!.name, qty: 2, price: sales / 2 }],
      }).returning();
      ids.orderIds.push(order!.id);

      const [target] = await db.insert(targetsTable).values({
        code: `TEST-COMMISSION-TARGET-${tag}`,
        organizationId: org!.id,
        userId: rep.id,
        repName: rep.name,
        title: "Synthetic commission target",
        targetType: "AMOUNT",
        targetAmount,
        achievedAmount: sales,
        achievedQuantity: 2,
        status: sales >= targetAmount ? "ACHIEVED" : "IN_PROGRESS",
        startDate: new Date(now - 86_400_000),
        endDate: new Date(now + 86_400_000),
      }).returning();
      ids.targetIds.push(target!.id);

      // Both payments are recorded by the manager, linked to the rep's order.
      const [cash] = await db.insert(collectionsTable).values({
        code: `TEST-COMMISSION-CASH-${tag}`,
        organizationId: org!.id,
        customerId: customer!.id,
        customerName: customer!.name,
        orderId: order!.id,
        userId: manager.id,
        collectorName: manager.name,
        method: "CASH",
        status: "CLEARED",
        amount: cleared,
      }).returning();
      ids.collectionIds.push(cash!.id);

      const [cheque] = await db.insert(collectionsTable).values({
        code: `TEST-COMMISSION-CHEQUE-${tag}`,
        organizationId: org!.id,
        customerId: customer!.id,
        customerName: customer!.name,
        orderId: order!.id,
        userId: manager.id,
        collectorName: manager.name,
        method: "CHEQUE",
        status: "PENDING",
        chequeNumber: `TEST-${tag}`,
        dueDate: new Date(now + 86_400_000),
        amount: pending,
      }).returning();
      ids.collectionIds.push(cheque!.id);

      return { org: org!, manager, rep };
    }

    try {
      const first = await seedTenant(100_000, 200_000, 100_000, 100_000);
      const second = await seedTenant(240_000, 120_000, 30_000, 90_000);
      expect(first.org.id).not.toBe(second.org.id);
      expect(first.rep.id).not.toBe(second.rep.id);
      expect(first.manager.id).not.toBe(first.rep.id);
      expect(second.manager.id).not.toBe(second.rep.id);

      const getSummary = (tenant: Awaited<ReturnType<typeof seedTenant>>) =>
        request(app).get("/api/commissions/summary")
          .set("Authorization", `Bearer ${tokenFor(tenant.manager, tenant.org.id)}`);

      const a = await getSummary(first);
      expect(a.status).toBe(200);
      expect(a.body).toEqual([{
        userId: first.rep.id, repName: first.rep.name,
        validSalesTotal: 200_000, clearedCollectionsTotal: 100_000,
        commissionRate: 3, earnedCommission: 3_000, targetAchievementRate: 200,
      }]);

      const b = await getSummary(second);
      expect(b.status).toBe(200);
      expect(b.body).toEqual([{
        userId: second.rep.id, repName: second.rep.name,
        validSalesTotal: 120_000, clearedCollectionsTotal: 30_000,
        commissionRate: 2, earnedCommission: 600, targetAchievementRate: 50,
      }]);
    } finally {
      // Only exact inserted IDs; collections/targets before orders, products, customers and users.
      await cleanup(ids);
    }
  });
});
