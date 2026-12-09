import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { normalizeRole } from "./ledger";

const secret = process.env["SESSION_SECRET"];

if (!secret || secret.length < 16) {
  throw new Error(
    "SESSION_SECRET environment variable is required (min 16 chars) but was not provided or is too short. " +
      "Set it in your environment/secrets before starting the server — never commit a hardcoded secret.",
  );
}

const JWT_SECRET: string = secret;

export interface JwtPayload {
  id: number;
  username: string;
  name: string;
  role: string;
  /**
   * سازمان فعال کاربر (multi-tenancy — PR-1). همه کوئری‌های مستأجر با
   * همین orgId فیلتر می‌شوند (requireOrg + orgEq). اختیاری است تا
   * توکن‌های صادرشده پیش از PR-1 (حداکثر ۱۵ دقیقه عمر) همچنان اعتبارسنجی
   * شوند؛ روت‌های مستأجر توکن بدون orgId را با 403 رد می‌کنند.
   */
  orgId?: number;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "15m" });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    const token = header.slice(7);
    const payload = verifyToken(token);
    (req as Request & { user: JwtPayload }).user = payload;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

/**
 * Restricts a route to specific roles. Must be used AFTER requireAuth
 * (relies on req.user being set). Role is read from the JWT issued at
 * login — if an admin's role is changed, they keep old-role access
 * until their token expires/re-logs in (max 7 days).
 */
export function requireRole(...allowedRoles: string[]) {
  const normalizedAllowed = new Set(allowedRoles.map((r) => normalizeRole(r)));
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as Request & { user?: JwtPayload }).user;
    if (!user || !user.role || !normalizedAllowed.has(normalizeRole(user.role))) {
      res
        .status(403)
        .json({
          error: "دسترسی غیرمجاز — این عملیات نیاز به نقش مدیریتی دارد",
        });
      return;
    }
    next();
  };
}
