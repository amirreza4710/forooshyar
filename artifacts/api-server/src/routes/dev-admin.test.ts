import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import app from "../app";
import { db } from "@workspace/db";
import { signToken } from "../lib/auth";

vi.mock("@workspace/db", () => {
  return {
    db: {
      select: vi.fn(),
      insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      update: vi.fn(),
      execute: vi.fn(),
    },
    auditLogsTable: { id: "id" },
    errorEventsTable: { id: "id" },
  };
});

const DEV_PATHS = [
  "/api/dev-admin/overview",
  "/api/dev-admin/organizations",
  "/api/dev-admin/users",
  "/api/dev-admin/audit-logs",
  "/api/dev-admin/errors",
  "/api/dev-admin/version",
];

describe("Dev-Admin Routes (پنل DEVELOPER — فاز ۱)", () => {
  // دولوپر: نام‌کاربری در allowlist + سطح نقش ۲ (مدیر فروش).
  const devToken = signToken({
    id: 1,
    username: "امیررضا",
    name: "امیررضا احمدی‌نژاد",
    role: "مدیر فروش",
  });
  // مدیر عامل ولی خارج از allowlist → باید 403 بگیرد (گیت allowlist است، نه نقش).
  const otherCeoToken = signToken({
    id: 2,
    username: "manager-digar",
    name: "مدیر دیگر",
    role: "مدیر عامل",
  });
  // در allowlist ولی سطح نقش ۳ → باید 403 بگیرد (گیت دوم: سطح ≤ ۲).
  const allowlistedRepToken = signToken({
    id: 3,
    username: "امیررضا",
    name: "سرپرست",
    role: "سرپرست فروش",
  });
  const repToken = signToken({
    id: 4,
    username: "rep",
    name: "نماینده تستی",
    role: "نماینده فروش",
  });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env["DEV_ADMIN_USERNAMES"] = "امیررضا";
  });

  describe("دسترسی", () => {
    it.each(DEV_PATHS)("بدون توکن → 401 (%s)", async (path) => {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    });

    it.each(DEV_PATHS)(
      "مدیر عامل خارج از allowlist → 403 (%s)",
      async (path) => {
        const res = await request(app)
          .get(path)
          .set("Authorization", `Bearer ${otherCeoToken}`);
        expect(res.status).toBe(403);
      },
    );

    it.each(DEV_PATHS)(
      "نام‌کاربری allowlist با نقش سطح ۳ → 403 (%s)",
      async (path) => {
        const res = await request(app)
          .get(path)
          .set("Authorization", `Bearer ${allowlistedRepToken}`);
        expect(res.status).toBe(403);
      },
    );

    it.each(DEV_PATHS)("نماینده فروش → 403 (%s)", async (path) => {
      const res = await request(app)
        .get(path)
        .set("Authorization", `Bearer ${repToken}`);
      expect(res.status).toBe(403);
    });

    it("بدون DEV_ADMIN_USERNAMES حتی دولوپر هم 403 می‌گیرد", async () => {
      delete process.env["DEV_ADMIN_USERNAMES"];
      (db.execute as any).mockResolvedValue({ rows: [{}] });
      const res = await request(app)
        .get("/api/dev-admin/version")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(403);
    });
  });

  describe("GET /api/dev-admin/version", () => {
    it("نسخه را برمی‌گرداند و «نامشخص» را وقتی env نیست", async () => {
      delete process.env["GIT_SHA"];
      delete process.env["BUILD_TIME"];
      const res = await request(app)
        .get("/api/dev-admin/version")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ gitSha: "نامشخص", buildTime: "نامشخص" });
    });

    it("مقدار env را وقتی تنظیم است برمی‌گرداند", async () => {
      process.env["GIT_SHA"] = "TEST-abc123";
      process.env["BUILD_TIME"] = "TEST-2026-12-10T00:00:00Z";
      const res = await request(app)
        .get("/api/dev-admin/version")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        gitSha: "TEST-abc123",
        buildTime: "TEST-2026-12-10T00:00:00Z",
      });
      delete process.env["GIT_SHA"];
      delete process.env["BUILD_TIME"];
    });
  });

  describe("GET /api/dev-admin/overview", () => {
    it("شمارنده‌ها + سلامت DB + uptime را برمی‌گرداند و ممیزی می‌نویسد", async () => {
      (db.execute as any)
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              orgCount: 2,
              userCount: 10,
              activeSessions24h: 3,
              ordersToday: 5,
              gmvToday: "700000",
              collectionsToday: 4,
              collectionsAmountToday: "500000",
              failedLogins24h: 1,
              errorEvents24h: 0,
            },
          ],
        });
      const res = await request(app)
        .get("/api/dev-admin/overview")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(200);
      expect(res.body.dbOk).toBe(true);
      expect(res.body.counts).toEqual({
        organizations: 2,
        users: 10,
        activeSessions24h: 3,
        ordersToday: 5,
        gmvToday: 700000,
        collectionsToday: 4,
        collectionsAmountToday: 500000,
        failedLogins24h: 1,
        errorEvents24h: 0,
      });
      expect(typeof res.body.uptimeSeconds).toBe("number");
      expect(res.body.version.gitSha).toBe("نامشخص");
      // ثبت ممیزی DEV_ADMIN_* انجام شده است.
      expect((db.insert as any).mock.calls.length).toBeGreaterThan(0);
    });

    it("وقتی DB در دسترس نیست dbOk=false می‌شود ولی 200 می‌ماند", async () => {
      (db.execute as any)
        .mockRejectedValueOnce(new Error("TEST-db-down"))
        .mockResolvedValueOnce({
          rows: [
            {
              orgCount: 0,
              userCount: 0,
              activeSessions24h: 0,
              ordersToday: 0,
              gmvToday: 0,
              collectionsToday: 0,
              collectionsAmountToday: 0,
              failedLogins24h: 0,
              errorEvents24h: 0,
            },
          ],
        });
      const res = await request(app)
        .get("/api/dev-admin/overview")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(200);
      expect(res.body.dbOk).toBe(false);
    });

    it("خطای 5xx در error handler ثبت می‌شود (error_events)", async () => {
      (db.execute as any)
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockRejectedValueOnce(new Error("TEST-boom"));
      const res = await request(app)
        .get("/api/dev-admin/overview")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(500);
      // درج رویداد خطا (حداقل یک insert برای error_events) انجام شده است.
      expect((db.insert as any).mock.calls.length).toBeGreaterThan(0);
    });
  });

  describe("GET /api/dev-admin/organizations", () => {
    it("لیست سازمان‌ها با شمارنده‌ها را برمی‌گرداند", async () => {
      (db.execute as any).mockResolvedValue({
        rows: [
          {
            id: 1,
            name: "TEST-Org",
            isDemo: null,
            createdAt: new Date("2026-01-01T00:00:00.000Z"),
            userCount: 3,
            customerCount: 8,
            orderCount: 12,
          },
        ],
      });
      const res = await request(app)
        .get("/api/dev-admin/organizations")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toEqual({
        id: 1,
        name: "TEST-Org",
        isDemo: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        userCount: 3,
        customerCount: 8,
        orderCount: 12,
      });
    });
  });

  describe("GET /api/dev-admin/users", () => {
    it("لیست کاربران را بدون هش پسورد برمی‌گرداند", async () => {
      (db.execute as any).mockResolvedValue({
        rows: [
          {
            id: 1,
            username: "TEST-user",
            name: "کاربر تستی",
            role: "مدیر فروش",
            organizationId: 1,
            organizationName: "TEST-Org",
            createdAt: new Date("2026-01-01T00:00:00.000Z"),
          },
        ],
      });
      const res = await request(app)
        .get("/api/dev-admin/users")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).not.toHaveProperty("password");
      expect(res.body[0].username).toBe("TEST-user");
      expect(res.body[0].organizationName).toBe("TEST-Org");
    });
  });

  describe("GET /api/dev-admin/audit-logs", () => {
    it("لاگ‌های ممیزی سراسری را صفحه‌بندی‌شده برمی‌گرداند", async () => {
      (db.execute as any).mockResolvedValue({
        rows: [
          {
            id: 1,
            userId: 1,
            actorName: "مدیر تستی",
            action: "DEV_ADMIN_OVERVIEW_VIEW",
            entity: "dev_admin",
            entityId: null,
            details: "{}",
            ipAddress: "127.0.0.1",
            createdAt: new Date("2026-01-01T12:00:00.000Z"),
          },
        ],
      });
      const res = await request(app)
        .get("/api/dev-admin/audit-logs?limit=10&offset=0")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].action).toBe("DEV_ADMIN_OVERVIEW_VIEW");
    });
  });

  describe("GET /api/dev-admin/errors", () => {
    it("رویدادهای خطا را از جدید به قدیم برمی‌گرداند", async () => {
      (db.execute as any).mockResolvedValue({
        rows: [
          {
            id: 9,
            method: "GET",
            path: "/api/dev-admin/overview",
            status: 500,
            message: "TEST-boom",
            requestId: "TEST-req-1",
            userId: null,
            ipAddress: "127.0.0.1",
            createdAt: new Date("2026-01-01T12:00:00.000Z"),
          },
        ],
      });
      const res = await request(app)
        .get("/api/dev-admin/errors")
        .set("Authorization", `Bearer ${devToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].status).toBe(500);
      expect(res.body[0].message).toBe("TEST-boom");
    });
  });
});
