import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import crypto from "crypto";
import app from "../app";
import {
  db,
  organizationsTable,
  userOrganizationsTable,
  usersTable,
  customersTable,
  productsTable,
  ordersTable,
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
 * تست‌های سربرگ فاکتور و شماره‌گذاری به‌ازای هر سازمان (PR-2).
 * - برندینگ: فقط مدیر سازمان فعال می‌تواند ویرایش کند؛ سازمان دیگر 403 می‌گیرد.
 * - شماره فاکتور: پیشوند سازمان + شمارنده همان سازمان؛ هم‌زمانی شماره تکراری نمی‌سازد.
 * - چاپ: GET /orders/:id/invoice برندینگ سازمان فعال را برمی‌گرداند.
 */
describe("Invoice letterhead per organization (PR-2)", () => {
  let managerA: Awaited<ReturnType<typeof createTestUser>>;
  let repA: Awaited<ReturnType<typeof createTestUser>>;
  let customer: Awaited<ReturnType<typeof createTestCustomer>>;
  let tokenManagerA: string;
  let tokenRepA: string;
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

  async function makeOrgUser(orgId: number, username: string, role: "manager" | "rep" = "rep") {
    const [user] = await db
      .insert(usersTable)
      .values({
        username,
        password: "x",
        name: `کاربر ${username}`,
        role: role === "manager" ? "مدیر فروش / نماینده" : "نماینده فروش",
        organizationId: orgId,
      })
      .returning();
    createdUserIds.push(user!.id);
    await db
      .insert(userOrganizationsTable)
      .values({
        userId: user!.id,
        organizationId: orgId,
        role,
        approvedBy: user!.id,
        approvedAt: new Date(),
      })
      .onConflictDoNothing();
    return user!;
  }

  async function setOrgPrefix(orgId: number, prefix: string | null) {
    await db
      .update(organizationsTable)
      .set({ invoicePrefix: prefix })
      .where(eq(organizationsTable.id, orgId));
  }

  async function createOrder(token: string, productId: number, productName: string) {
    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId, productName, qty: 1, price: 1000 }],
      });
    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.id);
    return res.body as { id: number; code: string };
  }

  function codeSuffix(code: string, prefix: string): number {
    expect(code.startsWith(prefix)).toBe(true);
    const n = Number(code.slice(prefix.length));
    expect(Number.isSafeInteger(n) && n >= 1).toBe(true);
    return n;
  }

  beforeEach(async () => {
    const orgA = await getTestOrg();
    orgAId = orgA.id;
    managerA = await createTestUser("مدیر عامل");
    createdUserIds.push(managerA.id);
    tokenManagerA = tokenFor(managerA);
    repA = await createTestUser();
    createdUserIds.push(repA.id);
    tokenRepA = tokenFor(repA);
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

  it("مدیر سازمان فعال برندینگ را ویرایش می‌کند و GET /organizations/active آن را نشان می‌دهد", async () => {
    const res = await request(app)
      .patch(`/api/organizations/${orgAId}/branding`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({
        name: "پخش نمونه الف",
        logoUrl: "https://example.com/logo.png",
        address: "مشهد، بلوار نمونه",
        phone: "051-12345678",
        economicId: "12345678901",
        footerText: "پاصفحه نمونه",
        signatureText: "مدیر فروش",
        invoicePrefix: "ALF-",
        invoiceNote: "یادداشت سفارشی فاکتور",
      });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("پخش نمونه الف");
    expect(res.body.logoUrl).toBe("https://example.com/logo.png");
    expect(res.body.invoicePrefix).toBe("ALF-");
    expect(res.body.invoiceNote).toBe("یادداشت سفارشی فاکتور");

    const active = await request(app)
      .get("/api/organizations/active")
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(active.status).toBe(200);
    expect(active.body.id).toBe(orgAId);
    expect(active.body.name).toBe("پخش نمونه الف");
    expect(active.body.myRole).toBe("manager");
    expect(active.body.isManager).toBe(true);

    // برگرداندن نام/پیشوند تا تست‌های دیگر این فایل به پیشوند پیش‌فرض تکیه کنند
    await db
      .update(organizationsTable)
      .set({ name: (await getTestOrg()).name, invoicePrefix: null, invoiceNote: null })
      .where(eq(organizationsTable.id, orgAId));
  });

  it("نماینده (غیرمدیر) نمی‌تواند برندینگ را ویرایش کند اما می‌تواند بخواند", async () => {
    const res = await request(app)
      .patch(`/api/organizations/${orgAId}/branding`)
      .set("Authorization", `Bearer ${tokenRepA}`)
      .send({ footerText: "تلاش نماینده" });
    expect(res.status).toBe(403);

    const active = await request(app)
      .get("/api/organizations/active")
      .set("Authorization", `Bearer ${tokenRepA}`);
    expect(active.status).toBe(200);
    expect(active.body.isManager).toBe(false);
    expect(active.body.myRole).toBe("rep");
  });

  it("مدیر سازمان A نمی‌تواند برندینگ سازمان B را ویرایش کند", async () => {
    const orgB = await makeOrg(`TEST-ORG-B-${crypto.randomUUID()}`);
    const res = await request(app)
      .patch(`/api/organizations/${orgB.id}/branding`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ footerText: "تلاش cross-org" });
    expect(res.status).toBe(403);
  });

  it("پیشوند و لوگوی نامعتبر 400 می‌گیرند", async () => {
    const badPrefix = await request(app)
      .patch(`/api/organizations/${orgAId}/branding`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ invoicePrefix: "BAD PREFIX!" });
    expect(badPrefix.status).toBe(400);

    const longPrefix = await request(app)
      .patch(`/api/organizations/${orgAId}/branding`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ invoicePrefix: "TOOLONGPREFIX1" });
    expect(longPrefix.status).toBe(400);

    const badLogo = await request(app)
      .patch(`/api/organizations/${orgAId}/branding`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ logoUrl: "notaurl" });
    expect(badLogo.status).toBe(400);
  });

  it("یادداشت فاکتور: رشته خالی یعنی پنهان‌کردن، null یعنی متن پیش‌فرض", async () => {
    const hidden = await request(app)
      .patch(`/api/organizations/${orgAId}/branding`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ invoiceNote: "" });
    expect(hidden.status).toBe(200);
    expect(hidden.body.invoiceNote).toBe("");

    const reset = await request(app)
      .patch(`/api/organizations/${orgAId}/branding`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ invoiceNote: null });
    expect(reset.status).toBe(200);
    expect(reset.body.invoiceNote).toBeNull();
  });

  it("دو فاکتور پیاپی سازمان A شماره ترتیبی پشت سر هم می‌گیرند", async () => {
    await setOrgPrefix(orgAId, "TST-");
    const product = await createTestProduct(10, 1000);
    createdProductIds.push(product.id);

    const first = await createOrder(tokenManagerA, product.id, product.name);
    const second = await createOrder(tokenManagerA, product.id, product.name);
    const n1 = codeSuffix(first.code, "TST-");
    const n2 = codeSuffix(second.code, "TST-");
    expect(n2).toBe(n1 + 1);
    await setOrgPrefix(orgAId, null);
  });

  it("سریال فاکتور هر سازمان مستقل است: سازمان B از ۱ شروع می‌کند", async () => {
    const orgB = await makeOrg(`TEST-ORG-B2-${crypto.randomUUID()}`);
    await setOrgPrefix(orgB.id, "TB-");
    const userB = await makeOrgUser(orgB.id, `user_b2_${crypto.randomBytes(3).toString("hex")}`, "manager");
    const tokenB = tokenFor(userB, orgB.id);
    const [customerB] = await db
      .insert(customersTable)
      .values({
        code: `C-B2-${crypto.randomBytes(3).toString("hex")}`,
        name: "مشتری سازمان B",
        phone: "09150000100",
        organizationId: orgB.id,
      })
      .returning();
    createdCustomerIds.push(customerB!.id);
    const [productB] = await db
      .insert(productsTable)
      .values({
        code: `P-B2-${crypto.randomBytes(3).toString("hex")}`,
        name: "کالای سازمان B",
        category: "نمونه",
        price: 1000,
        stock: 10,
        organizationId: orgB.id,
      })
      .returning();
    createdProductIds.push(productB!.id);

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        customerId: customerB!.id,
        items: [{ productId: productB!.id, productName: productB!.name, qty: 1, price: 1000 }],
      });
    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.id);
    expect(res.body.code).toBe("TB-1");
  });

  it("ساخت هم‌زمان ۵ سفارش شماره تکراری نمی‌سازد و شماره‌ها پشت سر هم‌اند", async () => {
    await setOrgPrefix(orgAId, "CON-");
    const product = await createTestProduct(100, 1000);
    createdProductIds.push(product.id);

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post("/api/orders")
          .set("Authorization", `Bearer ${tokenManagerA}`)
          .send({
            customerId: customer.id,
            items: [{ productId: product.id, productName: product.name, qty: 1, price: 1000 }],
          }),
      ),
    );
    for (const r of results) {
      expect(r.status).toBe(201);
      createdOrderIds.push(r.body.id);
    }
    const suffixes = results
      .map((r) => codeSuffix(r.body.code, "CON-"))
      .sort((a, b) => a - b);
    expect(new Set(suffixes).size).toBe(5);
    for (let i = 1; i < suffixes.length; i++) {
      expect(suffixes[i]).toBe(suffixes[i - 1]! + 1);
    }
    await setOrgPrefix(orgAId, null);
  });

  it("GET /orders/:id/invoice برندینگ سازمان فعال را برمی‌گرداند؛ سازمان دیگر 404 می‌گیرد", async () => {
    await db
      .update(organizationsTable)
      .set({
        name: "پخش نمونه فاکتور",
        address: "نشانی سربرگ",
        phone: "051-99999999",
        economicId: "99999999999",
        footerText: "پاصفحه فاکتور",
        signatureText: "امضای مدیر",
        invoicePrefix: "INV-",
      })
      .where(eq(organizationsTable.id, orgAId));
    const product = await createTestProduct(10, 1000);
    createdProductIds.push(product.id);
    const order = await createOrder(tokenManagerA, product.id, product.name);
    expect(order.code.startsWith("INV-")).toBe(true);

    const res = await request(app)
      .get(`/api/orders/${order.id}/invoice`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(res.status).toBe(200);
    expect(res.body.order.id).toBe(order.id);
    expect(res.body.order.code).toBe(order.code);
    expect(res.body.organization.id).toBe(orgAId);
    expect(res.body.organization.name).toBe("پخش نمونه فاکتور");
    expect(res.body.organization.address).toBe("نشانی سربرگ");
    expect(res.body.organization.footerText).toBe("پاصفحه فاکتور");
    expect(res.body.organization.invoicePrefix).toBe("INV-");

    // نماینده همان سازمان (صاحب سفارش نیست، اما مدیرعامل ثبت کرده) — سفارش مدیر را نمی‌بیند
    const repInvoice = await request(app)
      .get(`/api/orders/${order.id}/invoice`)
      .set("Authorization", `Bearer ${tokenRepA}`);
    expect(repInvoice.status).toBe(403);

    // کاربر سازمان B به فاکتور سازمان A نمی‌رسد
    const orgB = await makeOrg(`TEST-ORG-B3-${crypto.randomUUID()}`);
    const userB = await makeOrgUser(orgB.id, `user_b3_${crypto.randomBytes(3).toString("hex")}`, "manager");
    const tokenB = tokenFor(userB, orgB.id);
    const cross = await request(app)
      .get(`/api/orders/${order.id}/invoice`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(cross.status).toBe(404);

    await db
      .update(organizationsTable)
      .set({ name: (await getTestOrg()).name, invoicePrefix: null })
      .where(eq(organizationsTable.id, orgAId));
  });

  it("کد یکسان در دو سازمان مجاز است، در یک سازمان نه", async () => {
    await setOrgPrefix(orgAId, "DUP-");
    const product = await createTestProduct(10, 1000);
    createdProductIds.push(product.id);
    const order = await createOrder(tokenManagerA, product.id, product.name);

    const orgB = await makeOrg(`TEST-ORG-B4-${crypto.randomUUID()}`);
    const [crossOrgOrder] = await db
      .insert(ordersTable)
      .values({
        code: order.code,
        organizationId: orgB.id,
        customerId: customer.id,
        customerName: customer.name,
        repName: "کاربر تستی",
      })
      .returning();
    expect(crossOrgOrder?.id).toBeDefined();
    createdOrderIds.push(crossOrgOrder!.id);
    // همان کد در سازمان دیگر مجاز است — پس رسیدن به اینجا یعنی درج موفق بوده است

    await expect(
      db.insert(ordersTable).values({
        code: order.code,
        organizationId: orgAId,
        customerId: customer.id,
        customerName: customer.name,
        repName: "کاربر تستی",
      }),
    ).rejects.toThrow();
    await setOrgPrefix(orgAId, null);
  });
});
