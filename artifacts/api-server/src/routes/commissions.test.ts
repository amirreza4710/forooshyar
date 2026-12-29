import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import app from "../app";
import {
  createTestUser,
  createTestCustomer,
  createTestProduct,
  tokenFor,
  cleanup,
} from "../test/fixtures";

describe("commissions routes", () => {
  const createdUserIds: number[] = [];
  const createdCustomerIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdOrderIds: number[] = [];
  const createdCollectionIds: number[] = [];
  const createdTargetIds: number[] = [];

  let managerToken: string;
  let repId: number;
  let repToken: string;
  let customerId: number;

  beforeEach(async () => {
    const manager = await createTestUser("مدیر عامل");
    const rep = await createTestUser("نماینده فروش");
    createdUserIds.push(manager.id, rep.id);
    managerToken = tokenFor(manager);
    repId = rep.id;
    repToken = tokenFor(rep);

    const customer = await createTestCustomer("مشتری پورسانت");
    createdCustomerIds.push(customer.id);
    customerId = customer.id;
  });

  afterEach(async () => {
    await cleanup({
      collectionIds: createdCollectionIds,
      targetIds: createdTargetIds,
      orderIds: createdOrderIds,
      productIds: createdProductIds,
      customerIds: createdCustomerIds,
      userIds: createdUserIds,
    });
    createdCollectionIds.length = 0;
    createdTargetIds.length = 0;
    createdOrderIds.length = 0;
    createdProductIds.length = 0;
    createdCustomerIds.length = 0;
    createdUserIds.length = 0;
  });

  it("پورسانت را صرفاً بر اساس وصولی‌های تسویه‌شده (CLEARED) و نرخ پلکانی تارگت محاسبه می‌کند", async () => {
    const product = await createTestProduct(50, 100_000);
    createdProductIds.push(product.id);

    // ثبت تارگت ۱۰۰,۰۰۰ ریالی برای ویزیتور
    const targetRes = await request(app)
      .post("/api/targets")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        userId: repId,
        title: "تارگت پورسانت تستی",
        targetType: "AMOUNT",
        targetAmount: 100_000,
        startDate: new Date(Date.now() - 86_400_000).toISOString(),
        endDate: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(targetRes.status).toBe(201);
    createdTargetIds.push(targetRes.body.id);

    // ثبت سفارش ۲۰۰,۰۰۰ ریالی توسط ویزیتور (تحقق ۲۰۰٪ تارگت => نرخ پورسانت ۳٪)
    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${repToken}`)
      .send({
        customerId,
        items: [{ productId: product.id, productName: product.name, qty: 2, price: 100_000 }],
      });
    expect(orderRes.status).toBe(201);
    createdOrderIds.push(orderRes.body.id);

    // هر دو وصول نماینده ابتدا PENDING هستند؛ فقط تایید مالی نقد پورسانت ایجاد می‌کند.
    const cashRes = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${repToken}`)
      .send({ customerId, method: "CASH", amount: 100_000 });
    expect(cashRes.status).toBe(201);
    createdCollectionIds.push(cashRes.body.id);

    const chequeRes = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${repToken}`)
      .send({
        customerId,
        method: "CHEQUE",
        amount: 100_000,
        chequeNumber: "445566",
      });
    expect(chequeRes.status).toBe(201);
    createdCollectionIds.push(chequeRes.body.id);

    expect(cashRes.body.status).toBe("PENDING");
    expect(chequeRes.body.status).toBe("PENDING");
    const beforeApproval = await request(app).get("/api/commissions/summary").set("Authorization", `Bearer ${repToken}`);
    expect(beforeApproval.status).toBe(200);
    expect(beforeApproval.body).toHaveLength(1);
    expect(beforeApproval.body[0]).toMatchObject({ userId: repId, validSalesTotal: 200_000, clearedCollectionsTotal: 0, earnedCommission: 0 });
    for (let i = 0; i < 2; i++) {
      const approval = await request(app).patch(`/api/collections/${cashRes.body.id}`)
        .set("Authorization", `Bearer ${managerToken}`).send({ status: "CLEARED" });
      expect(approval.status).toBe(200);
      expect(approval.body.status).toBe("CLEARED");
      const after = await request(app).get("/api/commissions/summary").set("Authorization", `Bearer ${repToken}`);
      expect(after.status).toBe(200);
      expect(after.body[0]).toMatchObject({ userId: repId, clearedCollectionsTotal: 100_000, earnedCommission: 3000 });
    }

    const summaryRes = await request(app)
      .get("/api/commissions/summary")
      .set("Authorization", `Bearer ${repToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body).toHaveLength(1);
    const repRow = summaryRes.body[0];
    expect(repRow.userId).toBe(repId);
    expect(repRow.validSalesTotal).toBe(200_000);
    expect(repRow.clearedCollectionsTotal).toBe(100_000);
    expect(repRow.commissionRate).toBe(3);
    expect(repRow.earnedCommission).toBe(3_000);
  });

  it("وصولی تسویه‌شده‌ای که حسابدار برای سفارش ویزیتور ثبت می‌کند به پورسانت همان ویزیتور می‌رسد", async () => {
    const product = await createTestProduct(50, 100_000);
    createdProductIds.push(product.id);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${repToken}`)
      .send({
        customerId,
        items: [{ productId: product.id, productName: product.name, qty: 2, price: 100_000 }],
      });
    expect(orderRes.status).toBe(201);
    createdOrderIds.push(orderRes.body.id);

    // حسابدار وصولی ۲۰۰٬۰۰۰ ریالی را برای سفارش ویزیتور ثبت و تسویه می‌کند
    const colRes = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ customerId, orderId: orderRes.body.id, method: "CASH", amount: 200_000 });
    expect(colRes.status).toBe(201);
    createdCollectionIds.push(colRes.body.id);

    const summaryRes = await request(app)
      .get("/api/commissions/summary")
      .set("Authorization", `Bearer ${repToken}`);
    expect(summaryRes.status).toBe(200);
    const repRow = summaryRes.body.find((r: { userId: number }) => r.userId === repId);
    expect(repRow).toBeDefined();
    expect(repRow.clearedCollectionsTotal).toBe(200_000);
    expect(repRow.earnedCommission).toBeGreaterThan(0);
  });

  it("انباردار و موزع به پورسانت سایر نمایندگان دسترسی ندارند (ردیف خالی)", async () => {
    const warehouse = await createTestUser("انباردار");
    const driver = await createTestUser("موزع / راننده");
    createdUserIds.push(warehouse.id, driver.id);

    for (const user of [warehouse, driver]) {
      const res = await request(app)
        .get("/api/commissions/summary")
        .set("Authorization", `Bearer ${tokenFor(user)}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
      expect(res.body.find((r: { userId: number }) => r.userId === repId)).toBeUndefined();
    }
  });
});
