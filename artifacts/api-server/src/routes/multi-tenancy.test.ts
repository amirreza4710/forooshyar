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
  visitsTable,
} from "@workspace/db";
import {
  createTestUser,
  tokenFor,
  cleanup,
} from "../test/fixtures";

/**
 * تست‌های نشت داده بین سازمان‌ها (PR-1 multi-tenancy).
 * سازمان A = سازمان تستی مشترک فیکسچرها؛ سازمان B/C/D مستقیم در دیتابیس
 * ساخته می‌شوند تا کاربر A هیچ عضویت تاییدشده‌ای در آن‌ها نداشته باشد.
 */
describe("Multi-tenancy leak tests (PR-1)", () => {
  let adminA: Awaited<ReturnType<typeof createTestUser>>;
  let tokenA: string;

  const createdOrgIds: number[] = [];
  const createdUserIds: number[] = [];
  const createdCustomerIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdOrderIds: number[] = [];
  const createdVisitIds: number[] = [];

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
        password: "test-hash-not-for-login",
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

  async function makeOrgMembership(userId: number, orgId: number, role: "manager" | "rep", approvedBy: number) {
    await db
      .insert(userOrganizationsTable)
      .values({ userId, organizationId: orgId, role, approvedBy, approvedAt: new Date() })
      .onConflictDoNothing();
  }

  beforeEach(async () => {
    adminA = await createTestUser("مدیر عامل");
    createdUserIds.push(adminA.id);
    tokenA = tokenFor(adminA);
    // قفل تایید دولوپر: مدیر عامل تستی در allowlist است تا تست موجود افزودن عضو (ORG_PLAN_LIMIT) همچنان به هندلر برسد.
    process.env["DEV_ADMIN_USERNAMES"] = adminA.username;
  });

  afterEach(async () => {
    delete process.env["DEV_ADMIN_USERNAMES"];
    await cleanup({
      visitIds: createdVisitIds.splice(0),
      orderIds: createdOrderIds.splice(0),
      productIds: createdProductIds.splice(0),
      customerIds: createdCustomerIds.splice(0),
      userIds: createdUserIds.splice(0),
      organizationIds: createdOrgIds.splice(0),
    });
  });

  it("کاربر سازمان A با ID مستقیم به داده سازمان B نمی‌رسد (orders/customers/products/visits → 404)", async () => {
    const orgB = await makeOrg(`TEST-ORG-B-${crypto.randomUUID()}`);
    const userB = await makeOrgUser(orgB.id, `user_b_${crypto.randomBytes(3).toString("hex")}`, "manager");
    const tokenB = tokenFor(userB, orgB.id);

    const [customerB] = await db
      .insert(customersTable)
      .values({ code: `C-B-${crypto.randomBytes(3).toString("hex")}`, name: "مشتری سازمان B", phone: "09150000100", organizationId: orgB.id })
      .returning();
    createdCustomerIds.push(customerB!.id);

    const [productB] = await db
      .insert(productsTable)
      .values({ code: `P-B-${crypto.randomBytes(3).toString("hex")}`, name: "کالای سازمان B", category: "نمونه", price: 10000, stock: 5, organizationId: orgB.id })
      .returning();
    createdProductIds.push(productB!.id);

    const [orderB] = await db
      .insert(ordersTable)
      .values({
        code: `O-B-${crypto.randomBytes(3).toString("hex")}`,
        organizationId: orgB.id,
        customerId: customerB!.id,
        customerName: customerB!.name,
        userId: userB.id,
        repName: userB.name,
        subtotal: 10000,
        discount: 0,
        total: 10000,
        paymentMethod: "CASH",
        status: "تایید شده",
        items: [],
      })
      .returning();
    createdOrderIds.push(orderB!.id);

    const [visitB] = await db
      .insert(visitsTable)
      .values({
        code: `V-B-${crypto.randomBytes(3).toString("hex")}`,
        organizationId: orgB.id,
        customerId: customerB!.id,
        customerName: customerB!.name,
        userId: userB.id,
        repName: userB.name,
        status: "COMPLETED",
      })
      .returning();
    createdVisitIds.push(visitB!.id);

    // اول مطمئن می‌شویم داده با توکن سازمان B خواندنی/قابل‌لمس است (داده واقعاً هست).
    // توجه: برای مشتری و کالا روت GET تکی وجود ندارد؛ پروب مستقیم با PATCH است.
    const okOrder = await request(app).get(`/api/orders/${orderB!.id}`).set("Authorization", `Bearer ${tokenB}`);
    expect(okOrder.status).toBe(200);
    const okVisit = await request(app).get(`/api/visits/${visitB!.id}`).set("Authorization", `Bearer ${tokenB}`);
    expect(okVisit.status).toBe(200);
    const okCustomer = await request(app)
      .patch(`/api/customers/${customerB!.id}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ name: "مشتری سازمان B" });
    expect(okCustomer.status).toBe(200);
    const okProduct = await request(app)
      .patch(`/api/products/${productB!.id}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ name: "کالای سازمان B" });
    expect(okProduct.status).toBe(200);

    // بعد همان IDها با توکن سازمان A باید 404 شوند (نه 200 و نه نشت داده)
    const leakedOrder = await request(app).get(`/api/orders/${orderB!.id}`).set("Authorization", `Bearer ${tokenA}`);
    expect(leakedOrder.status).toBe(404);
    const leakedVisit = await request(app).get(`/api/visits/${visitB!.id}`).set("Authorization", `Bearer ${tokenA}`);
    expect(leakedVisit.status).toBe(404);
    const leakedCustomer = await request(app)
      .patch(`/api/customers/${customerB!.id}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "مشتری سازمان B" });
    expect(leakedCustomer.status).toBe(404);
    const leakedProduct = await request(app)
      .patch(`/api/products/${productB!.id}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "کالای سازمان B" });
    expect(leakedProduct.status).toBe(404);
  });

  it("لیست‌ها فقط داده سازمان فعال را برمی‌گردانند و رکورد سازمان B در آن‌ها نیست", async () => {
    const orgB = await makeOrg(`TEST-ORG-B-${crypto.randomUUID()}`);
    const userB = await makeOrgUser(orgB.id, `user_b_${crypto.randomBytes(3).toString("hex")}`);

    const [customerB] = await db
      .insert(customersTable)
      .values({ code: `C-B-${crypto.randomBytes(3).toString("hex")}`, name: "مشتری سازمان B", phone: "09150000100", organizationId: orgB.id })
      .returning();
    createdCustomerIds.push(customerB!.id);

    const [orderB] = await db
      .insert(ordersTable)
      .values({
        code: `O-B-${crypto.randomBytes(3).toString("hex")}`,
        organizationId: orgB.id,
        customerId: customerB!.id,
        customerName: customerB!.name,
        userId: userB.id,
        repName: userB.name,
        subtotal: 5000,
        discount: 0,
        total: 5000,
        paymentMethod: "CASH",
        status: "تایید شده",
        items: [],
      })
      .returning();
    createdOrderIds.push(orderB!.id);

    for (const path of ["/api/orders", "/api/customers", "/api/products", "/api/visits"]) {
      const res = await request(app).get(path).set("Authorization", `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      const ids = (Array.isArray(res.body) ? res.body : res.body.items ?? []).map((r: { id: number }) => r.id);
      expect(ids).not.toContain(customerB!.id);
      expect(ids).not.toContain(orderB!.id);
    }
  });

  it("سوئیچ سازمان فقط برای عضویت تاییدشده مجاز است (403 برای سازمان غیرعضو)", async () => {
    const orgB = await makeOrg(`TEST-ORG-B-${crypto.randomUUID()}`);
    const res = await request(app)
      .post("/api/auth/switch-org")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ organizationId: orgB.id });
    expect(res.status).toBe(403);
    expect(res.body.error).toContain("عضویت تاییدشده");
  });

  it("سوئیچ به سازمان دومِ تاییدشده توکن جدید می‌دهد و خواندن داده را به آن سازمان می‌برد", async () => {
    const orgC = await makeOrg(`TEST-ORG-C-${crypto.randomUUID()}`);
    await makeOrgMembership(adminA.id, orgC.id, "manager", adminA.id);

    const switchRes = await request(app)
      .post("/api/auth/switch-org")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ organizationId: orgC.id });
    expect(switchRes.status).toBe(200);
    expect(switchRes.body.token).toBeDefined();
    expect(switchRes.body.organization?.id).toBe(orgC.id);

    const tokenC = switchRes.body.token as string;
    const meRes = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${tokenC}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.organization?.id).toBe(orgC.id);

    // مشتری ساخته‌شده با توکن C فقط در C دیده می‌شود، نه با توکن A
    const createRes = await request(app)
      .post("/api/customers")
      .set("Authorization", `Bearer ${tokenC}`)
      .send({ name: "مشتری سازمان C", phone: "09150000099" });
    expect(createRes.status).toBe(201);
    createdCustomerIds.push(createRes.body.id);

    const listA = await request(app).get("/api/customers").set("Authorization", `Bearer ${tokenA}`);
    expect(listA.body.map((r: { id: number }) => r.id)).not.toContain(createRes.body.id);
    const listC = await request(app).get("/api/customers").set("Authorization", `Bearer ${tokenC}`);
    expect(listC.body.map((r: { id: number }) => r.id)).toContain(createRes.body.id);
  });

  it("سقف پلن پایه (۲ سازمان) اعمال می‌شود: ساخت سازمان سوم 403 با ORG_PLAN_LIMIT می‌دهد", async () => {
    const orgC = await makeOrg(`TEST-ORG-C-${crypto.randomUUID()}`);
    await makeOrgMembership(adminA.id, orgC.id, "manager", adminA.id);

    const res = await request(app)
      .post("/api/organizations")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: `سازمان سوم تستی ${crypto.randomBytes(3).toString("hex")}` });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ORG_PLAN_LIMIT");
    expect(res.body.error).toContain("پلن");
  });

  it("سقف پلن پایه در افزودن عضو هم اعمال می‌شود: کاربر ۲سازمانه به سازمان سوم اضافه نمی‌شود", async () => {
    const orgC = await makeOrg(`TEST-ORG-C-${crypto.randomUUID()}`);
    await makeOrgMembership(adminA.id, orgC.id, "manager", adminA.id);
    const orgD = await makeOrg(`TEST-ORG-D-${crypto.randomUUID()}`);

    // کاربر U: عضو سازمان A (پیش‌فرض فیکسچر) + سازمان D → سقف ۲ پر شده
    const userU = await createTestUser("نماینده فروش");
    createdUserIds.push(userU.id);
    await makeOrgMembership(userU.id, orgD.id, "rep", userU.id);

    // مدیر سازمان C (توکن فعال C) می‌خواهد U را به C اضافه کند
    const tokenC = tokenFor(adminA, orgC.id);
    const res = await request(app)
      .post(`/api/organizations/${orgC.id}/members`)
      .set("Authorization", `Bearer ${tokenC}`)
      .send({ userId: userU.id, role: "rep" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ORG_PLAN_LIMIT");
  });

  it("قفل تایید دولوپر در افزودن عضو: مدیر غیرتوسعه‌دهنده 403 می‌گیرد", async () => {
    const orgX = await makeOrg(`TEST-ORG-X-${crypto.randomUUID()}`);
    const mgrX = await makeOrgUser(orgX.id, `mgr_x_${crypto.randomBytes(3).toString("hex")}`, "manager");
    const tokenX = tokenFor(mgrX, orgX.id);

    const res = await request(app)
      .post(`/api/organizations/${orgX.id}/members`)
      .set("Authorization", `Bearer ${tokenX}`)
      .send({ userId: adminA.id, role: "rep" });
    expect(res.status).toBe(403);
  });

  it("قفل تایید دولوپر در افزودن عضو: مدیر در allowlist عضو را اضافه می‌کند (201)", async () => {
    const orgY = await makeOrg(`TEST-ORG-Y-${crypto.randomUUID()}`);
    const devY = await makeOrgUser(orgY.id, `dev_y_${crypto.randomBytes(3).toString("hex")}`, "manager");
    process.env["DEV_ADMIN_USERNAMES"] = devY.username;
    const tokenY = tokenFor(devY, orgY.id);
    const target = await createTestUser("نماینده فروش");
    createdUserIds.push(target.id);

    const res = await request(app)
      .post(`/api/organizations/${orgY.id}/members`)
      .set("Authorization", `Bearer ${tokenY}`)
      .send({ userId: target.id, role: "rep" });
    expect(res.status).toBe(201);
    expect(res.body.role).toBe("rep");
    expect(res.body.userId).toBe(target.id);
  });
});
