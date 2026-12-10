import { Router, type Request } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { requireDevAdmin, logDevAdminAction } from "../lib/dev-admin";

const router = Router();

/**
 * پنل DEVELOPER — بک‌اند فاز ۱ (فقط خواندنی).
 * همه روت‌ها: requireAuth و بعد requireDevAdmin (allowlist نام‌کاربری
 * DEV_ADMIN_USERNAMES + سطح نقش ≤ ۲). عمداً requireOrg ندارند — این
 * روت‌ها ذاتاً فراسازمانی‌اند و هرگز orgId از body/query نمی‌خوانند.
 * هر خواندن با پیشوند DEV_ADMIN_* در audit_logs ثبت می‌شود.
 * قرارداد OpenAPI/codegen در این PR اضافه نشده (سقف ~۳۰۰ خط)؛
 * PR فرانت‌اند قرارداد را اضافه می‌کند و کلاینت را تولید می‌کند.
 */

function parsePagination(req: Request): { limit: number; offset: number } {
  const limitRaw = Number(req.query["limit"]);
  const offsetRaw = Number(req.query["offset"]);
  const limit = Math.min(
    Number.isSafeInteger(limitRaw) && limitRaw > 0 ? limitRaw : 50,
    200,
  );
  const offset =
    Number.isSafeInteger(offsetRaw) && offsetRaw >= 0 ? offsetRaw : 0;
  return { limit, offset };
}

function num(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function getVersion(): { gitSha: string; buildTime: string } {
  return {
    gitSha: process.env["GIT_SHA"]?.trim() || "نامشخص",
    buildTime: process.env["BUILD_TIME"]?.trim() || "نامشخص",
  };
}

router.get(
  "/dev-admin/version",
  requireAuth,
  requireDevAdmin,
  async (req, res): Promise<void> => {
    await logDevAdminAction(req, "DEV_ADMIN_VERSION_VIEW");
    res.json(getVersion());
  },
);

router.get(
  "/dev-admin/overview",
  requireAuth,
  requireDevAdmin,
  async (req, res): Promise<void> => {
    // سلامت دیتابیس: همان منطق /ready (SELECT 1) — بدون واردکردن روت health.
    let dbOk = false;
    try {
      await db.execute(sql`SELECT 1`);
      dbOk = true;
    } catch {
      dbOk = false;
    }

    // یک کوئری با زیرکوئری‌های اسکالر؛ همه شمارنده‌ها از جدول‌های موجود.
    // حذف‌شده‌ها (deleted_at) شمرده نمی‌شوند؛ سفارش لغوشده در GMV نیست.
    // «نرخ خطا» حذف شده است: شمارش کل درخواست‌ها جایی ذخیره نمی‌شود،
    // پس مخرج نرخ وجود ندارد — فقط تعداد رویدادهای خطا گزارش می‌شود.
    // «نشست فعال ۲۴ ساعت اخیر» = توکن‌های refresh ساخته‌شده در ۲۴ ساعت
    // اخیر که لغو نشده‌اند و منقضی نشده‌اند (جدول refresh_tokens).
    // مرز «امروز» ساعت DB است (date_trunc('day', now()))، نه Asia/Tehran.
    const result = await db.execute(sql`
      SELECT
        (SELECT count(*)::int FROM organizations) AS "orgCount",
        (SELECT count(*)::int FROM users WHERE deleted_at IS NULL) AS "userCount",
        (SELECT count(*)::int FROM refresh_tokens
          WHERE created_at >= now() - interval '24 hours'
            AND revoked_at IS NULL AND expires_at > now()) AS "activeSessions24h",
        (SELECT count(*)::int FROM orders
          WHERE created_at >= date_trunc('day', now())
            AND deleted_at IS NULL AND status <> 'لغو شده') AS "ordersToday",
        (SELECT coalesce(sum(total), 0) FROM orders
          WHERE created_at >= date_trunc('day', now())
            AND deleted_at IS NULL AND status <> 'لغو شده') AS "gmvToday",
        (SELECT count(*)::int FROM collections
          WHERE created_at >= date_trunc('day', now())
            AND deleted_at IS NULL) AS "collectionsToday",
        (SELECT coalesce(sum(amount), 0) FROM collections
          WHERE created_at >= date_trunc('day', now())
            AND deleted_at IS NULL) AS "collectionsAmountToday",
        (SELECT count(*)::int FROM audit_logs
          WHERE action = 'LOGIN_FAILURE'
            AND created_at >= now() - interval '24 hours') AS "failedLogins24h",
        (SELECT count(*)::int FROM error_events
          WHERE created_at >= now() - interval '24 hours') AS "errorEvents24h"
    `);
    const row = (result.rows as Array<Record<string, unknown>>)[0] ?? {};

    await logDevAdminAction(req, "DEV_ADMIN_OVERVIEW_VIEW");
    res.json({
      dbOk,
      uptimeSeconds: Math.floor(process.uptime()),
      version: getVersion(),
      counts: {
        organizations: num(row["orgCount"]),
        users: num(row["userCount"]),
        activeSessions24h: num(row["activeSessions24h"]),
        ordersToday: num(row["ordersToday"]),
        gmvToday: num(row["gmvToday"]),
        collectionsToday: num(row["collectionsToday"]),
        collectionsAmountToday: num(row["collectionsAmountToday"]),
        failedLogins24h: num(row["failedLogins24h"]),
        errorEvents24h: num(row["errorEvents24h"]),
      },
    });
  },
);

router.get(
  "/dev-admin/organizations",
  requireAuth,
  requireDevAdmin,
  async (req, res): Promise<void> => {
    const result = await db.execute(sql`
      SELECT o.id AS "id", o.name AS "name", o.is_demo AS "isDemo",
        o.created_at AS "createdAt",
        count(DISTINCT u.id)::int AS "userCount",
        count(DISTINCT c.id)::int AS "customerCount",
        count(DISTINCT ord.id)::int AS "orderCount"
      FROM organizations o
      LEFT JOIN users u
        ON u.organization_id = o.id AND u.deleted_at IS NULL
      LEFT JOIN customers c
        ON c.organization_id = o.id AND c.deleted_at IS NULL
      LEFT JOIN orders ord
        ON ord.organization_id = o.id AND ord.deleted_at IS NULL
      GROUP BY o.id
      ORDER BY o.id
    `);
    const rows = result.rows as Array<Record<string, unknown>>;
    await logDevAdminAction(req, "DEV_ADMIN_ORGANIZATIONS_VIEW");
    res.json(
      rows.map((r) => ({
        id: num(r["id"]),
        name: r["name"],
        isDemo: (r["isDemo"] as boolean | null) ?? null,
        createdAt:
          r["createdAt"] instanceof Date
            ? r["createdAt"].toISOString()
            : r["createdAt"],
        userCount: num(r["userCount"]),
        customerCount: num(r["customerCount"]),
        orderCount: num(r["orderCount"]),
      })),
    );
  },
);

router.get(
  "/dev-admin/users",
  requireAuth,
  requireDevAdmin,
  async (req, res): Promise<void> => {
    const result = await db.execute(sql`
      SELECT u.id AS "id", u.username AS "username", u.name AS "name",
        u.role AS "role", u.organization_id AS "organizationId",
        o.name AS "organizationName", u.created_at AS "createdAt"
      FROM users u
      LEFT JOIN organizations o ON o.id = u.organization_id
      WHERE u.deleted_at IS NULL
      ORDER BY u.id
    `);
    const rows = result.rows as Array<Record<string, unknown>>;
    await logDevAdminAction(req, "DEV_ADMIN_USERS_VIEW");
    // هش پسورد هرگز برگردانده نمی‌شود — ستون password اصلاً انتخاب نشده است.
    res.json(
      rows.map((r) => ({
        id: num(r["id"]),
        username: r["username"],
        name: r["name"],
        role: r["role"],
        organizationId:
          r["organizationId"] == null ? null : num(r["organizationId"]),
        organizationName: r["organizationName"] ?? null,
        createdAt:
          r["createdAt"] instanceof Date
            ? r["createdAt"].toISOString()
            : r["createdAt"],
      })),
    );
  },
);

router.get(
  "/dev-admin/audit-logs",
  requireAuth,
  requireDevAdmin,
  async (req, res): Promise<void> => {
    const { limit, offset } = parsePagination(req);
    const result = await db.execute(sql`
      SELECT id, user_id AS "userId", actor_name AS "actorName",
        action, entity, entity_id AS "entityId", details,
        ip_address AS "ipAddress", created_at AS "createdAt"
      FROM audit_logs
      ORDER BY created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    `);
    const rows = result.rows as Array<Record<string, unknown>>;
    await logDevAdminAction(req, "DEV_ADMIN_AUDIT_LOGS_VIEW", {
      limit,
      offset,
    });
    res.json(
      rows.map((r) => ({
        id: num(r["id"]),
        userId: r["userId"] == null ? null : num(r["userId"]),
        actorName: r["actorName"],
        action: r["action"],
        entity: r["entity"],
        entityId: r["entityId"],
        details: r["details"],
        ipAddress: r["ipAddress"],
        createdAt:
          r["createdAt"] instanceof Date
            ? r["createdAt"].toISOString()
            : r["createdAt"],
      })),
    );
  },
);

router.get(
  "/dev-admin/errors",
  requireAuth,
  requireDevAdmin,
  async (req, res): Promise<void> => {
    const { limit, offset } = parsePagination(req);
    const result = await db.execute(sql`
      SELECT id, method, path, status, message,
        request_id AS "requestId", user_id AS "userId",
        ip_address AS "ipAddress", created_at AS "createdAt"
      FROM error_events
      ORDER BY created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    `);
    const rows = result.rows as Array<Record<string, unknown>>;
    await logDevAdminAction(req, "DEV_ADMIN_ERRORS_VIEW", { limit, offset });
    res.json(
      rows.map((r) => ({
        id: num(r["id"]),
        method: r["method"],
        path: r["path"],
        status: num(r["status"]),
        message: r["message"],
        requestId: r["requestId"],
        userId: r["userId"] == null ? null : num(r["userId"]),
        ipAddress: r["ipAddress"],
        createdAt:
          r["createdAt"] instanceof Date
            ? r["createdAt"].toISOString()
            : r["createdAt"],
      })),
    );
  },
);

export default router;
