import type { Request, Response, NextFunction } from "express";
import { and, eq, exists, isNotNull, isNull, type SQL } from "drizzle-orm";
import { db, usersTable, userOrganizationsTable } from "@workspace/db";
import type { JwtPayload } from "./auth";

/**
 * ایزولاسیون چندسازمانی (multi-tenancy) در سطح درخواست.
 *
 * قانون: هر روت مستأجر باید `requireOrg` را بعد از `requireAuth` داشته
 * باشد و هر کوئری روی جدول‌های مستأجر باید `orgEq(table, orgId)` را در
 * شرط where داشته باشد. بدون این دو، داده یک سازمان به سازمان دیگر نشت می‌کند.
 *
 * سازمان فعال از JWT خوانده می‌شود (فیلد `orgId` که در login / switch-org /
 * refresh صادر می‌شود) — هرگز از body یا query خوانده نمی‌شود تا کاربر
 * نتواند با دست‌کاری درخواست، سازمان دیگری را ببیند.
 */

export type OrgRequest = Request & { user: JwtPayload; orgId: number };

export function getOrgId(req: Request): number | null {
  const user = (req as Request & { user?: JwtPayload }).user;
  const orgId = user?.orgId;
  return typeof orgId === "number" && Number.isSafeInteger(orgId) && orgId > 0
    ? orgId
    : null;
}

/**
 * بعد از requireAuth اجرا می‌شود: سازمان فعال را از JWT برمی‌دارد و روی
 * req.orgId می‌گذارد. توکن‌های قدیمی (بدون orgId — صادرشده پیش از PR-1)
 * حداکثر ۱۵ دقیقه عمر دارند؛ دارنده آن‌ها باید دوباره وارد شود.
 */
/** Current approved membership and active account; the existing composite
 * user/org index supports this request-local read. No cross-request cache. */
export async function hasCurrentApprovedOrgMembership(userId: number, orgId: number): Promise<boolean> {
  const rows = await db.select({ id: userOrganizationsTable.id }).from(userOrganizationsTable)
    .where(and(eq(userOrganizationsTable.userId, userId), eq(userOrganizationsTable.organizationId, orgId),
      isNotNull(userOrganizationsTable.approvedAt),
      exists(db.select({ id: usersTable.id }).from(usersTable)
        .where(and(eq(usersTable.id, userId), isNull(usersTable.deletedAt))))));
  return rows.length === 1;
}

export async function requireOrg(req: Request, res: Response, next: NextFunction): Promise<void> {
  const orgId = getOrgId(req);
  const actor = (req as Request & { user?: JwtPayload }).user;
  if (orgId === null || !actor) {
    res.status(403).json({ error: "سازمان فعال مشخص نیست", code: "NO_ACTIVE_ORGANIZATION" });
    return;
  }
  try {
    if (!(await hasCurrentApprovedOrgMembership(actor.id, orgId))) {
      res.status(403).json({ error: "دسترسی سازمانی در دسترس نیست", code: "ORG_ACCESS_ENDED" });
      return;
    }
  } catch {
    res.status(503).json({ error: "بررسی دسترسی سازمانی ناموفق بود", code: "ORG_ACCESS_UNAVAILABLE" });
    return;
  }
  (req as Request & { orgId: number }).orgId = orgId;
  next();
}

/**
 * شرط فیلتر سازمان برای یک جدول مستأجر. جدول باید ستون organizationId
 * داشته باشد. استفاده در where:
 *
 *   .where(and(eq(ordersTable.id, id), orgEq(ordersTable, orgId), ...))
 *
 * برای به‌روزرسانی/حذف هم همین شرط لازم است تا update/delete روی ردیف
 * سازمان دیگر صفر ردیف برگرداند (404) به‌جای تغییر آن.
 */
export function orgEq(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: { organizationId: any },
  orgId: number,
): SQL {
  return eq(table.organizationId, orgId);
}
