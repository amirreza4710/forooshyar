import rateLimit, { ipKeyGenerator } from "express-rate-limit";

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    // ipKeyGenerator normalises an IPv6 address to its /64 subnet. Raw req.ip would
    // let one IPv6 client bypass the limit by rotating through its own subnet.
    return ipKeyGenerator(req.ip ?? "unknown") + '_' + (req.body.username || '');
  },
  handler: (req, res, _next, options) => {
    req.log?.warn({ ip: req.ip, username: req.body.username }, "Rate limit exceeded for login");
    res.status(429).json(options.message);
  },
  message: { error: "Too many login attempts, please try again after 15 minutes" }
});

import { Router } from "express";
import bcrypt from "bcryptjs";
import { db, usersTable, refreshTokensTable, organizationsTable } from "@workspace/db";
import crypto from "crypto";
import { promisify } from "util";

const randomBytesAsync = promisify(crypto.randomBytes);
import { eq, and, isNull } from "drizzle-orm";
import { signToken, requireAuth } from "../lib/auth";
import { LoginBody, RefreshBody, ChangePasswordBody, PasswordSchema, SwitchOrganizationBody } from "@workspace/api-zod";
import type { JwtPayload } from "../lib/auth";
import type { Request } from "express";
import { logAudit } from "../lib/audit";
import {
  getApprovedMembership,
  getFirstApprovedOrgId,
  listUserOrganizations,
} from "../lib/organizations";

const router = Router();

function serializeAuthUser(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    assignedZone: user.assignedZone ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

async function loadActiveOrganization(
  orgId: number | null | undefined,
  executor: Pick<typeof db, "select"> = db,
): Promise<{ id: number; name: string; logoUrl: string | null } | null> {
  if (!orgId) return null;
  const [org] = (await executor
    .select({ id: organizationsTable.id, name: organizationsTable.name, logoUrl: organizationsTable.logoUrl })
    .from(organizationsTable)
    .where(eq(organizationsTable.id, orgId))) ?? [];
  return org ? { id: org.id, name: org.name, logoUrl: org.logoUrl ?? null } : null;
}

router.post("/auth/login", loginLimiter, async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }
  const { username, password } = parsed.data;
  const [user] = await db.select().from(usersTable)
    .where(and(eq(usersTable.username, username), isNull(usersTable.deletedAt)));
  if (!user) {
    req.log?.warn({ ip: req.ip, username, reason: "User not found or deleted" }, "Failed login attempt");
    await logAudit(db, {
      userId: null,
      organizationId: null,
      actorName: username,
      action: "LOGIN_FAILURE",
      entity: "auth",
      entityId: null,
      details: { reason: "User not found or deleted" },
      ipAddress: req.ip,
    });
    res.status(401).json({ error: "نام کاربری یا رمز عبور اشتباه است" });
    return;
  }
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    req.log?.warn({ ip: req.ip, username, reason: "Invalid password" }, "Failed login attempt");
    await logAudit(db, {
      userId: user.id,
      organizationId: user.organizationId ?? null,
      actorName: user.name,
      action: "LOGIN_FAILURE",
      entity: "auth",
      entityId: String(user.id),
      details: { reason: "Invalid password" },
      ipAddress: req.ip,
    });
    res.status(401).json({ error: "نام کاربری یا رمز عبور اشتباه است" });
    return;
  }
  // Authenticate first, then issue under the membership lifecycle user lock.
  // A user without an approved organization has a valid personal session.
  const rawRefreshToken = (await randomBytesAsync(40)).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
  const expiresAt = new Date(); expiresAt.setDate(expiresAt.getDate() + 7);
  const session = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(usersTable)
      .where(and(eq(usersTable.id, user.id), isNull(usersTable.deletedAt))).for("update");
    if (!current || current.password !== user.password) return null;
    const orgId = await getFirstApprovedOrgId(tx, current.id);
    await tx.insert(refreshTokensTable).values({ userId: current.id, tokenHash, expiresAt, organizationId: orgId });
    await logAudit(tx, { userId: current.id, organizationId: orgId, actorName: current.name,
      action: "LOGIN_SUCCESS", entity: "auth", entityId: String(current.id), details: {}, ipAddress: req.ip });
    return { current, orgId, organization: await loadActiveOrganization(orgId, tx) };
  });
  if (!session) { res.status(401).json({ error: "نام کاربری یا رمز عبور اشتباه است" }); return; }
  const token = signToken({ id: session.current.id, username: session.current.username, name: session.current.name,
    role: session.current.role, ...(session.orgId !== null ? { orgId: session.orgId } : {}) });
  res.json({ token, refreshToken: rawRefreshToken, user: serializeAuthUser(session.current), organization: session.organization });
});

router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  const user = (req as Request & { user: JwtPayload }).user;
  const [dbUser] = await db.select().from(usersTable)
    .where(and(eq(usersTable.id, user.id), isNull(usersTable.deletedAt)));
  if (!dbUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  // An old signed org claim is not proof of current membership; no implicit switch.
  const orgId = user.orgId && await getApprovedMembership(db, user.id, user.orgId) ? user.orgId : null;
  const organization = await loadActiveOrganization(orgId);
  res.json({ ...serializeAuthUser(dbUser), organization });
});

/** سازمان‌های تاییدشده کاربر جاری — برای سوئیچر سازمان در فرانت‌اند. */
router.get("/auth/my-orgs", requireAuth, async (req, res): Promise<void> => {
  const user = (req as Request & { user: JwtPayload }).user;
  const orgs = await listUserOrganizations(db, user.id, user.orgId ?? null);
  res.json(orgs);
});

/**
 * تعویض سازمان فعال: فقط عضویت تاییدشده قابل انتخاب است. JWT تازه با
 * orgId جدید صادر می‌شود؛ اگر refreshToken هم فرستاده شده باشد، rotate
 * می‌شود تا refresh بعدی هم همان سازمان را حفظ کند.
 */
router.post("/auth/switch-org", requireAuth, async (req, res): Promise<void> => {
  const parsed = SwitchOrganizationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const user = (req as Request & { user: JwtPayload }).user;
  const organizationId = parsed.data.organizationId;

  const switched = await db.transaction(async (tx) => {
    const [dbUser] = await tx.select().from(usersTable)
      .where(and(eq(usersTable.id, user.id), isNull(usersTable.deletedAt))).for("update");
    if (!dbUser) return { status: 404 as const };
    if (!(await getApprovedMembership(tx, user.id, organizationId))) return { status: 403 as const };
    const organization = await loadActiveOrganization(organizationId, tx);
    if (!organization) return { status: 404 as const };
    let refreshToken: string | undefined;
    if (parsed.data.refreshToken) {
      const oldHash = crypto.createHash('sha256').update(parsed.data.refreshToken).digest('hex');
      const [record] = await tx.select().from(refreshTokensTable).where(eq(refreshTokensTable.tokenHash, oldHash));
      if (record && !record.revokedAt && record.expiresAt >= new Date() && record.userId === user.id) {
        await tx.update(refreshTokensTable).set({ revokedAt: new Date() }).where(eq(refreshTokensTable.id, record.id));
        refreshToken = (await randomBytesAsync(40)).toString('hex');
        const newHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
        const expiresAt = new Date(); expiresAt.setDate(expiresAt.getDate() + 7);
        await tx.insert(refreshTokensTable).values({ userId: user.id, tokenHash: newHash, expiresAt, organizationId });
      }
    }
    await logAudit(tx, { userId: user.id, organizationId, actorName: dbUser.name, action: "ORG_SWITCH",
      entity: "organization", entityId: String(organizationId), details: {}, ipAddress: req.ip });
    return { status: 200 as const, dbUser, organization, refreshToken };
  });
  if (switched.status !== 200) {
    res.status(switched.status).json({ error: switched.status === 403
      ? "عضویت تاییدشده‌ای در این سازمان ندارید"
      : "سازمان فعال مجاز نیست" });
    return;
  }
  const token = signToken({ id: switched.dbUser.id, username: switched.dbUser.username, name: switched.dbUser.name,
    role: switched.dbUser.role, orgId: organizationId });
  res.json({ token, ...(switched.refreshToken ? { refreshToken: switched.refreshToken } : {}),
    user: serializeAuthUser(switched.dbUser), organization: switched.organization });
});

router.post("/auth/change-password", requireAuth, async (req, res): Promise<void> => {
  const parsed = ChangePasswordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const pwParsed = PasswordSchema.safeParse(parsed.data.newPassword);
  if (!pwParsed.success) {
    res.status(400).json({ error: pwParsed.error.issues[0]?.message || "Invalid new password" });
    return;
  }

  const currentUser = (req as Request & { user: JwtPayload }).user;
  const [dbUser] = await db
    .select()
    .from(usersTable)
    .where(and(eq(usersTable.id, currentUser.id), isNull(usersTable.deletedAt)));

  if (!dbUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const auditOrgId = currentUser.orgId && await getApprovedMembership(db, dbUser.id, currentUser.orgId) ? currentUser.orgId : null;
  const valid = await bcrypt.compare(parsed.data.currentPassword, dbUser.password);
  if (!valid) {
    await logAudit(db, {
      userId: dbUser.id,
      organizationId: auditOrgId,
      actorName: dbUser.name,
      action: "PASSWORD_CHANGE_FAILURE",
      entity: "auth",
      entityId: String(dbUser.id),
      details: { reason: "Current password incorrect" },
      ipAddress: req.ip,
    });
    res.status(401).json({ error: "رمز عبور فعلی نادرست است" });
    return;
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: "رمز عبور جدید نمی‌تواند با رمز عبور فعلی یکسان باشد" });
    return;
  }

  const hashed = await bcrypt.hash(parsed.data.newPassword, 10);

  await db.transaction(async (tx) => {
    await tx
      .update(usersTable)
      .set({ password: hashed })
      .where(eq(usersTable.id, dbUser.id));

    await tx
      .update(refreshTokensTable)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(refreshTokensTable.userId, dbUser.id),
          isNull(refreshTokensTable.revokedAt)
        )
      );

    await logAudit(tx, {
      userId: dbUser.id,
      organizationId: auditOrgId,
      actorName: dbUser.name,
      action: "PASSWORD_CHANGE",
      entity: "user",
      entityId: String(dbUser.id),
      details: { success: true },
      ipAddress: req.ip,
    });
  });

  res.json({ success: true, message: "رمز عبور با موفقیت تغییر کرد" });
});

router.post("/auth/refresh", async (req, res): Promise<void> => {
  const parsed = RefreshBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }

  const tokenHash = crypto.createHash('sha256').update(parsed.data.refreshToken).digest('hex');

  // The first lookup identifies the lock owner only. Re-read active user,
  // refresh record and membership under the same user lock as removal.
  const [hint] = await db.select({ userId: refreshTokensTable.userId }).from(refreshTokensTable)
    .where(eq(refreshTokensTable.tokenHash, tokenHash));
  if (!hint) { res.status(401).json({ error: "Invalid or expired refresh token" }); return; }
  const renewed = await db.transaction(async (tx) => {
    const [user] = await tx.select().from(usersTable)
      .where(and(eq(usersTable.id, hint.userId), isNull(usersTable.deletedAt))).for("update");
    if (!user) return null;
    const [record] = await tx.select().from(refreshTokensTable).where(eq(refreshTokensTable.tokenHash, tokenHash));
    if (!record || record.userId !== user.id || record.revokedAt || record.expiresAt < new Date()) return null;
    // Personal sessions remain personal. No automatic reassignment after removal.
    const orgId = record.organizationId != null && await getApprovedMembership(tx, user.id, record.organizationId)
      ? record.organizationId : null;
    await tx.update(refreshTokensTable).set({ revokedAt: new Date() }).where(eq(refreshTokensTable.id, record.id));
    const newRawRefreshToken = (await randomBytesAsync(40)).toString('hex');
    const newTokenHash = crypto.createHash('sha256').update(newRawRefreshToken).digest('hex');
    const expiresAt = new Date(); expiresAt.setDate(expiresAt.getDate() + 7);
    await tx.insert(refreshTokensTable).values({ userId: user.id, tokenHash: newTokenHash, expiresAt, organizationId: orgId });
    return { user, orgId, newRawRefreshToken, organization: await loadActiveOrganization(orgId, tx) };
  });
  if (!renewed) { res.status(401).json({ error: "Invalid or expired refresh token" }); return; }
  const token = signToken({ id: renewed.user.id, username: renewed.user.username, name: renewed.user.name,
    role: renewed.user.role, ...(renewed.orgId !== null ? { orgId: renewed.orgId } : {}) });
  res.json({ token, refreshToken: renewed.newRawRefreshToken, user: serializeAuthUser(renewed.user), organization: renewed.organization });
});

router.post("/auth/logout", requireAuth, async (req, res): Promise<void> => {
  const parsed = RefreshBody.safeParse(req.body);
  if (parsed.success) {
    const tokenHash = crypto.createHash('sha256').update(parsed.data.refreshToken).digest('hex');
    await db.update(refreshTokensTable)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokensTable.tokenHash, tokenHash));
  }
  res.json({ status: "ok" });
});

export default router;
