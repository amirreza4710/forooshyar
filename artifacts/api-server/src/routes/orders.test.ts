import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import app from "../app";
import { db, ordersTable, productsTable, customersTable, visitsTable, deliveriesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { createTestUser, createTestCustomer, createTestProduct, tokenFor, cleanup } from "../test/fixtures";

describe("POST /api/orders", () => {
  let user: Awaited<ReturnType<typeof createTestUser>>;
  let customer: Awaited<ReturnType<typeof createTestCustomer>>;
  let token: string;
  const createdOrderIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdVisitIds: number[] = [];
  const createdCollectionIds: number[] = [];
  const extraUserIds: number[] = [];

  beforeEach(async () => {
    user = await createTestUser();
    customer = await createTestCustomer();
    token = tokenFor(user);
  });

  afterEach(async () => {
    await cleanup({
      collectionIds: createdCollectionIds.splice(0),
      visitIds: createdVisitIds.splice(0),
      orderIds: createdOrderIds.splice(0),
      productIds: createdProductIds.splice(0),
      customerIds: [customer.id],
      userIds: [user.id, ...extraUserIds.splice(0)],
    });
  });

  // No pool.end() here: lib/db exports one module-level pool shared by every test
  // file in the same worker. Closing it here can tear down a connection that
  // another file is using inside a transaction, leaving row locks (`SELECT ... FOR
  // UPDATE`) held so the following test blocks until it times out.

  it("سفارش رو ثبت می‌کنه و موجودی محصول رو کم می‌کنه", async () => {
    const product = await createTestProduct(10, 5000);
    createdProductIds.push(product.id);

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: product.id, productName: product.name, qty: 3, price: 5000 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.total).toBe(15000);
    createdOrderIds.push(res.body.id);

    const [updated] = await db.select().from(productsTable).where(eq(productsTable.id, product.id));
    expect(updated?.stock).toBe(7); // 10 - 3
  });

  it("اگه موجودی کافی نباشه، سفارش رو رد می‌کنه (409) و موجودی رو دست نمی‌زنه", async () => {
    const product = await createTestProduct(2, 5000);
    createdProductIds.push(product.id);

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: product.id, productName: product.name, qty: 5, price: 5000 }],
      });

    expect(res.status).toBe(409);

    const [unchanged] = await db.select().from(productsTable).where(eq(productsTable.id, product.id));
    expect(unchanged?.stock).toBe(2); // دست‌نخورده
  });

  it("برای شناسه‌ی محصول ناموجود، خطای 400 برمی‌گردونه", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: 999999999, productName: "محصول ناموجود", qty: 1, price: 1000 }],
      });

    expect(res.status).toBe(400);
  });

  it("تعداد نامعتبر (صفر یا منفی) رو رد می‌کنه (400)", async () => {
    const product = await createTestProduct(10, 5000);
    createdProductIds.push(product.id);

    const resZero = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: product.id, productName: product.name, qty: 0, price: 5000 }],
      });

    expect(resZero.status).toBe(400);

    const resNegative = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: product.id, productName: product.name, qty: -2, price: 5000 }],
      });

    expect(resNegative.status).toBe(400);
  });

  it("قیمت نامعتبر (منفی) رو رد می‌کنه (400)", async () => {
    const product = await createTestProduct(10, 5000);
    createdProductIds.push(product.id);

    const resNegative = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: product.id, productName: product.name, qty: 1, price: -100 }],
      });

    expect(resNegative.status).toBe(400);
  });

  it("بدون توکن معتبر، درخواست رد میشه (401)", async () => {
    const res = await request(app)
      .post("/api/orders")
      .send({ customerId: customer.id, items: [] });

    expect(res.status).toBe(401);
  });

  it("وقتی چند آیتم داره، موجودی همه‌شون رو درست کم می‌کنه", async () => {
    const productA = await createTestProduct(10, 2000);
    const productB = await createTestProduct(5, 3000);
    createdProductIds.push(productA.id, productB.id);

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [
          { productId: productA.id, productName: productA.name, qty: 4, price: 2000 },
          { productId: productB.id, productName: productB.name, qty: 2, price: 3000 },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.total).toBe(4 * 2000 + 2 * 3000);
    createdOrderIds.push(res.body.id);

    const [a] = await db.select().from(productsTable).where(eq(productsTable.id, productA.id));
    const [b] = await db.select().from(productsTable).where(eq(productsTable.id, productB.id));
    expect(a?.stock).toBe(6);
    expect(b?.stock).toBe(3);
  });

  async function createOrder() {
    const product = await createTestProduct(10, 1000);
    createdProductIds.push(product.id);

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: product.id, productName: product.name, qty: 1, price: 1000 }],
      });

    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.id);
    return res.body as { id: number; code: string };
  }

  it("کد سفارش از سریال همان سازمان می‌آید (پیشوند + شماره ترتیبی)", async () => {
    const order = await createOrder();

    // پیشوند پیش‌فرض سازمان تستی ORD- است؛ شماره از سریال سازمان می‌آید، نه از id ردیف
    expect(order.code).toMatch(/^ORD-\d+$/);
  });

  // Regression: the code used to be `9000 + id`, so hard-deleting an order
  // made the next one reuse a code that already existed in the table.
  // حالا شماره از شمارنده سازمان می‌آید و با حذف ردیف برنمی‌گردد.
  it("بعد از حذف قطعی یک سفارش، کدش دوباره استفاده نمیشه", async () => {
    const first = await createOrder();
    await db.delete(ordersTable).where(eq(ordersTable.id, first.id));
    createdOrderIds.length = 0;

    const second = await createOrder();

    expect(second.code).not.toBe(first.code);
    expect(second.code).toMatch(/^ORD-\d+$/);
  });

  it("یکتایی کد سفارش در سطح سازمان اعمال میشه", async () => {
    const order = await createOrder();

    await expect(
      db.insert(ordersTable).values({
        code: order.code,
        organizationId: user.organizationId,
        customerId: customer.id,
        customerName: customer.name,
        repName: "کاربر تستی",
      }),
    ).rejects.toThrow();
  });

  it("سفارش در صورت عبور از سقف اعتبار مشتری ریجکت میشه (ORD-F02)", async () => {
    // تنظیم سقف اعتبار ۵,۰۰۰ ریال برای مشتری
    await db
      .update(customersTable)
      .set({ creditLimit: 5000 })
      .where(eq(customersTable.id, customer.id));

    const product = await createTestProduct(10, 3000);
    createdProductIds.push(product.id);

    // ثبت سفارش اول: ۳,۰۰۰ ریال (مجاز)
    const firstRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: product.id, productName: product.name, qty: 1, price: 3000 }],
      });
    expect(firstRes.status).toBe(201);
    createdOrderIds.push(firstRes.body.id);

    // ثبت سفارش دوم: ۳,۰۰۰ ریال (مجموع ۶,۰۰۰ > سقف ۵,۰۰۰ => ریجکت)
    const secondRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: product.id, productName: product.name, qty: 1, price: 3000 }],
      });
    expect(secondRes.status).toBe(400);
    expect(secondRes.body.error).toContain("سقف اعتبار");
  });

  it("سفارش نقدی از سقف اعتبار عبور نمی‌کند و ریجکت نمی‌شود (CASH)", async () => {
    await db
      .update(customersTable)
      .set({ creditLimit: 5000 })
      .where(eq(customersTable.id, customer.id));

    const product = await createTestProduct(10, 8000);
    createdProductIds.push(product.id);

    // سفارش نقدی ۸,۰۰۰ ریالی با وجود سقف ۵,۰۰۰ باید مجاز باشد چون همان لحظه پرداخت می‌شود
    const cashRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CASH",
        items: [{ productId: product.id, productName: product.name, qty: 1, price: 8000 }],
      });
    expect(cashRes.status).toBe(201);
    createdOrderIds.push(cashRes.body.id);

    // سفارش نقدی نباید مانده بدهی مشتری را افزایش دهد
    const [afterCash] = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customer.id));
    expect(afterCash?.balance).toBe(0);

    // و سفارش اعتباری بعدی هنوز کل سقف ۵,۰۰۰ را در اختیار دارد
    const creditRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: product.id, productName: product.name, qty: 1, price: 5000 }],
      });
    expect(creditRes.status).toBe(201);
    createdOrderIds.push(creditRes.body.id);
  });

  it("سفارش متصل به ویزیت ثبت میشه و ویزیت رو به ORDERED آپدیت میکنه (ORD-F01)", async () => {
    // ایجاد ویزیت
    const [visit] = await db
      .insert(visitsTable)
      .values({
        code: `VIS-TEST-${Date.now()}`,
        organizationId: user.organizationId,
        customerId: customer.id,
        customerName: customer.name,
        userId: user.id,
        repName: user.name,
        status: "IN_PROGRESS",
      })
      .returning();
    createdVisitIds.push(visit!.id);

    const product = await createTestProduct(10, 2000);
    createdProductIds.push(product.id);

    // ثبت سفارش با پیوند visitId
    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        visitId: visit!.id,
        items: [{ productId: product.id, productName: product.name, qty: 1, price: 2000 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.visitId).toBe(visit!.id);
    createdOrderIds.push(res.body.id);

    // بررسی آپدیت دوطرفه در visitsTable
    const [updatedVisit] = await db
      .select()
      .from(visitsTable)
      .where(eq(visitsTable.id, visit!.id));

    expect(updatedVisit?.orderId).toBe(res.body.id);
    expect(updatedVisit?.result).toBe("ORDERED");
  });

  it("تخفیف فاکتور و اشانتیون (isBonus) را دقیق محاسبه کرده و موجودی اشانتیون را هم کم می‌کند", async () => {
    const product = await createTestProduct(20, 10_000);
    createdProductIds.push(product.id);

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        discount: 5_000,
        paymentMethod: "CREDIT",
        notes: "سفارش اعتباری با اشانتیون",
        items: [
          { productId: product.id, productName: product.name, qty: 3, price: 10_000, isBonus: false },
          { productId: product.id, productName: product.name, qty: 2, price: 10_000, isBonus: true },
        ],
      });

    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.id);
    expect(res.body.subtotal).toBe(30_000);
    expect(res.body.discount).toBe(5_000);
    expect(res.body.total).toBe(25_000);
    expect(res.body.paymentMethod).toBe("CREDIT");
    expect(res.body.items[1].price).toBe(0);
    expect(res.body.items[1].isBonus).toBe(true);

    const [updatedProd] = await db
      .select()
      .from(productsTable)
      .where(eq(productsTable.id, product.id));
    expect(updatedProd?.stock).toBe(15);
  });

  it("هنگام لغو (PATCH) و حذف (DELETE) سفارش، موجودی کالا به انبار برمی‌گردد", async () => {
    const prod = await createTestProduct(10, 4_000);
    createdProductIds.push(prod.id);

    const orderA = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: prod.id, productName: prod.name, qty: 4, price: 4_000 }],
      });
    expect(orderA.status).toBe(201);
    createdOrderIds.push(orderA.body.id);

    const cancelRes = await request(app)
      .patch(`/api/orders/${orderA.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "لغو شده" });
    expect(cancelRes.status).toBe(200);

    // M1 RBAC: ویزیتور فقط سفارش «در انتظار» را می‌تواند لغو کند؛ لغو دوباره 403 می‌دهد
    // و مهم‌تر اینکه موجودی نباید دوبار برگردد.
    const cancelTwice = await request(app)
      .patch(`/api/orders/${orderA.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "لغو شده" });
    expect(cancelTwice.status).toBe(403);

    const [afterCancel] = await db
      .select()
      .from(productsTable)
      .where(eq(productsTable.id, prod.id));
    expect(afterCancel?.stock).toBe(10);

    const orderB = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: prod.id, productName: prod.name, qty: 3, price: 4_000 }],
      });
    createdOrderIds.push(orderB.body.id);

    const deleteRes = await request(app)
      .delete(`/api/orders/${orderB.body.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(deleteRes.status).toBe(204);

    const [afterDelete] = await db
      .select()
      .from(productsTable)
      .where(eq(productsTable.id, prod.id));
    expect(afterDelete?.stock).toBe(10);
  });

  it("ویزیتور صرفاً سفارش‌های خود را می‌بیند و مشتری دارای چک برگشتی مسدود می‌شود", async () => {
    const otherRep = await createTestUser("نماینده فروش");
    extraUserIds.push(otherRep.id);
    const otherToken = tokenFor(otherRep);

    // M1 RBAC: تغییر وضعیت وصولی/چک فقط توسط واحد مالی یا سرپرست/مدیر مجاز است
    const manager = await createTestUser("مدیر فروش");
    extraUserIds.push(manager.id);
    const managerToken = tokenFor(manager);

    const prod = await createTestProduct(10, 5_000);
    createdProductIds.push(prod.id);

    const ownOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: prod.id, productName: prod.name, qty: 1, price: 5_000 }],
      });
    createdOrderIds.push(ownOrder.body.id);

    const otherList = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${otherToken}`);
    expect(otherList.status).toBe(200);
    expect(otherList.body.some((o: any) => o.id === ownOrder.body.id)).toBe(false);

    const otherDetail = await request(app)
      .get(`/api/orders/${ownOrder.body.id}`)
      .set("Authorization", `Bearer ${otherToken}`);
    expect(otherDetail.status).toBe(403);

    // ثبت چک برگشتی و تلاش برای ثبت سفارش جدید
    const colRes = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        method: "CHEQUE",
        amount: 20_000,
        chequeNumber: "998877",
      });
    createdCollectionIds.push(colRes.body.id);
    const bounceRes = await request(app)
      .patch(`/api/collections/${colRes.body.id}`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ status: "BOUNCED" });
    expect(bounceRes.status).toBe(200);

    const blockedOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: prod.id, productName: prod.name, qty: 1, price: 5_000 }],
      });
    expect(blockedOrder.status).toBe(400);
    expect(blockedOrder.body.error).toContain("چک برگشتی");
  });

  it("سفارش تکمیل‌شده و وصولی تسویه‌شده را در محاسبه سقف اعتبار با دفتر معین تطبیق می‌دهد", async () => {
    await db
      .update(customersTable)
      .set({ creditLimit: 10_000 })
      .where(eq(customersTable.id, customer.id));

    const prod = await createTestProduct(50, 1_000);
    createdProductIds.push(prod.id);

    // ثبت یک سفارش قبلی به مبلغ 7,000 ریال و تغییر وضعیت به «تکمیل شده»
    const prevOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prod.id, productName: prod.name, qty: 7, price: 1_000 }],
      });
    expect(prevOrder.status).toBe(201);
    createdOrderIds.push(prevOrder.body.id);

    await db
      .update(ordersTable)
      .set({ status: "تکمیل شده" })
      .where(eq(ordersTable.id, prevOrder.body.id));

    // تلاش برای ثبت سفارش 4,000 ریال (7,000 قبلی + 4,000 جدید = 11,000 > سقف 10,000 => خطا)
    const overLimitRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prod.id, productName: prod.name, qty: 4, price: 1_000 }],
      });
    expect(overLimitRes.status).toBe(400);
    expect(overLimitRes.body.error).toContain("سقف اعتبار");

    // ثبت وصول نماینده تا تایید مالی نباید سقف اعتبار را آزاد کند
    const colRes = await request(app)
      .post("/api/collections")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        method: "CASH",
        amount: 5_000,
      });
    expect(colRes.status).toBe(201);
    createdCollectionIds.push(colRes.body.id);

    expect(colRes.body.status).toBe("PENDING");
    const [pendingCustomer] = await db.select().from(customersTable).where(eq(customersTable.id, customer.id));
    expect(pendingCustomer?.balance).toBe(7_000);
    const stillBlocked = await request(app).post("/api/orders").set("Authorization", `Bearer ${token}`)
      .send({ customerId: customer.id, paymentMethod: "CREDIT", items: [{ productId: prod.id, productName: prod.name, qty: 4, price: 1_000 }] });
    expect(stillBlocked.status).toBe(400);
    expect(stillBlocked.body.error).toContain("سقف اعتبار");
    const finance = await createTestUser("حسابدار");
    extraUserIds.push(finance.id);
    const approved = await request(app).patch(`/api/collections/${colRes.body.id}`)
      .set("Authorization", `Bearer ${tokenFor(finance)}`).send({ status: "CLEARED" });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe("CLEARED");
    const [approvedCustomer] = await db.select().from(customersTable).where(eq(customersTable.id, customer.id));
    expect(approvedCustomer?.balance).toBe(2_000);

    // اکنون مانده بدهی 7,000 - 5,000 = 2,000 ریال است؛ سفارش 4,000 ریالی (مجموع 6,000 <= 10,000) باید مجاز باشد
    const allowedRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prod.id, productName: prod.name, qty: 4, price: 1_000 }],
      });
    expect(allowedRes.status).toBe(201);
    createdOrderIds.push(allowedRes.body.id);
  });

  it("دو سفارش همزمان با قفل سطری مشتری اعتبارسنجی شده و از عبور سقف اعتبار جلوگیری می‌کنند", async () => {
    await db
      .update(customersTable)
      .set({ creditLimit: 5_000 })
      .where(eq(customersTable.id, customer.id));

    const prod = await createTestProduct(50, 3_000);
    createdProductIds.push(prod.id);

    const [res1, res2] = await Promise.all([
      request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${token}`)
        .send({
          customerId: customer.id,
          paymentMethod: "CREDIT",
          items: [{ productId: prod.id, productName: prod.name, qty: 1, price: 3_000 }],
        }),
      request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${token}`)
        .send({
          customerId: customer.id,
          paymentMethod: "CREDIT",
          items: [{ productId: prod.id, productName: prod.name, qty: 1, price: 3_000 }],
        }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 400]);
    if (res1.status === 201) createdOrderIds.push(res1.body.id);
    if (res2.status === 201) createdOrderIds.push(res2.body.id);
  });

  it("شکست در خواندن اطلاعات مالی مشتری خطا داده و ثبت سفارش را متوقف می‌کند (Fail-Closed)", async () => {
    const prod = await createTestProduct(10, 2_000);
    createdProductIds.push(prod.id);

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: 999999,
        items: [{ productId: prod.id, productName: prod.name, qty: 1, price: 2_000 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("یافت نشد");

    // اطمینان از کسر نشدن موجودی کالا
    const [p] = await db
      .select({ stock: productsTable.stock })
      .from(productsTable)
      .where(eq(productsTable.id, prod.id));
    expect(p?.stock).toBe(10);
  });

  it("جزئیات سفارش فیلدهای returnedAmount و returnedItems را برای سفارش دارای مرجوعی برمی‌گرداند", async () => {
    const prod = await createTestProduct(10, 10_000);
    createdProductIds.push(prod.id);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: prod.id, productName: prod.name, qty: 3, price: 10_000 }],
      });

    expect(orderRes.status).toBe(201);
    createdOrderIds.push(orderRes.body.id);

    // افزودن حواله دارای مرجوعی
    const [deliv] = await db
      .insert(deliveriesTable)
      .values({
        code: `DLV-TEST-${Date.now()}`,
        organizationId: user.organizationId,
        orderId: orderRes.body.id,
        orderCode: orderRes.body.code,
        customerId: customer.id,
        customerName: customer.name,
        driverId: user.id,
        driverName: user.name,
        status: "PARTIAL_RETURN",
        returnedAmount: 10_000,
        returnedItems: [{ productId: prod.id, productName: prod.name, qty: 1, price: 10_000, restock: true }],
      })
      .returning();

    const getRes = await request(app)
      .get(`/api/orders/${orderRes.body.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.returnedAmount).toBe(10_000);
    expect(getRes.body.returnedItems).toHaveLength(1);
    expect(getRes.body.returnedItems[0].productId).toBe(prod.id);
    expect(getRes.body.returnedItems[0].qty).toBe(1);
    expect(getRes.body.customerPhone).toBe(customer.phone);
    expect(getRes.body.customerAddress).toBe(customer.address);

    // بررسی حضور شماره و نشانی در لیست فاکتورها
    const listRes = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    const listed = listRes.body.find((o: any) => o.id === orderRes.body.id);
    expect(listed?.customerPhone).toBe(customer.phone);

    // پاک‌سازی رکورد موقت حواله
    await db.delete(deliveriesTable).where(eq(deliveriesTable.id, deliv.id));
  });

  it("فیلدهای بسته بندی کالا (pack و unitsPerPack) در ثبت و بازیابی فاکتور سریالایز می‌شوند", async () => {
    const [cartonProd] = await db
      .insert(productsTable)
      .values({
        code: `PRD-PACK-${Date.now()}`,
        organizationId: user.organizationId,
        name: "روغن سرخ کردنی کارتن ۲۴ عددی",
        category: "روغنیات",
        pack: "کارتن",
        unitsPerPack: 24,
        price: 50_000,
        stock: 100,
      })
      .returning();
    createdProductIds.push(cartonProd!.id);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [
          { productId: cartonProd!.id, productName: cartonProd!.name, qty: 24, price: 50_000 },
        ],
      });

    expect(orderRes.status).toBe(201);
    createdOrderIds.push(orderRes.body.id);
    expect(orderRes.body.items[0].pack).toBe("کارتن");
    expect(orderRes.body.items[0].unitsPerPack).toBe(24);

    const getRes = await request(app)
      .get(`/api/orders/${orderRes.body.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.items[0].pack).toBe("کارتن");
    expect(getRes.body.items[0].unitsPerPack).toBe(24);
  });
});
