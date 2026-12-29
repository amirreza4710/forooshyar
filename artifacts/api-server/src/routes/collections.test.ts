import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db, customersTable, collectionsTable } from "@workspace/db";
import app from "../app";
import {
  createTestUser,
  createTestCustomer,
  createTestProduct,
  tokenFor,
  cleanup,
} from "../test/fixtures";

describe("collections routes", () => {
  const createdUserIds: number[] = [];
  const createdCustomerIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdOrderIds: number[] = [];
  const createdCollectionIds: number[] = [];

  let managerToken: string;
  let customer: Awaited<ReturnType<typeof createTestCustomer>>;

  beforeEach(async () => {
    const manager = await createTestUser("مدیر عامل");
    createdUserIds.push(manager.id);
    managerToken = tokenFor(manager);

    customer = await createTestCustomer("مشتری تست وصولی");
    createdCustomerIds.push(customer.id);
  });

  afterEach(async () => {
    await cleanup({
      collectionIds: createdCollectionIds,
      orderIds: createdOrderIds,
      productIds: createdProductIds,
      customerIds: createdCustomerIds,
      userIds: createdUserIds,
    });
    createdCollectionIds.length = 0;
    createdOrderIds.length = 0;
    createdProductIds.length = 0;
    createdCustomerIds.length = 0;
    createdUserIds.length = 0;
  });

  const roleCases = [
    ["مدیر عامل", true], ["مدیر سیستم", true], ["admin", true],
    ["مدیر فروش", true], ["مدیر فروش / نماینده", true], ["manager", true],
    ["سرپرست فروش", true], ["سرپرست", true],
    ["حسابدار / مدیر مالی", true], ["حسابدار", true],
    ["انباردار", false], ["ویزیتور / نماینده فروش", false],
    ["نماینده فروش", false], ["ویزیتور", false], ["بازاریاب", false], ["نماینده", false],
    ["موزع / راننده", false], ["موزع", false], ["راننده", false],
  ] as const;

  it.each(roleCases)("وضعیت اولیه هر روش وصول برای نقش %s", async (role, finance) => {
    const actor = await createTestUser(role);
    createdUserIds.push(actor.id);
    for (const method of ["CASH", "CARD", "CHEQUE"] as const) {
      const response = await request(app)
        .post("/api/collections")
        .set("Authorization", `Bearer ${tokenFor(actor)}`)
        .send({ customerId: customer.id, method, amount: 1000, ...(method === "CHEQUE" ? { chequeNumber: "TEST-CHEQUE" } : {}) });
      expect(response.status).toBe(201);
      createdCollectionIds.push(response.body.id);
      const expected = finance && method !== "CHEQUE" ? "CLEARED" : "PENDING";
      expect(response.body.status).toBe(expected);
      const [stored] = await db.select().from(collectionsTable).where(eq(collectionsTable.id, response.body.id));
      expect(stored).toMatchObject({ status: expected, method, userId: actor.id });
    }
  });

  it.each(["CASH", "CARD"] as const)("وصول %s نماینده تا تایید مالی اثر ندارد و تکرار تایید مانده را دوباره کم نمی‌کند", async (method) => {
    const rep = await createTestUser("نماینده فروش");
    const finance = await createTestUser("حسابدار");
    createdUserIds.push(rep.id, finance.id);
    const prod = await createTestProduct(20, 50_000);
    createdProductIds.push(prod.id);
    const order = await request(app).post("/api/orders")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ customerId: customer.id, paymentMethod: "CREDIT", items: [{ productId: prod.id, productName: prod.name, qty: 2, price: 50_000 }] });
    expect(order.status).toBe(201);
    createdOrderIds.push(order.body.id);
    const balance = async () => (await db.select().from(customersTable).where(eq(customersTable.id, customer.id)))[0]?.balance;
    expect(await balance()).toBe(100_000);
    const pending = await request(app).post("/api/collections")
      .set("Authorization", `Bearer ${tokenFor(rep)}`)
      .send({ customerId: customer.id, orderId: order.body.id, method, amount: 40_000 });
    expect(pending.status).toBe(201);
    createdCollectionIds.push(pending.body.id);
    expect(pending.body.status).toBe("PENDING");
    expect(await balance()).toBe(100_000);
    const path = `/api/collections/${pending.body.id}`;
    const approveAs = (token: string) => request(app).patch(path).set("Authorization", `Bearer ${token}`).send({ status: "CLEARED" });
    expect((await approveAs(tokenFor(rep))).status).toBe(403);
    expect((await request(app).delete(path).set("Authorization", `Bearer ${tokenFor(rep)}`)).status).toBe(403);
    expect(await balance()).toBe(100_000);
    const rejectedBounce = await request(app).patch(path).set("Authorization", `Bearer ${tokenFor(finance)}`).send({ status: "BOUNCED" });
    expect(rejectedBounce.status).toBe(400);
    expect(await balance()).toBe(100_000);
    const [stillPending] = await db.select().from(collectionsTable).where(eq(collectionsTable.id, pending.body.id));
    expect(stillPending).toMatchObject({status: "PENDING", deletedAt: null});
    for (let i = 0; i < 2; i++) {
      const confirmed = await approveAs(tokenFor(finance));
      expect(confirmed.status).toBe(200);
      expect(confirmed.body.status).toBe("CLEARED");
      expect(await balance()).toBe(60_000);
    }
    const [cleared] = await db.select().from(collectionsTable).where(eq(collectionsTable.id, pending.body.id));
    expect(cleared).toMatchObject({status: "CLEARED", deletedAt: null, userId: rep.id});
  });

  it.each(["CASH", "CARD"] as const)("وصول %s تسویه‌شده مالی را نمی‌توان برگشتی کرد", async (method) => {
    const response = await request(app).post("/api/collections")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ customerId: customer.id, method, amount: 1000 });
    expect(response.status).toBe(201);
    createdCollectionIds.push(response.body.id);
    expect(response.body.status).toBe("CLEARED");
    const [before] = await db.select().from(collectionsTable).where(eq(collectionsTable.id, response.body.id));
    const rejected = await request(app).patch(`/api/collections/${response.body.id}`)
      .set("Authorization", `Bearer ${managerToken}`).send({ status: "BOUNCED" });
    expect(rejected.status).toBe(400);
    const [after] = await db.select().from(collectionsTable).where(eq(collectionsTable.id, response.body.id));
    expect(after).toEqual(before);
  });

  it("رد وصول نقدی در انتظار با حذف مالی مانده را تغییر نمی‌دهد", async () => {
    const rep = await createTestUser("نماینده فروش");
    createdUserIds.push(rep.id);
    const response = await request(app).post("/api/collections")
      .set("Authorization", `Bearer ${tokenFor(rep)}`)
      .send({ customerId: customer.id, method: "CASH", amount: 1000 });
    expect(response.status).toBe(201);
    createdCollectionIds.push(response.body.id);
    expect(response.body.status).toBe("PENDING");
    const [before] = await db.select().from(customersTable).where(eq(customersTable.id, customer.id));
    const deleted = await request(app).delete(`/api/collections/${response.body.id}`).set("Authorization", `Bearer ${managerToken}`);
    expect(deleted.status).toBe(204);
    const [stored] = await db.select().from(collectionsTable).where(eq(collectionsTable.id, response.body.id));
    expect(stored?.deletedAt).toBeInstanceOf(Date);
    const [after] = await db.select().from(customersTable).where(eq(customersTable.id, customer.id));
    expect(after?.balance).toBe(before?.balance);
  });

  it("نقدی بلافاصله CLEARED می‌شود و مانده بدهی مشتری را کاهش می‌دهد", async () => {
    const prod = await createTestProduct(10, 50_000);
    createdProductIds.push(prod.id);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prod.id, productName: prod.name, qty: 2, price: 50_000 }],
      });
    expect(orderRes.status).toBe(201);
    createdOrderIds.push(orderRes.body.id);

    const [afterOrder] = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customer.id));
    expect(afterOrder?.balance).toBe(100_000);

    const colRes = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        customerId: customer.id,
        orderId: orderRes.body.id,
        method: "CASH",
        amount: 40_000,
        notes: "پیش‌پرداخت نقدی",
      });
    expect(colRes.status).toBe(201);
    expect(colRes.body.status).toBe("CLEARED");
    expect(colRes.body.code).toBe(`COL-${String(colRes.body.id).padStart(4, "0")}`);
    createdCollectionIds.push(colRes.body.id);

    const [afterCash] = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customer.id));
    expect(afterCash?.balance).toBe(60_000);
  });

  it("چک صیادی در وضعیت PENDING ثبت می‌شود تا هنگام CLEARED بدهی کم شود و هنگام BOUNCED آمار بخورد", async () => {
    const prod = await createTestProduct(10, 80_000);
    createdProductIds.push(prod.id);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prod.id, productName: prod.name, qty: 1, price: 80_000 }],
      });
    createdOrderIds.push(orderRes.body.id);

    // چک بدون شماره یا شناسه صیادی خطای 400 میدهد
    const badCheque = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        customerId: customer.id,
        method: "CHEQUE",
        amount: 30_000,
      });
    expect(badCheque.status).toBe(400);

    const chequeRes = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        customerId: customer.id,
        method: "CHEQUE",
        amount: 50_000,
        chequeNumber: "778899",
        sayyadCode: "1600000000000001",
      });
    expect(chequeRes.status).toBe(201);
    expect(chequeRes.body.status).toBe("PENDING");
    createdCollectionIds.push(chequeRes.body.id);

    // تا وقتی چک PENDING است، بدهی همچنان 80,000 است
    const [duringPending] = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customer.id));
    expect(duringPending?.balance).toBe(80_000);

    // پاس شدن چک -> مانده 30,000
    const clearRes = await request(app)
      .patch(`/api/collections/${chequeRes.body.id}`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ status: "CLEARED" });
    expect(clearRes.status).toBe(200);

    const [afterClear] = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customer.id));
    expect(afterClear?.balance).toBe(30_000);

    // برگشت خوردن چک -> مانده برمی‌گردد به 80,000 و آمار BOUNCED محاسبه می‌شود
    const bounceRes = await request(app)
      .patch(`/api/collections/${chequeRes.body.id}`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ status: "BOUNCED" });
    expect(bounceRes.status).toBe(200);

    const [afterBounce] = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customer.id));
    expect(afterBounce?.balance).toBe(80_000);

    const summaryRes = await request(app)
      .get("/api/collections/stats/summary")
      .set("Authorization", `Bearer ${managerToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.bouncedChequesCount).toBeGreaterThanOrEqual(1);
    expect(summaryRes.body.bouncedChequesAmount).toBeGreaterThanOrEqual(50_000);
  });

  it("اتصال وصولی به سفارش متعلق به مشتری دیگر را رد می‌کند (400)", async () => {
    const otherCustomer = await createTestCustomer("مشتری دوم");
    createdCustomerIds.push(otherCustomer.id);

    const prod = await createTestProduct(10, 20_000);
    createdProductIds.push(prod.id);

    // ثبت سفارش برای مشتری اول
    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        customerId: customer.id,
        items: [{ productId: prod.id, productName: prod.name, qty: 1, price: 20_000 }],
      });
    expect(orderRes.status).toBe(201);
    createdOrderIds.push(orderRes.body.id);

    // تلاش برای ثبت وصولی برای مشتری دوم متصل به سفارش مشتری اول -> خطا 400
    const colRes = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        customerId: otherCustomer.id,
        orderId: orderRes.body.id,
        method: "CASH",
        amount: 20_000,
      });

    expect(colRes.status).toBe(400);
    expect(colRes.body.error).toContain("متعلق به مشتری انتخاب‌شده نیست");
  });

  it("ثبت هم‌زمان چند وصولی برای یک مشتری، مانده بدهی را بدون گم‌شدن به‌روزرسانی می‌کند (قفل سطری مشتری)", async () => {
    const prod = await createTestProduct(100, 10_000);
    createdProductIds.push(prod.id);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prod.id, productName: prod.name, qty: 10, price: 10_000 }],
      });
    expect(orderRes.status).toBe(201);
    createdOrderIds.push(orderRes.body.id);

    const [afterOrder] = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customer.id));
    expect(afterOrder?.balance).toBe(100_000);

    const CONCURRENT = 8;
    const AMOUNT = 10_000;
    const responses = await Promise.all(
      Array.from({ length: CONCURRENT }, () =>
        request(app)
          .post("/api/collections")
          .set("Authorization", `Bearer ${managerToken}`)
          .send({ customerId: customer.id, method: "CASH", amount: AMOUNT }),
      ),
    );

    for (const res of responses) {
      expect(res.status).toBe(201);
      createdCollectionIds.push(res.body.id);
    }

    const [afterConcurrent] = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customer.id));
    expect(afterConcurrent?.balance).toBe(100_000 - CONCURRENT * AMOUNT);
  });
});
