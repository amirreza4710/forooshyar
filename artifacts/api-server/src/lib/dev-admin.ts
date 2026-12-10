import type { Request, Response, NextFunction } from "express";
import { db } from "@workspace/db";
import { logAudit } from "./audit";
import { getRoleLevel } from "./ledger";
import type { JwtPayload } from "./auth";

/**
 * دسترسی پنل DEVELOPER (فاز ۱) — allowlist نام‌کاربری + سطح نقش.
 *
 * چرا این فایل (نه داخل route): منطق دسترسی (خواندن env + سطح نقش)
 * و ثبت ممیزی، منطق قابل‌تستِ مستقل از روت‌هاست؛ فایل روت فقط
 * هندلرها را نگه می‌دارد و همین middleware را مصرف می‌کند.
 *
 * مدل دسترسی (تصمیم مهندس جان): کاربر فقط وقتی دولوپر است که
 * ۱) username او در DEV_ADMIN_USERNAMES باشد (لیست جداشده با کاما؛
 * مقدار اولیهٔ مستندشده فقط «administrator» است — حساب اختصاصی
 * توسعه‌دهنده؛ مقدار در پنل Gerdoo تنظیم می‌شود، نه در کد) و ۲) سطح
 * نقش او ≤ ۲ باشد
 * (getRoleLevel از ledger؛ مدیر عامل ۱، مدیر فروش ۲).
 * پیش‌فرض env خالی = هیچ‌کس مجاز نیست. JWT نام‌کاربری دارد
 * (JwtPayload.username در lib/auth.ts)، پس مکانیزم دیگری لازم نیست.
 * عمداً requireOrg ندارد: این روت‌ها ذاتاً فراسازمانی‌اند.
 */

export function getDevAdminUsernames(): string[] {
  const raw = process.env["DEV_ADMIN_USERNAMES"] ?? "";
  return raw
    .split(",")
    .map((u) => u.trim())
    .filter((u) => u.length > 0);
}

export function isDevAdminUser(user: JwtPayload | undefined | null): boolean {
  if (!user || !user.username) return false;
  if (!getDevAdminUsernames().includes(user.username)) return false;
  return getRoleLevel(user.role) <= 2;
}

/** بعد از requireAuth اجرا می‌شود؛ بدون توکن معتبر، requireAuth قبلاً 401 داده است. */
export function requireDevAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const user = (req as Request & { user?: JwtPayload }).user;
  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  if (!isDevAdminUser(user)) {
    res.status(403).json({ error: "دسترسی غیرمجاز — این بخش فقط برای دولوپر است" });
    return;
  }
  next();
}

/**
 * ثبت ممیزی خواندن‌های پنل دولوپر با پیشوند DEV_ADMIN_*.
 * شکستِ ثبت ممیزی هرگز نباید خواندن را بشکند، پس خطا بلعیده می‌شود.
 */
export async function logDevAdminAction(
  req: Request,
  action: string,
  details?: Record<string, unknown>,
): Promise<void> {
  try {
    const user = (req as Request & { user?: JwtPayload }).user;
    await logAudit(db, {
      userId: user?.id ?? null,
      actorName: user?.name ?? user?.username ?? null,
      action,
      entity: "dev_admin",
      entityId: null,
      details: { username: user?.username ?? null, ...(details ?? {}) },
      ipAddress: req.ip ?? null,
    });
  } catch {
    // ممیزی نباید خواندن پنل را بشکند.
  }
}
