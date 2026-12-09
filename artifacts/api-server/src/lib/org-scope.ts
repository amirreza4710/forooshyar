import type { Request, Response, NextFunction } from "express";
import { eq, type SQL } from "drizzle-orm";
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
export function requireOrg(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const orgId = getOrgId(req);
  if (orgId === null) {
    res.status(403).json({
      error: "سازمان فعال مشخص نیست — لطفاً دوباره وارد شوید",
      code: "NO_ACTIVE_ORGANIZATION",
    });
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
