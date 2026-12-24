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

describe("sales reports organization isolation", () => {
  it("isolates VAT-inclusive sales, discounts, partial returns and customer/zone summaries", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      productIds: [] as number[],
      orderIds: [] as number[],
      deliveryIds: [] as number[],
      visitIds: [] as number[],
    };
    const at = new Date("2026-01-15T12:00:00.000Z");
    const range = { from: "2026-01-15T00:00:00.000Z", to: "2026-01-15T23:59:59.999Z" };

    async function seedUser(organizationId: number, role: string, tag: string) {
      const [user] = await db.insert(usersTable).values({
        username: `test_sales_report_${tag}_${randomUUID()}`,
        password: "not-a-real-hash",
        name: `Synthetic report ${role} ${tag}`,
        organizationId, role,
      }).returning();
      ids.userIds.push(user!.id);
      await db.insert(userOrganizationsTable).values({
        userId: user!.id, organizationId,
        role: defaultMembershipRole(role),
        approvedBy: user!.id, approvedAt: new Date(),
      });
      return user!;
    }

    async function seedTenant(fixture: {
      price: number; subtotal: number; discount: number;
      vatRate: number; vatAmount: number; returnedAmount: number; netTotal: number;
    }) {
      const tag = randomUUID();
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-SALES-REPORT-ORG-${tag}`, vatRate: fixture.vatRate }).returning();
      ids.organizationIds.push(org!.id);
      const manager = await seedUser(org!.id, "مدیر عامل", tag);
      const driver = await seedUser(org!.id, "موزع / راننده", tag);
      const zone = `TEST-SALES-ZONE-${tag}`;

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-SALES-REPORT-CUST-${tag}`,
        name: `Synthetic report customer ${tag}`,
        phone: "0000000000", organizationId: org!.id, zone,
        balance: fixture.netTotal,
      }).returning();
      ids.customerIds.push(customer!.id);
      // Five units sold, one returned and restocked from an initial 100.
      const [product] = await db.insert(productsTable).values({
        code: `TEST-SALES-REPORT-PROD-${tag}`,
        name: `Synthetic report product ${tag}`, category: "TEST",
        organizationId: org!.id, price: fixture.price, stock: 96,
      }).returning();
      ids.productIds.push(product!.id);

      // Original VAT/discount are snapshots; total is the remaining amount after partial return.
      const [order] = await db.insert(ordersTable).values({
        code: `TEST-SALES-REPORT-ORDER-${tag}`,
        organizationId: org!.id,
        customerId: customer!.id, customerName: customer!.name,
        userId: manager.id, repName: manager.name,
        subtotal: fixture.subtotal, discount: fixture.discount,
        vatRate: fixture.vatRate, vatAmount: fixture.vatAmount, total: fixture.netTotal,
        paymentMethod: "CREDIT", status: "تکمیل شده",
        items: [{ productId: product!.id, productName: product!.name, qty: 5, price: fixture.price }],
        createdAt: at,
      }).returning();
      ids.orderIds.push(order!.id);

      const [delivery] = await db.insert(deliveriesTable).values({
        code: `TEST-SALES-REPORT-DLV-${tag}`,
        organizationId: org!.id, orderId: order!.id, orderCode: order!.code,
        customerId: customer!.id, customerName: customer!.name,
        driverId: driver.id, driverName: driver.name,
        status: "PARTIAL_RETURN", returnedAmount: fixture.returnedAmount,
        returnedItems: [{
          productId: product!.id, productName: product!.name,
          qty: 1, price: fixture.returnedAmount, restock: true,
        }],
        createdAt: at, deliveredAt: at,
      }).returning();
      ids.deliveryIds.push(delivery!.id);
      return { org: org!, manager, customer: customer!, product: product!, order: order!, delivery: delivery!, zone };
    }

    async function captureWrites() {
      // Full rows for exact synthetic tenants/actors/customers/relationships, including soft-deletes.
      const orders = await db.select().from(ordersTable).where(or(
        inArray(ordersTable.organizationId, ids.organizationIds),
        inArray(ordersTable.userId, ids.userIds),
        inArray(ordersTable.customerId, ids.customerIds),
      )).orderBy(ordersTable.id);
      ids.orderIds = orders.map((row) => row.id);
      const visits = await db.select().from(visitsTable).where(or(
        inArray(visitsTable.organizationId, ids.organizationIds),
        inArray(visitsTable.userId, ids.userIds),
        inArray(visitsTable.customerId, ids.customerIds),
        inArray(visitsTable.orderId, ids.orderIds),
      )).orderBy(visitsTable.id);
      ids.visitIds = visits.map((row) => row.id);
      const deliveries = await db.select().from(deliveriesTable).where(or(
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
        and(eq(auditLogsTable.entity, "order"), inArray(auditLogsTable.entityId, ids.orderIds.map(String))),
        and(eq(auditLogsTable.entity, "delivery"), inArray(auditLogsTable.entityId, ids.deliveryIds.map(String))),
        and(eq(auditLogsTable.entity, "customer"), inArray(auditLogsTable.entityId, ids.customerIds.map(String))),
        and(eq(auditLogsTable.entity, "visit"), inArray(auditLogsTable.entityId, ids.visitIds.map(String))),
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
      const a = await seedTenant({
        price: 20_000, subtotal: 100_000, discount: 10_000,
        vatRate: 10, vatAmount: 9_000, returnedAmount: 19_800, netTotal: 79_200,
      });
      const b = await seedTenant({
        price: 40_000, subtotal: 200_000, discount: 0,
        vatRate: 5, vatAmount: 10_000, returnedAmount: 42_000, netTotal: 168_000,
      });
      expect(a.org.id).not.toBe(b.org.id);
      expect(a.customer.id).not.toBe(b.customer.id);
      expect(a.zone).not.toBe(b.zone);

      const before = await snapshot();
      expect(before.orgs).toEqual([a.org, b.org]);
      expect(before.customers).toEqual([a.customer, b.customer]);
      expect(before.products).toEqual([a.product, b.product]);
      expect(before.orders).toEqual([a.order, b.order]);
      expect(before.deliveries).toEqual([a.delivery, b.delivery]);
      expect(before.visits).toEqual([]);
      expect(before.sequences).toEqual([]);
      expect(before.audit).toEqual([]);

      const getReport = (tenant: Awaited<ReturnType<typeof seedTenant>>, customerId?: number) =>
        request(app).get("/api/reports/sales")
          .set("Authorization", `Bearer ${tokenFor(tenant.manager, tenant.org.id)}`)
          .query({ ...range, ...(customerId === undefined ? {} : { customerId }) });

      attempted = true;
      const reportA = await getReport(a);
      expect(reportA.status).toBe(200);
      expect(reportA.body).toEqual({
        totalSales: 99_000, totalOrders: 1, totalDiscounts: 10_000, totalReturns: 19_800,
        totalVat: 7_200, netSales: 79_200,
        byPeriod: [{ period: "2026-01-15", ordersCount: 1, salesAmount: 99_000, netAmount: 79_200 }],
        byZone: [{ zone: a.zone, salesAmount: 79_200, ordersCount: 1 }],
        topCustomers: [{ customerId: a.customer.id, customerName: a.customer.name, salesAmount: 79_200, ordersCount: 1 }],
      });
      const reportB = await getReport(b);
      expect(reportB.status).toBe(200);
      expect(reportB.body).toEqual({
        totalSales: 210_000, totalOrders: 1, totalDiscounts: 0, totalReturns: 42_000,
        totalVat: 8_000, netSales: 168_000,
        byPeriod: [{ period: "2026-01-15", ordersCount: 1, salesAmount: 210_000, netAmount: 168_000 }],
        byZone: [{ zone: b.zone, salesAmount: 168_000, ordersCount: 1 }],
        topCustomers: [{ customerId: b.customer.id, customerName: b.customer.name, salesAmount: 168_000, ordersCount: 1 }],
      });

      const foreign = await getReport(a, b.customer.id);
      expect(foreign.status).toBe(200);
      expect(foreign.body).toEqual({
        totalSales: 0, totalOrders: 0, totalDiscounts: 0, totalReturns: 0, totalVat: 0, netSales: 0,
        byPeriod: [], byZone: [], topCustomers: [],
      });
      expect(await snapshot()).toEqual(before);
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
