import { db, organizationsTable, userOrganizationsTable, usersTable } from "@workspace/db";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { getRoleLevel } from "./ledger";
import { assertValidInvoicePrefix } from "./invoice-numbering";
import { assertValidVatRate } from "./vat";

/**
 * منطق عضویت سازمانی (multi-tenancy).
 *
 * - کاربر فقط از طریق عضویتِ تاییدشده (approvedAt != null) به داده‌های یک
 *   سازمان دسترسی دارد.
 * - افزودن عضو توسط مدیر سازمان، خودش تایید است (approvedBy/approvedAt همان
 *   لحظه ثبت می‌شود)؛ جریان دعوت/تایید جداگانه در این PR نیست.
 * - سقف پلن پایه: حداکثر ۲ سازمان تاییدشده برای هر کاربر (تصمیم کاربر
 *   ۲۰۲۶-۱۲-۱۰). سازمان سوم فقط با پلن بالاتر ممکن است — موتور صورت‌حساب
 *   در scope نیست، فقط شمارش و پیام خطا.
 */

export const MAX_ORGS_PER_USER = 2;

/** Minimal executor: هم db مستقیم و هم تراکنش (tx) این متدها را دارند. */
export type OrgExecutor = Pick<typeof db, "select" | "insert">;

export const DEFAULT_ORG_NAME = "پخش مواد غذایی خراسان";
export const SECOND_DEMO_ORG_NAME = "پخش مواد غذایی نمونه دوم";

/** فقط ستون‌های موردنیاز برای کوئری‌های عضویت — بدون join تا با mockهای تست سازگار بماند. */
export async function listApprovedMemberships(
  executor: OrgExecutor,
  userId: number,
): Promise<Array<typeof userOrganizationsTable.$inferSelect>> {
  const rows =
    (await executor
      .select()
      .from(userOrganizationsTable)
      .where(
        and(
          eq(userOrganizationsTable.userId, userId),
          isNotNull(userOrganizationsTable.approvedAt),
        ),
      )) ?? [];
  // قدیمی‌ترین تایید اول = سازمان فعال پیش‌فرض در login
  return [...rows].sort(
    (a, b) =>
      new Date(a.approvedAt ?? a.createdAt).getTime() -
      new Date(b.approvedAt ?? b.createdAt).getTime(),
  );
}

/** سازمان فعال پیش‌فرض کاربر: اولین عضویت تاییدشده (قدیمی‌ترین). */
export async function getFirstApprovedOrgId(
  executor: OrgExecutor,
  userId: number,
): Promise<number | null> {
  const memberships = await listApprovedMemberships(executor, userId);
  return memberships[0]?.organizationId ?? null;
}

export interface UserOrgSummary {
  id: number;
  name: string;
  role: string;
  isActive: boolean;
  logoUrl: string | null;
  invoicePrefix: string | null;
  isApproved: boolean;
}

/** همهٔ عضویت‌های کاربر (تاییدشده + در انتظار) برای پاپ‌آپ انتخاب سازمان در ورود. */
export async function listMemberships(
  executor: OrgExecutor,
  userId: number,
): Promise<Array<typeof userOrganizationsTable.$inferSelect>> {
  const rows =
    (await executor
      .select()
      .from(userOrganizationsTable)
      .where(eq(userOrganizationsTable.userId, userId))) ?? [];
  // قدیمی‌ترین عضویت اول = سازمان فعال پیش‌فرض در login
  return [...rows].sort(
    (a, b) =>
      new Date(a.approvedAt ?? a.createdAt).getTime() -
      new Date(b.approvedAt ?? b.createdAt).getTime(),
  );
}

/** سازمان‌های کاربر + نام سازمان، برای پاپ‌آپ ورود و سوئیچر فرانت‌اند.
 * عضویت‌های در انتظار هم برمی‌گردند (isApproved: false) تا پاپ‌آپ آن‌ها را
 * خاکستری و غیرقابل‌کلیک نشان دهد؛ سوئیچر فقط تاییدشده‌ها را نشان می‌دهد. */
export async function listUserOrganizations(
  executor: OrgExecutor,
  userId: number,
  activeOrgId?: number | null,
): Promise<UserOrgSummary[]> {
  const memberships = await listMemberships(executor, userId);
  if (memberships.length === 0) return [];
  const orgs =
    (await executor
      .select()
      .from(organizationsTable)
      .where(
        inArray(
          organizationsTable.id,
          memberships.map((m) => m.organizationId),
        ),
      )) ?? [];
  const byId = new Map<number, typeof organizationsTable.$inferSelect>();
  for (const o of orgs) byId.set(o.id, o);
  return memberships
    .map((m) => {
      const org = byId.get(m.organizationId);
      if (!org) return null;
      return {
        id: org.id,
        name: org.name,
        role: m.role,
        isActive: activeOrgId !== undefined && activeOrgId !== null && org.id === activeOrgId,
        logoUrl: org.logoUrl ?? null,
        invoicePrefix: org.invoicePrefix ?? null,
        isApproved: m.approvedAt !== null,
      };
    })
    .filter((o): o is UserOrgSummary => o !== null);
}

/** عضویت تاییدشده کاربر در یک سازمان مشخص (یا null). */
export async function getApprovedMembership(
  executor: OrgExecutor,
  userId: number,
  organizationId: number,
): Promise<typeof userOrganizationsTable.$inferSelect | null> {
  const rows =
    (await executor
      .select()
      .from(userOrganizationsTable)
      .where(
        and(
          eq(userOrganizationsTable.userId, userId),
          eq(userOrganizationsTable.organizationId, organizationId),
          isNotNull(userOrganizationsTable.approvedAt),
        ),
      )) ?? [];
  return rows[0] ?? null;
}

/** آیا کاربر عضو تاییدشده این سازمان است؟ */
export async function userInOrg(
  executor: OrgExecutor,
  userId: number,
  organizationId: number,
): Promise<boolean> {
  return (await getApprovedMembership(executor, userId, organizationId)) !== null;
}

export async function countApprovedMemberships(
  executor: OrgExecutor,
  userId: number,
): Promise<number> {
  return (await listApprovedMemberships(executor, userId)).length;
}

export function planLimitError(): Error {
  return Object.assign(
    new Error(
      "به سقف پلن پایه رسیده‌اید (حداکثر ۲ سازمان برای هر کاربر). برای عضویت در سازمان سوم به پلن بالاتر نیاز است",
    ),
    { status: 403, code: "ORG_PLAN_LIMIT" },
  );
}

/**
 * عضویت تاییدشده می‌سازد (افزودن توسط مدیر سازمان = تایید هم‌زمان).
 * خطا می‌دهد اگر: کاربر/سازمان وجود نداشته باشد، عضویت تکراری باشد، یا
 * کاربر به سقف ۲ سازمان رسیده باشد.
 */
export async function addApprovedMembership(
  executor: OrgExecutor,
  opts: {
    userId: number;
    organizationId: number;
    role: "manager" | "rep";
    approvedBy: number;
  },
): Promise<typeof userOrganizationsTable.$inferSelect> {
  const userQuery = executor
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(and(eq(usersTable.id, opts.userId), isNull(usersTable.deletedAt)));
  const [user] = (await (typeof userQuery.for === "function"
    ? userQuery.for("update")
    : userQuery)) ?? [];
  if (!user) {
    throw Object.assign(new Error("کاربر مورد نظر یافت نشد"), { status: 404 });
  }
  const [org] = (await executor
    .select({ id: organizationsTable.id })
    .from(organizationsTable)
    .where(eq(organizationsTable.id, opts.organizationId))) ?? [];
  if (!org) {
    throw Object.assign(new Error("سازمان مورد نظر یافت نشد"), { status: 404 });
  }
  const existing =
    (await executor
      .select({ id: userOrganizationsTable.id })
      .from(userOrganizationsTable)
      .where(
        and(
          eq(userOrganizationsTable.userId, opts.userId),
          eq(userOrganizationsTable.organizationId, opts.organizationId),
        ),
      )) ?? [];
  if (existing.length > 0) {
    throw Object.assign(new Error("این کاربر قبلاً عضو این سازمان است"), {
      status: 409,
    });
  }
  // قفل ردیف کاربر باید داخل تراکنش caller باشد تا دو درخواست هم‌زمان
  // نتوانند هر دو از سقف عضویت عبور کنند.
  const count = await countApprovedMemberships(executor, opts.userId);
  if (count >= MAX_ORGS_PER_USER) {
    throw planLimitError();
  }
  const [created] = await executor
    .insert(userOrganizationsTable)
    .values({
      userId: opts.userId,
      organizationId: opts.organizationId,
      role: opts.role,
      approvedBy: opts.approvedBy,
      approvedAt: new Date(),
    })
    .returning();
  return created!;
}

/**
 * سازمان تازه می‌سازد و سازنده را به‌عنوان manager (تاییدشده) عضو می‌کند.
 * سازنده هم مشمول سقف ۲ سازمان است.
 */
export async function createOrganizationWithOwner(
  executor: OrgExecutor,
  opts: {
    name: string;
    ownerUserId: number;
    logoUrl?: string | null;
    address?: string | null;
    phone?: string | null;
    economicId?: string | null;
    footerText?: string | null;
    signatureText?: string | null;
    invoicePrefix?: string | null;
    invoiceNote?: string | null;
    /** نرخ مالیات بر ارزش افزوده سازمان (Fix B) — درصد ۰ تا ۱۰۰؛ نامعتبر = خطای ۴۰۰. */
    vatRate?: number | null;
  },
): Promise<typeof organizationsTable.$inferSelect> {
  const name = opts.name.trim();
  if (!name) {
    throw Object.assign(new Error("نام سازمان نمی‌تواند خالی باشد"), { status: 400 });
  }
  if (opts.invoicePrefix) assertValidInvoicePrefix(opts.invoicePrefix.trim());
  const vatRate = assertValidVatRate(opts.vatRate ?? null);
  const ownerQuery = executor
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(and(eq(usersTable.id, opts.ownerUserId), isNull(usersTable.deletedAt)));
  const [owner] = (await (typeof ownerQuery.for === "function"
    ? ownerQuery.for("update")
    : ownerQuery)) ?? [];
  if (!owner) {
    throw Object.assign(new Error("کاربر مالک مورد نظر یافت نشد"), { status: 404 });
  }
  const count = await countApprovedMemberships(executor, opts.ownerUserId);
  if (count >= MAX_ORGS_PER_USER) {
    throw planLimitError();
  }
  const [created] = await executor
    .insert(organizationsTable)
    .values({
      name,
      logoUrl: opts.logoUrl ?? null,
      address: opts.address ?? null,
      phone: opts.phone ?? null,
      economicId: opts.economicId ?? null,
      footerText: opts.footerText ?? null,
      signatureText: opts.signatureText ?? null,
      invoicePrefix: opts.invoicePrefix ?? null,
      invoiceNote: opts.invoiceNote ?? null,
      vatRate,
    })
    .returning();
  await executor.insert(userOrganizationsTable).values({
    userId: opts.ownerUserId,
    organizationId: created!.id,
    role: "manager",
    approvedBy: opts.ownerUserId,
    approvedAt: new Date(),
  });
  return created!;
}

/** نقش عضویت پیش‌فرض از روی نقش سازمانی کاربر: مدیران → manager، بقیه → rep. */
export function defaultMembershipRole(userRole?: string | null): "manager" | "rep" {
  return getRoleLevel(userRole) <= 3 ? "manager" : "rep";
}
