import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFile } from "node:fs/promises";
import request from "supertest";
import app from "../app";
import { db, usersTable, refreshTokensTable, auditLogsTable } from "@workspace/db";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { signToken } from "../lib/auth";

vi.mock("@workspace/db", () => {
  const mockDb = {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    transaction: vi.fn(),
  };
  return {
    db: mockDb,
    usersTable: {
      username: "username",
      id: "id",
      deletedAt: "deleted_at",
      password: "password"
    },
    refreshTokensTable: {
      id: "id",
      tokenHash: "token_hash",
      userId: "user_id",
      revokedAt: "revoked_at",
      expiresAt: "expires_at"
    },
    auditLogsTable: {
      id: "id",
      userId: "user_id",
      actorName: "actor_name",
      action: "action",
      entity: "entity",
      entityId: "entity_id",
      details: "details",
      ipAddress: "ip_address",
      createdAt: "created_at"
    },
    userOrganizationsTable: {
      id: "id",
      userId: "user_id",
      organizationId: "organization_id",
      role: "role",
      approvedAt: "approved_at",
      approvedBy: "approved_by",
      createdAt: "created_at"
    },
    organizationsTable: {
      id: "id",
      name: "name",
      logoUrl: "logo_url",
      invoicePrefix: "invoice_prefix"
    }
  };
});

// Since the db is mocked, we need to handle drizzle-orm functions
vi.mock("drizzle-orm", async (importOriginal) => {
  const mod = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...mod,
    eq: vi.fn(),
    and: vi.fn(),
    isNull: vi.fn()
  };
});

function lockedRows(rows: unknown[]) { return { for: vi.fn().mockResolvedValue(rows) }; }

describe("Auth Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (db.transaction as any).mockImplementation(async (cb: any) => cb(db));
    (db.insert as any).mockReturnValue({
      values: vi.fn().mockReturnValue(
        Object.assign(Promise.resolve([{ id: 1 }]), {
          returning: vi.fn().mockResolvedValue([{ id: 1 }]),
        })
      ),
    });
    (db.update as any).mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue(
          Object.assign(Promise.resolve([{ id: 1 }]), {
            returning: vi.fn().mockResolvedValue([{ id: 1 }]),
          })
        ),
      }),
    });
  });

  describe("POST /api/auth/login", () => {
    it("should return token and refreshToken on valid login", async () => {
      const mockUser = { id: 1, username: "testuser", password: "hashed_password", name: "Test", role: "نماینده فروش", createdAt: new Date() };

      const mockSelect = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValueOnce([mockUser]).mockReturnValueOnce(lockedRows([mockUser])).mockResolvedValueOnce([])
      };
      (db.select as any).mockReturnValue(mockSelect);

      const mockInsert = {
        values: vi.fn().mockResolvedValue([{ id: 1 }])
      };
      (db.insert as any).mockReturnValue(mockInsert);

      vi.spyOn(bcrypt, "compare").mockResolvedValue(true as never);

      const res = await request(app)
        .post("/api/auth/login")
        .send({ username: "testuser", password: "Admin123!" });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
    });

    it("should hit rate limiter after 5 failed attempts", async () => {
      // Mock failure
      const mockSelect = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([])
      };
      (db.select as any).mockReturnValue(mockSelect);

      for (let i = 0; i < 5; i++) {
        await request(app)
          .post("/api/auth/login")
          .send({ username: "ratelimittest", password: "wrong" });
      }

      const res = await request(app)
        .post("/api/auth/login")
        .send({ username: "ratelimittest", password: "wrong" });

      expect(res.status).toBe(429);
      expect(res.body.error).toContain("Too many login attempts");
    });

    it("should atomically roll back refresh token issuance if logAudit throws inside transaction", async () => {
      const mockUser = {
        id: 1,
        username: "atomicuser",
        password: "hashed_password",
        name: "Atomic Test",
        role: "نماینده فروش",
        createdAt: new Date(),
      };

      const mockSelect = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([mockUser]),
      };
      (db.select as any).mockReturnValue(mockSelect);
      vi.spyOn(bcrypt, "compare").mockResolvedValue(true as never);

      const auditFailure = new Error("DB_FATAL: audit_logs write error");
      let refreshTokenInserted = false;

      const txMock = {
        select: vi.fn().mockReturnValue({ from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnValueOnce(lockedRows([mockUser])).mockResolvedValueOnce([]) }),
        insert: vi.fn((table) => {
          if (table === refreshTokensTable) {
            refreshTokenInserted = true;
            return {
              values: vi.fn().mockResolvedValue([{ id: 101 }]),
            };
          }
          if (table === auditLogsTable) {
            return {
              values: vi.fn().mockRejectedValue(auditFailure),
            };
          }
          return {
            values: vi.fn().mockResolvedValue([{ id: 1 }]),
          };
        }),
      };

      (db.transaction as any).mockImplementation(async (cb: any) => {
        try {
          return await cb(txMock);
        } catch (err) {
          refreshTokenInserted = false;
          throw err;
        }
      });

      const res = await request(app)
        .post("/api/auth/login")
        .send({ username: "atomicuser", password: "Admin123!" });

      expect(res.status).toBe(500);
      expect(db.transaction).toHaveBeenCalled();
      expect(refreshTokenInserted).toBe(false);
    });
  });

  describe("POST /api/auth/refresh", () => {
    it("should issue new tokens on valid refresh", async () => {
      const mockTokenRecord = { id: 1, userId: 1, organizationId: null, revokedAt: null, expiresAt: new Date(Date.now() + 100000) };
      const mockUser = { id: 1, username: "testuser", password: "hashed_password", name: "Test", role: "نماینده فروش", createdAt: new Date() };

      const mockSelect = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn()
          .mockResolvedValueOnce([mockTokenRecord])
          .mockReturnValueOnce(lockedRows([mockUser]))
          .mockResolvedValueOnce([mockTokenRecord])
      };
      (db.select as any).mockReturnValue(mockSelect);

      const mockUpdate = {
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([{ id: 1 }])
      };
      (db.update as any).mockReturnValue(mockUpdate);

      const mockInsert = {
        values: vi.fn().mockResolvedValue([{ id: 2 }])
      };
      (db.insert as any).mockReturnValue(mockInsert);

      const res = await request(app)
        .post("/api/auth/refresh")
        .send({ refreshToken: "somerandomtoken" });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
    });

    it("should reject revoked refresh token", async () => {
      const mockTokenRecord = { id: 1, userId: 1, revokedAt: new Date(), expiresAt: new Date(Date.now() + 100000) };

      const mockSelect = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValueOnce([mockTokenRecord]).mockReturnValueOnce(lockedRows([{ id: 1 }])).mockResolvedValueOnce([mockTokenRecord])
      };
      (db.select as any).mockReturnValue(mockSelect);

      const res = await request(app)
        .post("/api/auth/refresh")
        .send({ refreshToken: "revokedtoken" });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe("Invalid or expired refresh token");
    });
  });

  describe("login org picker: logoUrl + my-orgs + switch/refresh org", () => {
    const logoUrl = "https://cdn.example.com/logo.png";

    it("login response includes the active organization logoUrl", async () => {
      const mockUser = { id: 1, username: "testuser", password: "hashed_password", name: "Test", role: "نماینده فروش", createdAt: new Date() };
      const membership = { organizationId: 7, approvedAt: new Date(), createdAt: new Date() };
      const org = { id: 7, name: "شرکت نمونه", logoUrl };

      const whereMock = vi.fn()
        .mockResolvedValueOnce([mockUser])
        .mockReturnValueOnce(lockedRows([mockUser]))
        .mockResolvedValueOnce([membership])
        .mockResolvedValueOnce([org]);
      (db.select as any).mockReturnValue({
        from: vi.fn().mockReturnThis(),
        where: whereMock,
      });

      vi.spyOn(bcrypt, "compare").mockResolvedValue(true as never);

      const res = await request(app)
        .post("/api/auth/login")
        .send({ username: "testuser", password: "Admin123!" });

      expect(res.status).toBe(200);
      expect(res.body.organization).toEqual({ id: 7, name: "شرکت نمونه", logoUrl });
    });

    it("GET /auth/my-orgs returns approved + pending orgs with logoUrl, invoicePrefix, isApproved", async () => {
      const token = (await import("../lib/auth")).signToken({ id: 1, username: "testuser", name: "Test", role: "نماینده فروش", orgId: 7 });
      const memberships = [
        { organizationId: 7, role: "manager", approvedAt: new Date("2026-01-01"), createdAt: new Date("2026-01-01") },
        { organizationId: 8, role: "rep", approvedAt: null, createdAt: new Date("2026-02-01") },
      ];
      const orgs = [
        { id: 7, name: "شرکت اول", logoUrl, invoicePrefix: "ORD-" },
        { id: 8, name: "شرکت دوم", logoUrl: null, invoicePrefix: "ORD2-" },
      ];

      const whereMock = vi.fn()
        .mockResolvedValueOnce(memberships)
        .mockResolvedValueOnce(orgs);
      (db.select as any).mockReturnValue({
        from: vi.fn().mockReturnThis(),
        where: whereMock,
      });

      const res = await request(app)
        .get("/api/auth/my-orgs")
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      expect(res.body[0]).toEqual({ id: 7, name: "شرکت اول", role: "manager", isActive: true, logoUrl, invoicePrefix: "ORD-", isApproved: true });
      expect(res.body[1]).toEqual({ id: 8, name: "شرکت دوم", role: "rep", isActive: false, logoUrl: null, invoicePrefix: "ORD2-", isApproved: false });
    });

    it("switch-org with refreshToken rotates the token and returns the new org with logoUrl", async () => {
      const token = (await import("../lib/auth")).signToken({ id: 1, username: "testuser", name: "Test", role: "نماینده فروش", orgId: 7 });
      const membership = { organizationId: 8, approvedAt: new Date(), createdAt: new Date() };
      const org = { id: 8, name: "شرکت دوم", logoUrl };
      const dbUser = { id: 1, username: "testuser", name: "Test", role: "نماینده فروش", createdAt: new Date() };
      const record = { id: 5, userId: 1, organizationId: 7, revokedAt: null, expiresAt: new Date(Date.now() + 100000) };

      const whereMock = vi.fn()
        .mockReturnValueOnce(lockedRows([dbUser]))
        .mockResolvedValueOnce([membership])
        .mockResolvedValueOnce([org])
        .mockResolvedValueOnce([record]);
      (db.select as any).mockReturnValue({
        from: vi.fn().mockReturnThis(),
        where: whereMock,
      });

      const res = await request(app)
        .post("/api/auth/switch-org")
        .set("Authorization", `Bearer ${token}`)
        .send({ organizationId: 8, refreshToken: "oldrefreshtoken" });

      expect(res.status).toBe(200);
      expect(res.body.organization).toEqual({ id: 8, name: "شرکت دوم", logoUrl });
      expect(res.body.refreshToken).toBeDefined();
      expect(res.body.refreshToken).not.toBe("oldrefreshtoken");
    });

    it("refresh keeps the organization from the refresh record (no silent revert to the oldest org)", async () => {
      const record = { id: 9, userId: 1, organizationId: 8, revokedAt: null, expiresAt: new Date(Date.now() + 100000) };
      const dbUser = { id: 1, username: "testuser", name: "Test", role: "نماینده فروش", createdAt: new Date() };
      const membership = { organizationId: 8, approvedAt: new Date(), createdAt: new Date() };
      const org = { id: 8, name: "شرکت دوم", logoUrl };

      const whereMock = vi.fn()
        .mockResolvedValueOnce([record])
        .mockReturnValueOnce(lockedRows([dbUser]))
        .mockResolvedValueOnce([record])
        .mockResolvedValueOnce([membership])
        .mockResolvedValueOnce([org]);
      (db.select as any).mockReturnValue({
        from: vi.fn().mockReturnThis(),
        where: whereMock,
      });

      const res = await request(app)
        .post("/api/auth/refresh")
        .send({ refreshToken: "somerandomtoken" });

      expect(res.status).toBe(200);
      expect(res.body.organization).toEqual({ id: 8, name: "شرکت دوم", logoUrl });
      const { verifyToken } = await import("../lib/auth");
      expect(verifyToken(res.body.token).orgId).toBe(8);
    });
  });

  describe("Personal account without an active organization", () => {
    it("returns the owner's personal profile and no active organization", async () => {
      const user = { id: 1, username: "testuser", name: "Test", role: "نماینده فروش", createdAt: new Date() };
      (db.select as any).mockReturnValue({ from: vi.fn().mockReturnThis(), where: vi.fn().mockResolvedValue([user]) });
      const token = signToken({ id: user.id, username: user.username, name: user.name, role: user.role });
      const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.organization).toBeNull();
      expect(res.body.id).toBe(user.id);
    });
  });

  describe("POST /api/auth/logout", () => {
    it("should revoke the refresh token", async () => {
      const mockUpdate = {
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([{ id: 1 }])
      };
      (db.update as any).mockReturnValue(mockUpdate);

      const mockUser = { id: 1, username: "testuser", name: "Test", role: "نماینده فروش" };
      const token = (await import("../lib/auth")).signToken(mockUser);

      const res = await request(app)
        .post("/api/auth/logout")
        .set("Authorization", `Bearer ${token}`)
        .send({ refreshToken: "somerandomtoken" });

      expect(res.status).toBe(200);
      expect(db.update).toHaveBeenCalled();
    });
  });

  describe("POST /api/auth/change-password", () => {
    const user = { id: 10, username: "john", password: "hashed_old_password", name: "John", role: "نماینده فروش", createdAt: new Date() };
    const userToken = signToken({ id: 10, username: "john", name: "John", role: "نماینده فروش" });

    it("should return 401 when unauthenticated", async () => {
      const res = await request(app)
        .post("/api/auth/change-password")
        .send({ currentPassword: "OldPassword123!", newPassword: "NewStrongPassword123!" });

      expect(res.status).toBe(401);
    });

    it("should return 400 when new password is weak (< 6 chars)", async () => {
      const res = await request(app)
        .post("/api/auth/change-password")
        .set("Authorization", `Bearer ${userToken}`)
        .send({ currentPassword: "OldPassword123!", newPassword: "123" });

      expect(res.status).toBe(400);
      expect(res.body.error).toBeDefined();
    });

    it("should return 401 when current password is wrong", async () => {
      const mockSelect = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([user])
      };
      (db.select as any).mockReturnValue(mockSelect);

      vi.spyOn(bcrypt, "compare").mockResolvedValue(false as never);

      const res = await request(app)
        .post("/api/auth/change-password")
        .set("Authorization", `Bearer ${userToken}`)
        .send({ currentPassword: "WrongPassword!", newPassword: "NewStrongPassword123!" });

      expect(res.status).toBe(401);
      expect(res.body.error).toContain("رمز عبور فعلی نادرست است");
    });

    it("should return 400 when new password is identical to current password", async () => {
      const mockSelect = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([user])
      };
      (db.select as any).mockReturnValue(mockSelect);

      // Both comparisons return true: current is valid, but new is also identical to current
      vi.spyOn(bcrypt, "compare")
        .mockResolvedValueOnce(true as never)
        .mockResolvedValueOnce(true as never);

      const res = await request(app)
        .post("/api/auth/change-password")
        .set("Authorization", `Bearer ${userToken}`)
        .send({ currentPassword: "OldPassword123!", newPassword: "OldPassword123!" });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("یکسان باشد");
    });

    it("should return 200 on valid current password, update password, and revoke active refresh tokens", async () => {
      const mockSelect = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([user])
      };
      (db.select as any).mockReturnValue(mockSelect);

      vi.spyOn(bcrypt, "compare")
        .mockResolvedValueOnce(true as never)
        .mockResolvedValueOnce(false as never);

      const updateWhereMock = vi.fn().mockResolvedValue([{ id: 1 }]);
      const updateSetMock = vi.fn().mockReturnValue({ where: updateWhereMock });
      (db.update as any).mockReturnValue({ set: updateSetMock });

      const res = await request(app)
        .post("/api/auth/change-password")
        .set("Authorization", `Bearer ${userToken}`)
        .send({ currentPassword: "OldPassword123!", newPassword: "NewStrongPassword123!" });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain("با موفقیت تغییر کرد");
      expect(db.update).toHaveBeenCalledTimes(2);
      expect(db.update).toHaveBeenCalledWith(usersTable);
      expect(db.update).toHaveBeenCalledWith(refreshTokensTable);
    });
  });

  // Regression: the login limiter keyed on raw req.ip, which express-rate-limit
  // refuses to accept for IPv6 (limiting only the first /64 is required, otherwise
  // one client can rotate addresses through its own subnet). That library check
  // inspects the keyGenerator source and only logs ERR_ERL_KEY_GEN_IPV6 instead of
  // throwing, so nothing else in this suite would notice a regression.
  describe("login rate limiter", () => {
    it("derives its key through ipKeyGenerator", async () => {
      const routeSource = await readFile(new URL("./auth.ts", import.meta.url), "utf8");

      expect(routeSource).toContain("ipKeyGenerator(req.ip");
    });
  });
});
