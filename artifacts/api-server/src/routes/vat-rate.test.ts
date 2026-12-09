import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import app from "../app";
import {
  db,
  organizationsTable,
  userOrganizationsTable,
  usersTable,
  customersTable,
  productsTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  createTestUser,
  createTestCustomer,
  createTestProduct,
  tokenFor,
  cleanup,
  getTestOrg,
} from "../test/fixtures";

/**
 * تست‌های نرخ مالیات بر ارزش افزوده به‌ازای هر سازمان (Fix B).
 *
 * تفسیر تصمیم کاربر: نرخ «متغیر» و «دستی» در «تنظیمات مدیریت» است، پس
 * نرخ به‌ازای هر سازمان ذخیره می‌شود (organizations.vatRate) — هر
 * سازمان نرخ خودش را دارد و همان نرخ روی سفارش‌های همان سازمان اعمال
 * می‌شود. اگر منظور کاربر یک نرخ واقعاً سراسری بود، این انتخاب باید
 * اصلاح شود.
 *
 * - PATCH برندینگ: مدیر سازمان نرخ را می‌گذارد؛ کمتر از ۰، بیشتر از
 *   ۱۰۰ و غیرعدد ۴۰۰ می‌گیرند؛ null یعنی برگشت به ۰ (بدون مالیات).
 * - POST /orders: مالیات روی مبلغ پس از تخفیف؛ نرخ و مبلغ روی سفارش
 *   اسنپ‌شات می‌شوند. مثال قرارداد: جمع ۱۰۰٬۰۰۰ با نرخ ۱۰٪ →
 *   مالیات ۱۰٬۰۰۰ و جمع کل ۱۱۰٬۰۰۰. نرخ ۰ یعنی جمع دقیقاً مثل قبل.
 * - GET /reports/sales: totalVat جمع مالیات سفارش‌هاست.
 */
describe("VAT rate per organization (Fix B)", () => {
  let managerA: Awaited<ReturnType<typeof createTestUser>>;
  let customer: Awaited<ReturnType<typeof createTestCustomer>>;
  let tokenManagerA: string;
  let orgAId: number;

  const createdOrgIds: number[] = [];
  const createdUserIds: number[] = [];
  const createdCustomerIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdOrderIds: number[] = [];

  async function makeOrg(name: string) {
    const [org] = await db
      .insert(organizationsTable)
      .values({ name })
      .returning();
    createdOrgIds.push(org!.id);
    return org!;
  }

  async function makeOrgUser(orgId: number, username: string) {
    const [user] = await db
      .insert(usersTable)
      .values({
        username,
        password: "Test1234!",
        name: `کاربر ${username}`,
        role: "مدیر فروش / نماینده",
        organizationId: orgId,
      })
      .returning();
    createdUserIds.push(user!.id);
    await db
      .insert(userOrganizationsTable)
      .values({
        userId: user!.id,
        organizationId: orgId,
        role: "manager",
        approvedBy: user!.id,
        approvedAt: new Date(),
      })
      .onConflictDoNothing();
    return user!;
  }

  async function setVatRate(token: string, orgId: number, vatRate: unknown) {
    return request(app)
      .patch(`/api/organizations/${orgId}/branding`)
      .set("Authorization", `Bearer ${token}`)
      .send({ vatRate });
  }

  async function createOrder(
    token: string,
    customerId: number,
    productId: number,
    price: number,
    qty = 1,
    discount = 0,
  ) {
    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId,
        discount,
        items: [{ productId, productName: "کالای تستی", qty, price }],
      });
    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.id);
    return res.body as {
      id: number;
      subtotal: number;
      discount: number;
      vatRate: number;
      vatAmount: number;
      total: number;
    };
  }

  beforeEach(async () => {
    const orgA = await getTestOrg();
    orgAId = orgA.id;
    managerA = await createTestUser("مدیر عامل");
    createdUserIds.push(managerA.id);
    tokenManagerA = tokenFor(managerA);
    customer = await createTestCustomer();
    createdCustomerIds.push(customer.id);
  });

  afterEach(async () => {
    await cleanup({
      orderIds: createdOrderIds.splice(0),
      productIds: createdProductIds.splice(0),
      customerIds: createdCustomerIds.splice(0),
      userIds: createdUserIds.splice(0),
      organizationIds: createdOrgIds.splice(0),
    });
  });

  it("manager sets the org VAT rate and GET /organizations/active returns it", async () => {
    const res = await setVatRate(tokenManagerA, orgAId, 10);
    expect(res.status).toBe(200);
    expect(res.body.vatRate).toBe(10);

    const active = await request(app)
      .get("/api/organizations/active")
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(active.status).toBe(200);
    expect(active.body.vatRate).toBe(10);
  });

  it("rejects rates below 0, above 100 and non-numeric values with 400", async () => {
    expect((await setVatRate(tokenManagerA, orgAId, 0)).status).toBe(200);
    for (const bad of [-1, 101, "abc"]) {
      const res = await setVatRate(tokenManagerA, orgAId, bad);
      expect(res.status).toBe(400);
    }
    // مقدار قبلی عوض نشده است (پیش‌فرض ۰)
    const active = await request(app)
      .get("/api/organizations/active")
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(active.body.vatRate).toBe(0);
  });

  it("null resets the rate to 0 (no VAT)", async () => {
    expect((await setVatRate(tokenManagerA, orgAId, 10)).status).toBe(200);
    const res = await setVatRate(tokenManagerA, orgAId, null);
    expect(res.status).toBe(200);
    expect(res.body.vatRate).toBe(0);
  });

  it("order at 10%: subtotal 100,000 → VAT 10,000, total 110,000 (rate snapshotted on the order)", async () => {
    expect((await setVatRate(tokenManagerA, orgAId, 10)).status).toBe(200);
    const product = await createTestProduct(100);
    createdProductIds.push(product.id);

    const order = await createOrder(
      tokenManagerA,
      customer.id,
      product.id,
      100_000,
    );
    expect(order.subtotal).toBe(100_000);
    expect(order.discount).toBe(0);
    expect(order.vatRate).toBe(10);
    expect(order.vatAmount).toBe(10_000);
    expect(order.total).toBe(110_000);

    // چاپ فاکتور هم نرخ و مبلغ مالیات را برمی‌گرداند
    const invoice = await request(app)
      .get(`/api/orders/${order.id}/invoice`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(invoice.status).toBe(200);
    expect(invoice.body.organization.vatRate).toBe(10);
    expect(invoice.body.order.vatAmount).toBe(10_000);
    expect(invoice.body.order.total).toBe(110_000);
  });

  it("VAT is charged on the amount after discount: 120,000 − 20,000 at 10% → VAT 10,000, total 110,000", async () => {
    expect((await setVatRate(tokenManagerA, orgAId, 10)).status).toBe(200);
    const product = await createTestProduct(100);
    createdProductIds.push(product.id);

    const order = await createOrder(
      tokenManagerA,
      customer.id,
      product.id,
      60_000,
      2,
      20_000,
    );
    expect(order.subtotal).toBe(120_000);
    expect(order.vatAmount).toBe(10_000);
    expect(order.total).toBe(110_000);
  });

  it("rate 0 leaves totals exactly as before (no VAT)", async () => {
    expect((await setVatRate(tokenManagerA, orgAId, 0)).status).toBe(200);
    const product = await createTestProduct(100);
    createdProductIds.push(product.id);

    const order = await createOrder(
      tokenManagerA,
      customer.id,
      product.id,
      100_000,
      1,
      20_000,
    );
    expect(order.vatRate).toBe(0);
    expect(order.vatAmount).toBe(0);
    expect(order.total).toBe(80_000);
  });

  it("changing the rate later does not rewrite earlier orders (snapshot)", async () => {
    expect((await setVatRate(tokenManagerA, orgAId, 10)).status).toBe(200);
    const product = await createTestProduct(100);
    createdProductIds.push(product.id);
    const order = await createOrder(
      tokenManagerA,
      customer.id,
      product.id,
      100_000,
    );
    expect(order.total).toBe(110_000);

    expect((await setVatRate(tokenManagerA, orgAId, 0)).status).toBe(200);
    const reread = await request(app)
      .get(`/api/orders/${order.id}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(reread.status).toBe(200);
    expect(reread.body.vatRate).toBe(10);
    expect(reread.body.vatAmount).toBe(10_000);
    expect(reread.body.total).toBe(110_000);
  });

  it("each organization has its own rate, and the sales report sums VAT per org", async () => {
    // سازمان A را به ۰ برگردان تا این تست مستقل از ترتیب اجرا باشد
    expect((await setVatRate(tokenManagerA, orgAId, 0)).status).toBe(200);
    // سازمان B با نرخ ۵٪ — کاملاً جدا از سازمان A
    const orgB = await makeOrg(`TEST-ORG-B-${Date.now()}`);
    const managerB = await makeOrgUser(orgB.id, `test_vat_b_${Date.now()}`);
    const tokenManagerB = tokenFor(managerB, orgB.id);
    expect((await setVatRate(tokenManagerB, orgB.id, 5)).status).toBe(200);

    const [customerB] = await db
      .insert(customersTable)
      .values({
        code: `TEST-VAT-CUST-${Date.now()}`,
        name: "مشتری سازمان B",
        phone: "0000000000",
        organizationId: orgB.id,
      })
      .returning();
    createdCustomerIds.push(customerB!.id);

    const productB = await db
      .insert(productsTable)
      .values({
        code: `TEST-VAT-PROD-${Date.now()}`,
        name: "محصول تستی B",
        category: "تستی",
        price: 100_000,
        stock: 100,
        organizationId: orgB.id,
      })
      .returning();
    createdProductIds.push(productB[0]!.id);

    const orderB = await createOrder(
      tokenManagerB,
      customerB!.id,
      productB[0]!.id,
      100_000,
    );
    expect(orderB.vatRate).toBe(5);
    expect(orderB.vatAmount).toBe(5_000);
    expect(orderB.total).toBe(105_000);

    // سازمان A هنوز نرخ خودش را دارد (۰) — نشت نرخ بین سازمان‌ها نیست
    const activeA = await request(app)
      .get("/api/organizations/active")
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(activeA.body.vatRate).toBe(0);

    const report = await request(app)
      .get("/api/reports/sales")
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(report.status).toBe(200);
    expect(report.body.totalVat).toBe(5_000);
    expect(report.body.totalSales).toBe(105_000);
  });
});
