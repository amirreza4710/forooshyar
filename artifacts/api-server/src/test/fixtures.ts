/**
 * ⚠️ این فایل روی دیتابیس واقعی dev کار می‌کنه (نه یه دیتابیس جدا).
 * قانون طلایی: هر رکوردی که اینجا ساخته میشه باید با کد/نام‌کاربری مشخص و
 * غیرقابل‌اشتباه با داده‌ی واقعی باشه (پیشوند TEST-) و در پایان هر تست
 * دقیقاً با همون id حذف بشه. هرگز کل جدول یا رکوردهای بدون فیلتر پاک نشه.
 *
 * چندسازمانی (PR-1): همه رکوردهای تستی متعلق به یک سازمان تستی مشترک
 * (TEST-ORG-<RUN_TAG>) هستند و کاربر تستی عضویت تاییدشده آن سازمان را
 * دارد؛ توکن تستی هم orgId همان سازمان را حمل می‌کند تا requireOrg رد نکند.
 */
import { db, usersTable, refreshTokensTable, customersTable, productsTable, ordersTable, visitsTable, targetsTable, collectionsTable, deliveriesTable, organizationsTable, userOrganizationsTable, auditLogsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { signToken } from "../lib/auth";
import { defaultMembershipRole } from "../lib/organizations";
import crypto from "crypto";

const RUN_TAG = Date.now().toString(36) + crypto.randomBytes(2).toString("hex");

let cachedTestOrg: { id: number; name: string } | null = null;

/** سازمان تستی مشترک این اجرا — یک‌بار ساخته و کش می‌شود. */
export async function getTestOrg(): Promise<{ id: number; name: string }> {
  if (cachedTestOrg) return cachedTestOrg;
  const name = `TEST-ORG-${RUN_TAG}`;
  const [org] = await db
    .insert(organizationsTable)
    .values({ name })
    .onConflictDoNothing()
    .returning();
  if (org) {
    cachedTestOrg = { id: org.id, name: org.name };
    return cachedTestOrg;
  }
  const [existing] = await db
    .select({ id: organizationsTable.id, name: organizationsTable.name })
    .from(organizationsTable)
    .where(eq(organizationsTable.name, name));
  cachedTestOrg = { id: existing!.id, name: existing!.name };
  return cachedTestOrg;
}

export async function createTestUser(role = "نماینده فروش") {
  const org = await getTestOrg();
  const [user] = await db
    .insert(usersTable)
    .values({
      username: `test_${RUN_TAG}_${crypto.randomBytes(2).toString("hex")}`,
      password: "not-a-real-hash",
      name: "کاربر تستی",
      role,
      organizationId: org.id,
    })
    .returning();
  // عضویت تاییدشده در سازمان تستی — بدون آن login توکن بدون orgId می‌دهد
  await db
    .insert(userOrganizationsTable)
    .values({
      userId: user!.id,
      organizationId: org.id,
      role: defaultMembershipRole(role),
      approvedBy: user!.id,
      approvedAt: new Date(),
    })
    .onConflictDoNothing();
  return user!;
}

export async function createTestCustomer(name = "مشتری تستی") {
  const org = await getTestOrg();
  const [customer] = await db
    .insert(customersTable)
    .values({
      code: `TEST-CUST-${RUN_TAG}-${crypto.randomBytes(2).toString("hex")}`,
      name,
      phone: "0000000000",
      organizationId: org.id,
    })
    .returning();
  return customer!;
}

export async function createTestProduct(stock: number, price = 1000) {
  const org = await getTestOrg();
  const [product] = await db
    .insert(productsTable)
    .values({
      code: `TEST-PROD-${RUN_TAG}-${crypto.randomBytes(2).toString("hex")}`,
      name: "محصول تستی",
      category: "تستی",
      price,
      stock,
      organizationId: org.id,
    })
    .returning();
  return product!;
}

export function tokenFor(user: { id: number; username: string; name: string; role: string }, orgId?: number) {
  return signToken({
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    // اگر orgId داده نشد، از سازمان تستی مشترک استفاده می‌شود؛ در تست‌های
    // نشت (leak) صریحاً orgId سازمان دیگر پاس داده می‌شود.
    orgId: orgId ?? cachedTestOrg?.id,
  });
}

/** فقط رکوردهایی که با id دقیق مشخص شدن رو پاک می‌کنه — هیچ‌وقت با شرط باز/like نه. */
export async function cleanup(opts: {
  collectionIds?: number[];
  deliveryIds?: number[];
  targetIds?: number[];
  visitIds?: number[];
  orderIds?: number[];
  productIds?: number[];
  customerIds?: number[];
  userIds?: number[];
  organizationIds?: number[];
}) {
  // ابتدا پیوندهای متقابل ویزیت و سفارش را پاک می‌کنیم تا قفل کلید خارجی باز شود
  for (const id of opts.deliveryIds ?? []) {
    await db.delete(deliveriesTable).where(eq(deliveriesTable.id, id));
  }
  for (const id of opts.collectionIds ?? []) {
    await db.delete(collectionsTable).where(eq(collectionsTable.id, id));
  }
  for (const id of opts.targetIds ?? []) {
    await db.delete(targetsTable).where(eq(targetsTable.id, id));
  }
  for (const id of opts.visitIds ?? []) {
    await db.update(visitsTable).set({ orderId: null }).where(eq(visitsTable.id, id));
  }
  for (const id of opts.orderIds ?? []) {
    await db.delete(ordersTable).where(eq(ordersTable.id, id));
  }
  for (const id of opts.visitIds ?? []) {
    await db.delete(visitsTable).where(eq(visitsTable.id, id));
  }
  for (const id of opts.productIds ?? []) {
    await db.delete(productsTable).where(eq(productsTable.id, id));
  }
  for (const id of opts.customerIds ?? []) {
    await db.delete(customersTable).where(eq(customersTable.id, id));
  }
  for (const id of opts.userIds ?? []) {
    await db.delete(refreshTokensTable).where(eq(refreshTokensTable.userId, id));
    await db.delete(userOrganizationsTable).where(eq(userOrganizationsTable.userId, id));
    // عضویت‌هایی که این کاربر تایید کرده (approvedBy) هم باید اول پاک شوند،
    // وگرنه حذف کاربر به‌خاطر FK approved_by قفل می‌کند.
    await db.delete(userOrganizationsTable).where(eq(userOrganizationsTable.approvedBy, id));
    await db.delete(usersTable).where(eq(usersTable.id, id));
  }
  for (const id of opts.organizationIds ?? []) {
    // ردیف‌های audit آن سازمان اول پاک شوند، وگرنه حذف سازمان به‌خاطر
    // FK audit_logs.organization_id قفل می‌کند (خطای 23503 در CI).
    await db.delete(auditLogsTable).where(eq(auditLogsTable.organizationId, id));
    await db.delete(userOrganizationsTable).where(eq(userOrganizationsTable.organizationId, id));
    await db.delete(organizationsTable).where(eq(organizationsTable.id, id));
  }
}
