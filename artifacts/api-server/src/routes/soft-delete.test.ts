import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import app from "../app";
import { db, customersTable, productsTable, usersTable, ordersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { createTestUser, createTestCustomer, createTestProduct, tokenFor, cleanup } from "../test/fixtures";

describe("soft-delete", () => {
  const cleanupIds = { orderIds: [] as number[], productIds: [] as number[], customerIds: [] as number[], userIds: [] as number[] };

  afterEach(async () => {
    await cleanup(cleanupIds);
    cleanupIds.orderIds = [];
    cleanupIds.productIds = [];
    cleanupIds.customerIds = [];
    cleanupIds.userIds = [];
  });

  // No pool.end() here: lib/db exports one module-level pool that every test file
  // in the same worker shares. Ending it from one file closes connections that
  // another file may be mid-transaction on — the orders route locks rows with
  // `SELECT ... FOR UPDATE`, and a connection torn down mid-transaction leaves the
  // lock held, so the next test blocks until it times out.

  it("حذف مشتریِ سفارش‌دار دیگه کرش نمی‌کنه (مشکل اصلی قبل از این PR) و مشتری از لیست حذف میشه", async () => {
    const user = await createTestUser("مدیر عامل");
    const customer = await createTestCustomer();
    const product = await createTestProduct(10, 1000);
    cleanupIds.userIds.push(user.id);
    cleanupIds.customerIds.push(customer.id);
    cleanupIds.productIds.push(product.id);
    const token = tokenFor(user);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ customerId: customer.id, items: [{ productId: product.id, productName: product.name, qty: 1, price: 1000 }] });
    expect(orderRes.status).toBe(201);
    cleanupIds.orderIds.push(orderRes.body.id);

    // قبلاً اینجا با خطای FK constraint کرش می‌کرد
    const deleteRes = await request(app)
      .delete(`/api/customers/${customer.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(deleteRes.status).toBe(204);

    const listRes = await request(app).get("/api/customers").set("Authorization", `Bearer ${token}`);
    expect(listRes.body.find((c: { id: number }) => c.id === customer.id)).toBeUndefined();

    const [row] = await db.select().from(customersTable).where(eq(customersTable.id, customer.id));
    expect(row?.deletedAt).not.toBeNull(); // رکورد هنوز توی دیتابیس هست، فقط علامت خورده
  });

  it("قطع عضویت کاربر سفارش‌دار حساب شخصی را حفظ می‌کند", async () => {
    const user = await createTestUser("مدیر عامل");
    const customer = await createTestCustomer();
    const product = await createTestProduct(10, 1000);
    cleanupIds.userIds.push(user.id);
    cleanupIds.customerIds.push(customer.id);
    cleanupIds.productIds.push(product.id);
    const token = tokenFor(user);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ customerId: customer.id, items: [{ productId: product.id, productName: product.name, qty: 1, price: 1000 }] });
    cleanupIds.orderIds.push(orderRes.body.id);

    // یه ادمین برای حذف کاربر لازمه
    const admin = await createTestUser("مدیر عامل");
    cleanupIds.userIds.push(admin.id);
    const adminToken = tokenFor(admin);

    const deleteRes = await request(app)
      .delete(`/api/users/${user.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deleteRes.status).toBe(204);

    // حساب شخصی بدون سازمان هنوز در پروفایل خودش در دسترس است
    const meRes = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.organization).toBeNull();
  });

  it("محصول حذف‌شده دیگه توی سفارش جدید قابل استفاده نیست (400)", async () => {
    const user = await createTestUser("مدیر عامل");
    const customer = await createTestCustomer();
    const product = await createTestProduct(10, 1000);
    cleanupIds.userIds.push(user.id);
    cleanupIds.customerIds.push(customer.id);
    cleanupIds.productIds.push(product.id);
    const token = tokenFor(user);

    const delRes = await request(app).delete(`/api/products/${product.id}`).set("Authorization", `Bearer ${token}`);
    expect(delRes.status).toBe(204);

    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ customerId: customer.id, items: [{ productId: product.id, productName: product.name, qty: 1, price: 1000 }] });
    expect(orderRes.status).toBe(400);
  });

  it("حذف دوباره‌ی چیزی که قبلاً soft-delete شده، 404 برمی‌گردونه", async () => {
    const user = await createTestUser("مدیر عامل");
    const product = await createTestProduct(5, 1000);
    cleanupIds.userIds.push(user.id);
    cleanupIds.productIds.push(product.id);
    const token = tokenFor(user);

    const first = await request(app).delete(`/api/products/${product.id}`).set("Authorization", `Bearer ${token}`);
    expect(first.status).toBe(204);
    const second = await request(app).delete(`/api/products/${product.id}`).set("Authorization", `Bearer ${token}`);
    expect(second.status).toBe(404);
  });
});
