import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import app from "../app";
import { db, usersTable, refreshTokensTable, auditLogsTable, userOrganizationsTable, organizationsTable } from "@workspace/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import * as auditModule from "../lib/audit";
import { createTestUser, tokenFor, cleanup } from "../test/fixtures";

function uniqueTestUsername(prefix = "test_user"): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
}

describe("Users API Routes (Real PostgreSQL)", () => {
  let adminUser: Awaited<ReturnType<typeof createTestUser>>;
  let adminToken: string;
  const createdUserIds: number[] = [];
  const createdUsernames: string[] = [];

  beforeEach(async () => {
    adminUser = await createTestUser("مدیر عامل");
    createdUserIds.push(adminUser.id);
    adminToken = tokenFor(adminUser);
    // قفل تایید دولوپر: مدیر عامل تستی در allowlist است تا تست‌های موفقیت‌آمیز POST همچنان 201 بگیرند.
    process.env["DEV_ADMIN_USERNAMES"] = adminUser.username;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    delete process.env["DEV_ADMIN_USERNAMES"];

    const usernamesToResolve = createdUsernames.splice(0);
    if (usernamesToResolve.length > 0) {
      const rows = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(inArray(usersTable.username, usernamesToResolve));
      for (const r of rows) {
        if (!createdUserIds.includes(r.id)) {
          createdUserIds.push(r.id);
        }
      }
    }

    const ids = [...new Set(createdUserIds.splice(0))];
    for (const id of ids) {
      await db.delete(auditLogsTable).where(eq(auditLogsTable.userId, id));
      await db
        .delete(auditLogsTable)
        .where(and(eq(auditLogsTable.entity, "user"), eq(auditLogsTable.entityId, String(id))));
    }

    await cleanup({ userIds: ids });
  });

  describe("GET /api/users", () => {
    it("returns 401 when unauthenticated", async () => {
      const res = await request(app).get("/api/users");
      expect(res.status).toBe(401);
    });

    it("returns only approved active working directory entries", async () => {
      const activeUser = await createTestUser("نماینده فروش");
      createdUserIds.push(activeUser.id);
      const deletedUser = await createTestUser("نماینده فروش");
      createdUserIds.push(deletedUser.id);
      const pendingUser = await createTestUser("نماینده فروش");
      createdUserIds.push(pendingUser.id);
      await db.update(userOrganizationsTable).set({ approvedAt: null }).where(eq(userOrganizationsTable.userId, pendingUser.id));
      await db.update(usersTable).set({ phone: "09000000000", assignedZone: "منطقه کاری آزمایشی" }).where(eq(usersTable.id, activeUser.id));
      await db
        .update(usersTable)
        .set({ deletedAt: new Date() })
        .where(eq(usersTable.id, deletedUser.id));

      const res = await request(app)
        .get("/api/users")
        .set("Authorization", `Bearer ${tokenFor(activeUser)}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);

      const foundActive = res.body.find((u: { id: number }) => u.id === activeUser.id);
      expect(foundActive).toBeDefined();
      expect(foundActive).toEqual({ id: activeUser.id, name: activeUser.name, role: activeUser.role, assignedZone: null });
      expect(res.body.find((u: { id: number }) => u.id === pendingUser.id)).toBeUndefined();

      const foundDeleted = res.body.find((u: { id: number }) => u.id === deletedUser.id);
      expect(foundDeleted).toBeUndefined();
    });
  });

  describe("Scoped working zone in the directory", () => {
    it("shows a working zone only to an authorized manager for eligible members", async () => {
      const single = await createTestUser("نماینده فروش");
      const multiple = await createTestUser("نماینده فروش");
      createdUserIds.push(single.id, multiple.id);
      const [otherOrg] = await db.insert(organizationsTable).values({ name: uniqueTestUsername("org_other") }).returning();
      try {
        await db.update(usersTable).set({ assignedZone: "منطقه کاری آزمایشی" }).where(inArray(usersTable.id, [single.id, multiple.id]));
        await db.insert(userOrganizationsTable).values({ userId: multiple.id, organizationId: otherOrg!.id, role: "rep", approvedBy: adminUser.id, approvedAt: new Date() });
        const res = await request(app).get("/api/users").set("Authorization", `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
        expect(res.body.find((u: { id: number }) => u.id === single.id)).toEqual({ id: single.id, name: single.name, role: single.role, assignedZone: "منطقه کاری آزمایشی" });
        expect(res.body.find((u: { id: number }) => u.id === multiple.id)).toEqual({ id: multiple.id, name: multiple.name, role: multiple.role, assignedZone: null });
      } finally {
        await db.delete(userOrganizationsTable).where(and(eq(userOrganizationsTable.userId, multiple.id), eq(userOrganizationsTable.organizationId, otherOrg!.id)));
        await db.delete(organizationsTable).where(eq(organizationsTable.id, otherOrg!.id));
      }
    });
  });

  describe("Organization member management directory", () => {
    it("returns manager-visible membership metadata without private account fields", async () => {
      const member = await createTestUser("نماینده فروش");
      createdUserIds.push(member.id);
      await db.update(usersTable).set({ phone: "09000000000" }).where(eq(usersTable.id, member.id));
      const res = await request(app).get(`/api/organizations/${adminUser.organizationId}/members`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      const row = res.body.find((m: { userId: number }) => m.userId === member.id);
      expect(row).toEqual({ userId: member.id, name: member.name, role: "rep", approvedAt: expect.any(String), approvedBy: member.id });
    });
  });

  describe("POST /api/users", () => {
    it("returns 401 when unauthenticated", async () => {
      const username = uniqueTestUsername();
      createdUsernames.push(username);

      const res = await request(app).post("/api/users").send({
        username,
        password: "StrongPassword123!",
        name: "کاربر تست",
        role: "نماینده فروش",
      });

      expect(res.status).toBe(401);
    });

    it("returns 403 for نماینده فروش and inserts 0 rows", async () => {
      const rep = await createTestUser("نماینده فروش");
      createdUserIds.push(rep.id);
      const username = uniqueTestUsername();
      createdUsernames.push(username);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${tokenFor(rep)}`)
        .send({
          username,
          password: "StrongPassword123!",
          name: "کاربر غیرمجاز",
          role: "نماینده فروش",
        });

      expect(res.status).toBe(403);
      const rows = await db.select().from(usersTable).where(eq(usersTable.username, username));
      expect(rows).toHaveLength(0);
    });

    it("returns 403 for سرپرست فروش (ADMIN_ROLES protection) and inserts 0 rows", async () => {
      const supervisor = await createTestUser("سرپرست فروش");
      createdUserIds.push(supervisor.id);
      const username = uniqueTestUsername();
      createdUsernames.push(username);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${tokenFor(supervisor)}`)
        .send({
          username,
          password: "StrongPassword123!",
          name: "کاربر سرپرست فروش",
          role: "نماینده فروش",
        });

      expect(res.status).toBe(403);
      const rows = await db.select().from(usersTable).where(eq(usersTable.username, username));
      expect(rows).toHaveLength(0);
    });

    it("returns 403 for مدیر فروش not in the developer allowlist and inserts 0 rows", async () => {
      const manager = await createTestUser("مدیر فروش");
      createdUserIds.push(manager.id);
      const username = uniqueTestUsername();
      createdUsernames.push(username);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${tokenFor(manager)}`)
        .send({
          username,
          password: "StrongPassword123!",
          name: "کاربر غیرمجاز",
          role: "نماینده فروش",
        });

      expect(res.status).toBe(403);
      const rows = await db.select().from(usersTable).where(eq(usersTable.username, username));
      expect(rows).toHaveLength(0);
    });

    it("returns 201 for مدیر فروش in the developer allowlist (developer approval)", async () => {
      const dev = await createTestUser("مدیر فروش");
      createdUserIds.push(dev.id);
      process.env["DEV_ADMIN_USERNAMES"] = dev.username;
      const username = uniqueTestUsername();
      createdUsernames.push(username);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${tokenFor(dev)}`)
        .send({
          username,
          password: "StrongPassword123!",
          name: "کاربر تاییدشده توسط دولوپر",
          role: "نماینده فروش",
        });

      expect(res.status).toBe(201);
      const rows = await db.select().from(usersTable).where(eq(usersTable.username, username));
      expect(rows).toHaveLength(1);
      if (rows[0]) createdUserIds.push(rows[0].id);
      // allowlist به مقدار beforeEach برگردد تا تست بعدی آلوده نشود
      process.env["DEV_ADMIN_USERNAMES"] = adminUser.username;
    });

    it("rejects weak passwords with 400 and inserts 0 rows", async () => {
      const username = uniqueTestUsername();
      createdUsernames.push(username);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          username,
          password: "weak",
          name: "New User",
          role: "نماینده فروش",
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Password must be at least 8 characters long");
      const rows = await db.select().from(usersTable).where(eq(usersTable.username, username));
      expect(rows).toHaveLength(0);
    });

    it("rejects blank or whitespace-only username, name, or role with 400", async () => {
      const validUsername = uniqueTestUsername();
      createdUsernames.push(validUsername);

      const badPayloads = [
        { username: "", password: "StrongPassword123!", name: "نام معتبر", role: "نماینده فروش" },
        { username: "   ", password: "StrongPassword123!", name: "نام معتبر", role: "نماینده فروش" },
        { username: validUsername, password: "StrongPassword123!", name: "", role: "نماینده فروش" },
        { username: validUsername, password: "StrongPassword123!", name: "   ", role: "نماینده فروش" },
        { username: validUsername, password: "StrongPassword123!", name: "نام معتبر", role: "" },
        { username: validUsername, password: "StrongPassword123!", name: "نام معتبر", role: "   " },
      ];

      for (const payload of badPayloads) {
        const res = await request(app)
          .post("/api/users")
          .set("Authorization", `Bearer ${adminToken}`)
          .send(payload);
        if (res.body?.id) createdUserIds.push(res.body.id);
        expect(res.status, `Expected 400 for payload ${JSON.stringify(payload)}`).toBe(400);
      }

      const rows = await db.select().from(usersTable).where(eq(usersTable.username, validUsername));
      expect(rows).toHaveLength(0);
    });

    it("creates user with strong password, assignedZone, bcrypt hash, and USER_CREATE audit log", async () => {
      const username = uniqueTestUsername();
      createdUsernames.push(username);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          username: `  ${username}  `,
          password: "StrongPassword123!",
          name: "  کاربر جدید  ",
          role: "نماینده فروش",
          assignedZone: "منطقه شمال",
        });

      expect(res.status).toBe(201);
      createdUserIds.push(res.body.id);
      expect(res.body).not.toHaveProperty("username");
      expect(res.body.name).toBe("کاربر جدید");
      expect(res.body.role).toBe("نماینده فروش");
      expect(res.body.assignedZone).toBe("منطقه شمال");
      expect("password" in res.body).toBe(false);

      const [dbUser] = await db.select().from(usersTable).where(eq(usersTable.id, res.body.id));
      expect(dbUser).toBeDefined();
      expect(dbUser!.username).toBe(username);
      expect(dbUser!.phone).toBeNull();
      expect(await bcrypt.compare("StrongPassword123!", dbUser!.password)).toBe(true);

      const [audit] = await db
        .select()
        .from(auditLogsTable)
        .where(and(eq(auditLogsTable.entity, "user"), eq(auditLogsTable.entityId, String(res.body.id))))
        .orderBy(desc(auditLogsTable.id));
      expect(audit).toBeDefined();
      expect(audit!.action).toBe("USER_CREATE");
      expect(audit!.userId).toBe(adminUser.id);
      expect(JSON.parse(audit!.details as string)).toEqual({ role: "نماینده فروش", initialProvisioning: true });
    });

    it("rejects duplicate username with 400", async () => {
      const existing = await createTestUser("نماینده فروش");
      createdUserIds.push(existing.id);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          username: existing.username,
          password: "StrongPassword123!",
          name: "تکراری",
          role: "نماینده فروش",
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("این نام کاربری قبلاً ثبت شده است");

      const rows = await db.select().from(usersTable).where(eq(usersTable.username, existing.username));
      expect(rows).toHaveLength(1);
    });

    it("rejects username colliding with a soft-deleted user with 400", async () => {
      const deletedUser = await createTestUser("نماینده فروش");
      createdUserIds.push(deletedUser.id);
      await db
        .update(usersTable)
        .set({ deletedAt: new Date() })
        .where(eq(usersTable.id, deletedUser.id));

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          username: deletedUser.username,
          password: "StrongPassword123!",
          name: "نام تکراری حذف‌شده",
          role: "نماینده فروش",
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("این نام کاربری قبلاً ثبت شده است");

      const rows = await db.select().from(usersTable).where(eq(usersTable.username, deletedUser.username));
      expect(rows).toHaveLength(1);
    });

    it("allows مدیر فروش to create another مدیر فروش (201) — hierarchy relaxed, same level permitted", async () => {
      const manager = await createTestUser("مدیر فروش");
      createdUserIds.push(manager.id);
      // قفل تایید دولوپر: سازنده باید در allowlist باشد تا درخواست به قانون سلسله‌مراتب برسد.
      process.env["DEV_ADMIN_USERNAMES"] = manager.username;
      const username = uniqueTestUsername("test_mgr");
      createdUsernames.push(username);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${tokenFor(manager)}`)
        .send({
          username,
          password: "StrongPassword123!",
          name: "مدیر تازه",
          role: "مدیر فروش",
        });

      expect(res.status).toBe(201);
      createdUserIds.push(res.body.id);
      expect(res.body.role).toBe("مدیر فروش");

      const [dbUser] = await db.select().from(usersTable).where(eq(usersTable.id, res.body.id));
      expect(dbUser).toBeDefined();

      // مدیر تازه عضو تاییدشده سازمان با نقش عضویت manager می‌شود
      const [membership] = await db
        .select()
        .from(userOrganizationsTable)
        .where(eq(userOrganizationsTable.userId, res.body.id));
      expect(membership?.role).toBe("manager");
    });

    it("returns 403 when مدیر فروش tries to create مدیر عامل (CEO creation stays level-1-only) and inserts 0 rows", async () => {
      const manager = await createTestUser("مدیر فروش");
      createdUserIds.push(manager.id);
      const username = uniqueTestUsername("test_ceo");
      createdUsernames.push(username);

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${tokenFor(manager)}`)
        .send({
          username,
          password: "StrongPassword123!",
          name: "مدیرعامل تازه",
          role: "مدیر عامل",
        });

      expect(res.status).toBe(403);
      const rows = await db.select().from(usersTable).where(eq(usersTable.username, username));
      expect(rows).toHaveLength(0);
    });

    it("handles concurrent duplicate POST /api/users cleanly ([201, 400], zero 500s)", async () => {
      const username = uniqueTestUsername("test_race");
      createdUsernames.push(username);

      const [r1, r2] = await Promise.all([
        request(app)
          .post("/api/users")
          .set("Authorization", `Bearer ${adminToken}`)
          .send({
            username,
            password: "StrongPassword123!",
            name: "هم‌زمان ۱",
            role: "نماینده فروش",
          }),
        request(app)
          .post("/api/users")
          .set("Authorization", `Bearer ${adminToken}`)
          .send({
            username,
            password: "StrongPassword123!",
            name: "هم‌زمان ۲",
            role: "نماینده فروش",
          }),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 400]);

      const rows = await db.select().from(usersTable).where(eq(usersTable.username, username));
      expect(rows).toHaveLength(1);
    });
  });

  describe("PATCH /api/users/:id", () => {
    it("returns 403 for نماینده فروش and سرپرست فروش without modifying target", async () => {
      const target = await createTestUser("نماینده فروش");
      const rep = await createTestUser("نماینده فروش");
      const supervisor = await createTestUser("سرپرست فروش");
      createdUserIds.push(target.id, rep.id, supervisor.id);

      for (const actor of [rep, supervisor]) {
        const res = await request(app)
          .patch(`/api/users/${target.id}`)
          .set("Authorization", `Bearer ${tokenFor(actor)}`)
          .send({ name: "هک‌شده" });
        expect(res.status).toBe(403);
      }

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      expect(row!.name).toBe(target.name);
    });

    it("returns 400 for non-numeric, <= 0, and > int32 max IDs", async () => {
      for (const badId of ["abc", "0", "-1", "3000000000"]) {
        const res = await request(app)
          .patch(`/api/users/${badId}`)
          .set("Authorization", `Bearer ${adminToken}`)
          .send({ name: "نام جدید" });
        expect(res.status, `PATCH /api/users/${badId} expected 400, got ${res.status}`).toBe(400);
      }
    });

    it("returns 404 for non-existent or soft-deleted user", async () => {
      const notFoundRes = await request(app)
        .patch("/api/users/999999999")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "نام جدید" });
      expect(notFoundRes.status).toBe(404);

      const deletedUser = await createTestUser("نماینده فروش");
      createdUserIds.push(deletedUser.id);
      await db
        .update(usersTable)
        .set({ deletedAt: new Date() })
        .where(eq(usersTable.id, deletedUser.id));

      const deletedRes = await request(app)
        .patch(`/api/users/${deletedUser.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "نام جدید" });
      expect(deletedRes.status).toBe(404);
    });

    it("rejects empty and blank working-field updates with 400 (no 500)", async () => {
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(target.id);

      const badBodies = [
        {},
        { name: "" },
        { name: "   " },
        { role: "" },
        { role: "   " },
      ];

      for (const body of badBodies) {
        const res = await request(app)
          .patch(`/api/users/${target.id}`)
          .set("Authorization", `Bearer ${adminToken}`)
          .send(body);
        expect(res.status, `Expected 400 for PATCH body ${JSON.stringify(body)}`).toBe(400);
      }
    });

    it("updates profile without revoking active refresh tokens and writes USER_UPDATE audit log", async () => {
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(target.id);

      const [activeToken] = await db
        .insert(refreshTokensTable)
        .values({
          userId: target.id,
          tokenHash: `hash_${crypto.randomBytes(8).toString("hex")}`,
          expiresAt: new Date(Date.now() + 3600_000),
          revokedAt: null,
        })
        .returning();

      const res = await request(app)
        .patch(`/api/users/${target.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "  نام به‌روزرسانی‌شده  ", assignedZone: "شمال" });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe("نام به‌روزرسانی‌شده");
      expect(res.body.assignedZone).toBe("شمال");

      const [rt] = await db
        .select()
        .from(refreshTokensTable)
        .where(eq(refreshTokensTable.id, activeToken!.id));
      expect(rt!.revokedAt).toBeNull();

      const [audit] = await db
        .select()
        .from(auditLogsTable)
        .where(and(eq(auditLogsTable.entity, "user"), eq(auditLogsTable.entityId, String(target.id))))
        .orderBy(desc(auditLogsTable.id));
      expect(audit!.action).toBe("USER_UPDATE");
      expect(JSON.parse(audit!.details as string)).toEqual({ updatedFields: ["name", "assignedZone"] });
    });

    it("keeps account credentials and contact private during ordinary organization management", async () => {
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(target.id);
      const [activeToken] = await db.insert(refreshTokensTable).values({
        userId: target.id, tokenHash: `active_${crypto.randomBytes(8).toString("hex")}`,
        expiresAt: new Date(Date.now() + 3600_000), revokedAt: null,
      }).returning();
      const res = await request(app).patch(`/api/users/${target.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ password: "NewStrongPassword123!" });
      expect(res.status).toBe(403);
      const contact = await request(app).patch(`/api/users/${target.id}`).set("Authorization", `Bearer ${adminToken}`).send({ phone: "09000000000" });
      expect(contact.status).toBe(403);
      const [after] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      const [session] = await db.select().from(refreshTokensTable).where(eq(refreshTokensTable.id, activeToken!.id));
      expect(after!.password).toBe(target.password);
      expect(after!.phone).toBe(target.phone);
      expect(session!.revokedAt).toBeNull();
    });

    it("prevents admin from changing their own role (403)", async () => {
      const salesManager = await createTestUser("مدیر فروش");
      createdUserIds.push(salesManager.id);

      const res = await request(app)
        .patch(`/api/users/${salesManager.id}`)
        .set("Authorization", `Bearer ${tokenFor(salesManager)}`)
        .send({ role: "مدیر عامل" });

      expect(res.status).toBe(403);

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, salesManager.id));
      expect(row!.role).toBe("مدیر فروش");
    });

    it("allows مدیر فروش to promote نماینده فروش to مدیر فروش (200)", async () => {
      const manager = await createTestUser("مدیر فروش");
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(manager.id, target.id);

      const res = await request(app)
        .patch(`/api/users/${target.id}`)
        .set("Authorization", `Bearer ${tokenFor(manager)}`)
        .send({ role: "مدیر فروش" });

      expect(res.status).toBe(200);
      expect(res.body.role).toBe("مدیر فروش");

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      expect(row!.role).toBe("مدیر فروش");
    });

    it("keeps account-wide working fields unchanged for members of multiple organizations", async () => {
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(target.id);
      const [otherOrg] = await db.insert(organizationsTable).values({ name: uniqueTestUsername("org_other") }).returning();
      try {
        await db.insert(userOrganizationsTable).values({ userId: target.id, organizationId: otherOrg!.id, role: "rep", approvedBy: adminUser.id, approvedAt: new Date() });
        const res = await request(app).patch(`/api/users/${target.id}`).set("Authorization", `Bearer ${adminToken}`)
          .send({ assignedZone: "شمال" });
        expect(res.status).toBe(403);
        const [after] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
        expect(after!.assignedZone).toBe(target.assignedZone);
        expect(after!.role).toBe(target.role);
      } finally {
        await db.delete(userOrganizationsTable).where(and(eq(userOrganizationsTable.userId, target.id), eq(userOrganizationsTable.organizationId, otherOrg!.id)));
        await db.delete(organizationsTable).where(eq(organizationsTable.id, otherOrg!.id));
      }
    });

    it("returns 403 when مدیر فروش tries to promote a user to مدیر عامل", async () => {
      const manager = await createTestUser("مدیر فروش");
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(manager.id, target.id);

      const res = await request(app)
        .patch(`/api/users/${target.id}`)
        .set("Authorization", `Bearer ${tokenFor(manager)}`)
        .send({ role: "مدیر عامل" });

      expect(res.status).toBe(403);

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      expect(row!.role).toBe("نماینده فروش");
    });

    it("allows مدیر فروش to edit another مدیر فروش profile (200)", async () => {
      const manager = await createTestUser("مدیر فروش");
      const peer = await createTestUser("مدیر فروش");
      createdUserIds.push(manager.id, peer.id);

      const res = await request(app)
        .patch(`/api/users/${peer.id}`)
        .set("Authorization", `Bearer ${tokenFor(manager)}`)
        .send({ name: "نام تازه" });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe("نام تازه");

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, peer.id));
      expect(row!.name).toBe("نام تازه");
    });
  });

  describe("DELETE /api/users/:id", () => {
    it("returns 403 for نماینده فروش and سرپرست فروش without soft-deleting target", async () => {
      const target = await createTestUser("نماینده فروش");
      const rep = await createTestUser("نماینده فروش");
      const supervisor = await createTestUser("سرپرست فروش");
      createdUserIds.push(target.id, rep.id, supervisor.id);

      for (const actor of [rep, supervisor]) {
        const res = await request(app)
          .delete(`/api/users/${target.id}`)
          .set("Authorization", `Bearer ${tokenFor(actor)}`);
        expect(res.status).toBe(403);
      }

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      expect(row!.deletedAt).toBeNull();
    });

    it("returns 400 for non-numeric, <= 0, and > int32 max IDs", async () => {
      for (const badId of ["abc", "0", "-1", "3000000000"]) {
        const res = await request(app)
          .delete(`/api/users/${badId}`)
          .set("Authorization", `Bearer ${adminToken}`);
        expect(res.status, `DELETE /api/users/${badId} expected 400, got ${res.status}`).toBe(400);
      }
    });

    it("rejects self-delete with 400 and preserves account", async () => {
      const res = await request(app)
        .delete(`/api/users/${adminUser.id}`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("امکان حذف حساب کاربری خودتان وجود ندارد");

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, adminUser.id));
      expect(row!.deletedAt).toBeNull();
    });

    it("allows مدیر فروش to remove another مدیر فروش from the active organization (204)", async () => {
      const manager = await createTestUser("مدیر فروش");
      const peer = await createTestUser("مدیر فروش");
      createdUserIds.push(manager.id, peer.id);

      const res = await request(app)
        .delete(`/api/users/${peer.id}`)
        .set("Authorization", `Bearer ${tokenFor(manager)}`);

      expect(res.status).toBe(204);

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, peer.id));
      expect(row!.deletedAt).toBeNull();
      expect(row!.organizationId).toBeNull();
    });

    it("removes only the active-org membership and preserves a user active in another org", async () => {
      const [otherOrg] = await db
        .insert(organizationsTable)
        .values({ name: uniqueTestUsername("org_other") })
        .returning();
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(target.id);
      await db.insert(userOrganizationsTable).values({
        userId: target.id,
        organizationId: otherOrg!.id,
        role: "rep",
        approvedBy: adminUser.id,
        approvedAt: new Date(),
      });

      const [remainingSession] = await db.insert(refreshTokensTable).values({ userId: target.id,
        organizationId: otherOrg!.id, tokenHash: `other_${crypto.randomBytes(8).toString("hex")}`, expiresAt: new Date(Date.now() + 3600_000),
      }).returning();
      const res = await request(app)
        .delete(`/api/users/${target.id}`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(204);
      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      expect(row!.deletedAt).toBeNull();
      const memberships = await db
        .select()
        .from(userOrganizationsTable)
        .where(eq(userOrganizationsTable.userId, target.id));
      expect(memberships).toHaveLength(1);
      expect(memberships[0]!.organizationId).toBe(otherOrg!.id);
      expect(row!.organizationId).toBeNull();
      const [remaining] = await db.select().from(refreshTokensTable).where(eq(refreshTokensTable.id, remainingSession!.id));
      expect(remaining!.revokedAt).toBeNull();
      await db.delete(refreshTokensTable).where(eq(refreshTokensTable.id, remainingSession!.id));
      await db.delete(userOrganizationsTable).where(eq(userOrganizationsTable.userId, target.id));
      await db.delete(organizationsTable).where(eq(organizationsTable.id, otherOrg!.id));
    });

    it("returns 403 when مدیر فروش tries to delete مدیر عامل", async () => {
      const manager = await createTestUser("مدیر فروش");
      const ceo = await createTestUser("مدیر عامل");
      createdUserIds.push(manager.id, ceo.id);

      const res = await request(app)
        .delete(`/api/users/${ceo.id}`)
        .set("Authorization", `Bearer ${tokenFor(manager)}`);

      expect(res.status).toBe(403);

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, ceo.id));
      expect(row!.deletedAt).toBeNull();
    });

    it("preserves the personal account after its last membership is removed and logs USER_DELETE", async () => {
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(target.id);

      const [orgSession, personalSession] = await db.insert(refreshTokensTable).values([
        { userId: target.id, tokenHash: `org_${crypto.randomBytes(8).toString("hex")}`, organizationId: target.organizationId, expiresAt: new Date(Date.now() + 3600_000) },
        { userId: target.id, tokenHash: `personal_${crypto.randomBytes(8).toString("hex")}`, organizationId: null, expiresAt: new Date(Date.now() + 3600_000) },
      ]).returning();
      const delRes = await request(app)
        .delete(`/api/users/${target.id}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(delRes.status).toBe(204);

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      expect(row!.deletedAt).toBeNull();
      expect(row!.organizationId).toBeNull();
      expect(row!.password).toBe(target.password);
      expect(row!.role).toBe(target.role);
      const [revoked] = await db.select().from(refreshTokensTable).where(eq(refreshTokensTable.id, orgSession!.id));
      const [personal] = await db.select().from(refreshTokensTable).where(eq(refreshTokensTable.id, personalSession!.id));
      expect(revoked!.revokedAt).not.toBeNull();
      expect(personal!.revokedAt).toBeNull();
      const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${tokenFor(target)}`);
      expect(me.status).toBe(200);
      expect(me.body.organization).toBeNull();

      const [audit] = await db
        .select()
        .from(auditLogsTable)
        .where(and(eq(auditLogsTable.entity, "user"), eq(auditLogsTable.entityId, String(target.id))))
        .orderBy(desc(auditLogsTable.id));
      expect(audit!.action).toBe("USER_DELETE");
      expect(audit!.userId).toBe(adminUser.id);

      const [membership] = await db
        .select()
        .from(userOrganizationsTable)
        .where(eq(userOrganizationsTable.userId, target.id));
      expect(membership).toBeUndefined();
    });
  });

  describe("Transaction Rollback on logAudit Failure", () => {
    it("rolls back POST /api/users when logAudit rejects (500 and 0 rows inserted)", async () => {
      const username = uniqueTestUsername("test_rb_post");
      createdUsernames.push(username);
      vi.spyOn(auditModule, "logAudit").mockRejectedValueOnce(new Error("audit failure"));

      const res = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          username,
          password: "StrongPassword123!",
          name: "برگشت تراکنش",
          role: "نماینده فروش",
        });

      expect(res.status).toBe(500);
      const rows = await db.select().from(usersTable).where(eq(usersTable.username, username));
      expect(rows).toHaveLength(0);
    });

    it("rolls back ordinary working-field PATCH when logAudit rejects", async () => {
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(target.id);
      const [activeToken] = await db
        .insert(refreshTokensTable)
        .values({
          userId: target.id,
          tokenHash: `rb_${crypto.randomBytes(8).toString("hex")}`,
          expiresAt: new Date(Date.now() + 3600_000),
          revokedAt: null,
        })
        .returning();

      vi.spyOn(auditModule, "logAudit").mockRejectedValueOnce(new Error("audit failure"));

      const res = await request(app)
        .patch(`/api/users/${target.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "تغییر ناموفق" });

      expect(res.status).toBe(500);

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      expect(row!.name).toBe(target.name);
      expect(row!.password).toBe(target.password);

      const [rt] = await db
        .select()
        .from(refreshTokensTable)
        .where(eq(refreshTokensTable.id, activeToken!.id));
      expect(rt!.revokedAt).toBeNull();
    });

    it("rolls back DELETE /api/users/:id when logAudit rejects", async () => {
      const target = await createTestUser("نماینده فروش");
      createdUserIds.push(target.id);
      vi.spyOn(auditModule, "logAudit").mockRejectedValueOnce(new Error("audit failure"));

      const res = await request(app)
        .delete(`/api/users/${target.id}`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(500);

      const [row] = await db.select().from(usersTable).where(eq(usersTable.id, target.id));
      expect(row!.deletedAt).toBeNull();
    });
  });
});
