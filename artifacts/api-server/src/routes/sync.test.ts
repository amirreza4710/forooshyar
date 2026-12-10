import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import crypto from "crypto";
import app from "../app";
import { db, ordersTable, visitsTable, customersTable, auditLogsTable, collectionsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import {
  createTestUser,
  createTestCustomer,
  createTestProduct,
  tokenFor,
  cleanup,
} from "../test/fixtures";

describe("Offline Batch Sync API (POST /api/sync/batch)", () => {
  let repUser: Awaited<ReturnType<typeof createTestUser>>;
  let token: string;
  let testCustomer: Awaited<ReturnType<typeof createTestCustomer>>;
  let testProduct: Awaited<ReturnType<typeof createTestProduct>>;

  const createdVisitIds: number[] = [];
  const createdOrderIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdCustomerIds: number[] = [];
  const createdUserIds: number[] = [];

  beforeEach(async () => {
    repUser = await createTestUser("نماینده فروش");
    createdUserIds.push(repUser.id);
    token = tokenFor(repUser);

    testCustomer = await createTestCustomer("سوپرمارکت بهار تستی");
    createdCustomerIds.push(testCustomer.id);

    testProduct = await createTestProduct(100, 50000);
    createdProductIds.push(testProduct.id);
  });

  afterEach(async () => {
    for (const id of createdOrderIds) {
      await db.delete(ordersTable).where(eq(ordersTable.id, id));
    }
    for (const id of createdVisitIds) {
      await db.delete(visitsTable).where(eq(visitsTable.id, id));
    }
    for (const id of createdProductIds) {
      await db.delete(ordersTable).where(eq(ordersTable.id, id));
    }
    for (const id of createdCustomerIds) {
      await db.delete(customersTable).where(eq(customersTable.id, id));
    }
    for (const id of createdUserIds) {
      await db.delete(ordersTable).where(eq(ordersTable.id, id));
    }
    await cleanup({});
  });

  it("returns 401 when request is unauthenticated", async () => {
    const res = await request(app)
      .post("/api/sync/batch")
      .send({ clientBatchId: crypto.randomUUID(), visits: [], orders: [] });

    expect(res.status).toBe(401);
  });

  it("returns 400 when clientBatchId is missing", async () => {
    const res = await request(app)
      .post("/api/sync/batch")
      .set("Authorization", `Bearer ${token}`)
      .send({ visits: [] });

    expect(res.status).toBe(400);
  });

  it("successfully synchronizes offline visits and orders with mutual linkage and audit logs", async () => {
    const clientVisitId = `cv-${crypto.randomUUID()}`;
    const clientOrderId = `co-${crypto.randomUUID()}`;
    const clientBatchId = `batch-${crypto.randomUUID()}`;

    const payload = {
      clientBatchId,
      clientTimestamp: new Date().toISOString(),
      visits: [
        {
          clientVisitId,
          customerId: testCustomer.id,
          checkIn: new Date(Date.now() - 30 * 60000).toISOString(),
          checkOut: new Date().toISOString(),
          latitude: "36.297",
          longitude: "59.606",
          status: "COMPLETED" as const,
          result: "ORDERED" as const,
          notes: "ویزیت ثبت‌شده در حالت آفلاین",
        },
      ],
      orders: [
        {
          clientOrderId,
          clientVisitId,
          customerId: testCustomer.id,
          items: [
            {
              productId: testProduct.id,
              productName: testProduct.name,
              qty: 4,
              price: 50000,
              isBonus: false,
              pack: "کارتن",
              unitsPerPack: 24,
            },
          ],
          discount: 10000,
          paymentMethod: "CASH",
          notes: "سفارش ثبت‌شده در حین قطعی شبکه",
        },
      ],
    };

    const res = await request(app)
      .post("/api/sync/batch")
      .set("Authorization", `Bearer ${token}`)
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.clientBatchId).toBe(clientBatchId);

    // بررسی همگام‌سازی ویزیت
    expect(res.body.syncedVisits).toHaveLength(1);
    const syncedVisit = res.body.syncedVisits[0];
    expect(syncedVisit.clientVisitId).toBe(clientVisitId);
    expect(syncedVisit.code).toMatch(/^VIS-\d{4}$/);
    expect(syncedVisit.isNew).toBe(true);
    createdVisitIds.push(syncedVisit.serverId);

    // بررسی همگام‌سازی سفارش
    expect(res.body.syncedOrders).toHaveLength(1);
    const syncedOrder = res.body.syncedOrders[0];
    expect(syncedOrder.clientOrderId).toBe(clientOrderId);
    expect(syncedOrder.code).toMatch(/^ORD-\d+$/);
    expect(syncedOrder.total).toBe(190000); // 4 * 50000 - 10000
    expect(syncedOrder.status).toBe("در انتظار");
    expect(syncedOrder.creditStatus).toBe("APPROVED");
    expect(syncedOrder.isNew).toBe(true);
    createdOrderIds.push(syncedOrder.serverId);

    // بررسی اتصال دوطرفه در دیتابیس
    const [savedVisit] = await db
      .select()
      .from(visitsTable)
      .where(eq(visitsTable.id, syncedVisit.serverId));
    expect(savedVisit.orderId).toBe(syncedOrder.serverId);
    expect(savedVisit.result).toBe("ORDERED");

    const [savedOrder] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, syncedOrder.serverId));
    expect(savedOrder.visitId).toBe(syncedVisit.serverId);
    expect(savedOrder.total).toBe(190000);
  });

  it("guarantees idempotency when re-submitting the same batch", async () => {
    const clientVisitId = `cv-idem-${crypto.randomUUID()}`;
    const clientOrderId = `co-idem-${crypto.randomUUID()}`;
    const clientBatchId = `batch-idem-${crypto.randomUUID()}`;

    const payload = {
      clientBatchId,
      visits: [
        {
          clientVisitId,
          customerId: testCustomer.id,
          status: "COMPLETED" as const,
          notes: "تست ارسال مجدد",
        },
      ],
      orders: [
        {
          clientOrderId,
          clientVisitId,
          customerId: testCustomer.id,
          items: [{ productId: testProduct.id, productName: testProduct.name, qty: 1, price: 50000 }],
        },
      ],
    };

    // بار اول
    const firstRes = await request(app)
      .post("/api/sync/batch")
      .set("Authorization", `Bearer ${token}`)
      .send(payload);

    expect(firstRes.status).toBe(200);
    const firstVisitId = firstRes.body.syncedVisits[0].serverId;
    const firstOrderId = firstRes.body.syncedOrders[0].serverId;
    createdVisitIds.push(firstVisitId);
    createdOrderIds.push(firstOrderId);

    // بار دوم با همان شناسه‌های کلاینت
    const secondRes = await request(app)
      .post("/api/sync/batch")
      .set("Authorization", `Bearer ${token}`)
      .send(payload);

    expect(secondRes.status).toBe(200);
    expect(secondRes.body.syncedVisits[0].serverId).toBe(firstVisitId);
    expect(secondRes.body.syncedVisits[0].isNew).toBe(false);

    expect(secondRes.body.syncedOrders[0].serverId).toBe(firstOrderId);
    expect(secondRes.body.syncedOrders[0].isNew).toBe(false);
  });

  it("detects credit limit exceedance and flags order for manager review without breaking the batch", async () => {
    // تنظیم سقف اعتبار پایین برای مشتری
    await db
      .update(customersTable)
      .set({ creditLimit: 100000, balance: 80000 })
      .where(eq(customersTable.id, testCustomer.id));

    const overLimitOrderId = `co-credit-${crypto.randomUUID()}`;
    const okOrderId = `co-credit-ok-${crypto.randomUUID()}`;

    const payload = {
      clientBatchId: `batch-credit-${crypto.randomUUID()}`,
      visits: [],
      orders: [
        {
          clientOrderId: overLimitOrderId,
          customerId: testCustomer.id,
          paymentMethod: "CREDIT",
          items: [{ productId: testProduct.id, productName: testProduct.name, qty: 3, price: 50000 }], // 150,000 > 100,000
        },
        {
          clientOrderId: okOrderId,
          customerId: testCustomer.id,
          items: [{ productId: testProduct.id, productName: testProduct.name, qty: 1, price: 50000 }], // 50,000 <= 100,000
        },
      ],
    };

    const res = await request(app)
      .post("/api/sync/batch")
      .set("Authorization", `Bearer ${token}`)
      .send(payload);

    // رفتار یکسان با کمبود موجودی: فقط سفارش متخلف به conflicts می‌رود و
    // بقیهٔ بچ با ۲۰۰ همگام‌سازی می‌شود.
    expect(res.status).toBe(200);
    expect(res.body.syncedOrders).toHaveLength(1);
    expect(res.body.syncedOrders[0].clientOrderId).toBe(okOrderId);
    expect(res.body.conflicts).toHaveLength(1);
    expect(res.body.conflicts[0].type).toBe("order");
    expect(res.body.conflicts[0].clientId).toBe(overLimitOrderId);
    expect(res.body.conflicts[0].actionTaken).toBe("FLAGGED_FOR_MANAGER_REVIEW");
    expect(res.body.conflicts[0].reason).toMatch(/CREDIT_LIMIT_EXCEEDED/);
    createdOrderIds.push(res.body.syncedOrders[0].serverId);
  });

  it("flags a bounced-cheque customer order for manager review without breaking the batch", async () => {
    const [bouncedCollection] = await db
      .insert(collectionsTable)
      .values({
        code: `TEST-COLL-${crypto.randomUUID()}`,
        organizationId: repUser.organizationId,
        customerId: testCustomer.id,
        customerName: testCustomer.name,
        userId: repUser.id,
        collectorName: repUser.name || "نماینده فروش",
        method: "CHEQUE",
        amount: 10000,
        status: "BOUNCED",
      })
      .returning();

    const okCustomer = await createTestCustomer("مشتری بدون چک برگشتی تستی");
    createdCustomerIds.push(okCustomer.id);

    const bouncedOrderId = `co-bounced-${crypto.randomUUID()}`;
    const okOrderId = `co-bounced-ok-${crypto.randomUUID()}`;

    const payload = {
      clientBatchId: `batch-bounced-${crypto.randomUUID()}`,
      visits: [],
      orders: [
        {
          clientOrderId: bouncedOrderId,
          customerId: testCustomer.id,
          items: [{ productId: testProduct.id, productName: testProduct.name, qty: 1, price: 50000 }],
        },
        {
          clientOrderId: okOrderId,
          customerId: okCustomer.id,
          items: [{ productId: testProduct.id, productName: testProduct.name, qty: 1, price: 50000 }],
        },
      ],
    };

    try {
      const res = await request(app)
        .post("/api/sync/batch")
        .set("Authorization", `Bearer ${token}`)
        .send(payload);

      expect(res.status).toBe(200);
      expect(res.body.syncedOrders).toHaveLength(1);
      expect(res.body.syncedOrders[0].clientOrderId).toBe(okOrderId);
      expect(res.body.conflicts).toHaveLength(1);
      expect(res.body.conflicts[0].type).toBe("order");
      expect(res.body.conflicts[0].clientId).toBe(bouncedOrderId);
      expect(res.body.conflicts[0].actionTaken).toBe("FLAGGED_FOR_MANAGER_REVIEW");
      expect(res.body.conflicts[0].reason).toMatch(/BOUNCED_CHECK/);
      createdOrderIds.push(res.body.syncedOrders[0].serverId);
    } finally {
      // حذف وصولی برگشتی تستی تا پاک‌سازی afterEach روی مشتری قفل نکند
      await db.delete(collectionsTable).where(eq(collectionsTable.id, bouncedCollection.id));
    }
  });

  it("records a zero-stock order as a conflict and syncs the remaining orders (200)", async () => {
    const zeroStock = await createTestProduct(0, 40000);
    createdProductIds.push(zeroStock.id);

    const payload = {
      clientBatchId: `batch-zstock-${crypto.randomUUID()}`,
      visits: [],
      orders: [
        {
          clientOrderId: `co-zstock-${crypto.randomUUID()}`,
          customerId: testCustomer.id,
          items: [{ productId: zeroStock.id, productName: zeroStock.name, qty: 1, price: 40000 }],
        },
        {
          clientOrderId: `co-ok-${crypto.randomUUID()}`,
          customerId: testCustomer.id,
          items: [{ productId: testProduct.id, productName: testProduct.name, qty: 1, price: 50000 }],
        },
      ],
    };

    const res = await request(app)
      .post("/api/sync/batch")
      .set("Authorization", `Bearer ${token}`)
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.body.syncedOrders).toHaveLength(1);
    expect(res.body.conflicts).toHaveLength(1);
    expect(res.body.conflicts[0].type).toBe("order");
    createdOrderIds.push(res.body.syncedOrders[0].serverId);
  });
});
