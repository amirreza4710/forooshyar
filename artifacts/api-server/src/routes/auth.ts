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
): Promise<{ id: number; name: string; logoUrl: string | null } | null> {
  if (!orgId) return null;
  const [org] = (await db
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
  // سازمان فعال: اولین عضویت تاییدشده (قدیمی‌ترین). کاربر بدون عضویت
  // تاییدشده هنوز وارد می‌شود ولی توکنش orgId ندارد و روت‌های مستأجر
  // او را با 403 رد می‌کنند تا مدیر سازمان او را عضو کند.
  let orgId: number | null = null;
  try {
    orgId = await getFirstApprovedOrgId(db, user.id);
  } catch {
    orgId = null;
  }
  const token = signToken({
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    ...(orgId !== null ? { orgId } : {}),
  });

  const buf = await randomBytesAsync(40);
  const rawRefreshToken = buf.toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  await db.transaction(async (tx) => {
    await tx.insert(refreshTokensTable).values({
      userId: user.id,
      tokenHash,
      expiresAt,
      organizationId: orgId,
    });

    await logAudit(tx, {
      userId: user.id,
      organizationId: orgId,
      actorName: user.name,
      action: "LOGIN_SUCCESS",
      entity: "auth",
      entityId: String(user.id),
      details: { username: user.username },
      ipAddress: req.ip,
    });
  });

  req.log?.info({ ip: req.ip, username, userId: user.id }, "Successful login");
  const organization = await loadActiveOrganization(orgId);
  res.json({ token, refreshToken: rawRefreshToken, user: serializeAuthUser(user), organization });
});

router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  const user = (req as Request & { user: JwtPayload }).user;
  const [dbUser] = await db.select().from(usersTable)
    .where(and(eq(usersTable.id, user.id), isNull(usersTable.deletedAt)));
  if (!dbUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  // توکن قدیمی بدون orgId: سازمان فعال را از عضویت‌ها حل می‌کنیم.
  const orgId = user.orgId ?? (await getFirstApprovedOrgId(db, user.id).catch(() => null));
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

  const membership = await getApprovedMembership(db, user.id, organizationId);
  if (!membership) {
    res.status(403).json({ error: "عضویت تاییدشده‌ای در این سازمان ندارید" });
    return;
  }
  const organization = await loadActiveOrganization(organizationId);
  if (!organization) {
    res.status(404).json({ error: "سازمان مورد نظر یافت نشد" });
    return;
  }
  const [dbUser] = await db.select().from(usersTable)
    .where(and(eq(usersTable.id, user.id), isNull(usersTable.deletedAt)));
  if (!dbUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const token = signToken({
    id: dbUser.id,
    username: dbUser.username,
    name: dbUser.name,
    role: dbUser.role,
    orgId: organizationId,
  });

  let refreshToken: string | undefined;
  if (parsed.data.refreshToken) {
    const oldHash = crypto.createHash('sha256').update(parsed.data.refreshToken).digest('hex');
    const [record] = await db.select().from(refreshTokensTable)
      .where(eq(refreshTokensTable.tokenHash, oldHash));
    if (record && !record.revokedAt && record.expiresAt >= new Date() && record.userId === user.id) {
      await db.update(refreshTokensTable)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokensTable.id, record.id));
      const buf = await randomBytesAsync(40);
      refreshToken = buf.toString('hex');
      const newHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);
      await db.insert(refreshTokensTable).values({
        userId: user.id,
        tokenHash: newHash,
        expiresAt,
        organizationId,
      });
    }
  }

  await logAudit(db, {
    userId: user.id,
    organizationId: organizationId,
    actorName: user.name,
    action: "ORG_SWITCH",
    entity: "organization",
    entityId: String(organizationId),
    details: { organizationName: organization.name },
    ipAddress: req.ip,
  });

  res.json({
    token,
    ...(refreshToken ? { refreshToken } : {}),
    user: serializeAuthUser(dbUser),
    organization,
  });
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

  const valid = await bcrypt.compare(parsed.data.currentPassword, dbUser.password);
  if (!valid) {
    await logAudit(db, {
      userId: dbUser.id,
      organizationId: dbUser.organizationId ?? currentUser.orgId ?? null,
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
      organizationId: dbUser.organizationId ?? currentUser.orgId ?? null,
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

  const [record] = await db.select().from(refreshTokensTable)
    .where(eq(refreshTokensTable.tokenHash, tokenHash));

  if (!record || record.revokedAt || record.expiresAt < new Date()) {
    res.status(401).json({ error: "Invalid or expired refresh token" });
    return;
  }

  const [user] = await db.select().from(usersTable)
    .where(and(eq(usersTable.id, record.userId), isNull(usersTable.deletedAt)));

  if (!user) {
    res.status(401).json({ error: "User not found or deleted" });
    return;
  }

  // Revoke old token
  await db.update(refreshTokensTable)
    .set({ revokedAt: new Date() })
    .where(eq(refreshTokensTable.id, record.id));

  // سازمان فعال از رکورد refresh خوانده می‌شود تا refresh باعث سوئیچ
  // ناخواسته سازمان نشود؛ اگر عضویت لغو شده بود، به اولین عضویت تاییدشده برمی‌گردیم.
  let orgId: number | null = record.organizationId ?? null;
  if (orgId !== null) {
    const stillMember = await getApprovedMembership(db, user.id, orgId).catch(() => null);
    if (!stillMember) orgId = await getFirstApprovedOrgId(db, user.id).catch(() => null);
  } else {
    orgId = await getFirstApprovedOrgId(db, user.id).catch(() => null);
  }

  // Issue new tokens
  const token = signToken({
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    ...(orgId !== null ? { orgId } : {}),
  });
  const buf2 = await randomBytesAsync(40);
  const newRawRefreshToken = buf2.toString('hex');
  const newTokenHash = crypto.createHash('sha256').update(newRawRefreshToken).digest('hex');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  await db.insert(refreshTokensTable).values({
    userId: user.id,
    tokenHash: newTokenHash,
    expiresAt,
    organizationId: orgId,
  });

  const organization = await loadActiveOrganization(orgId);
  res.json({ token, refreshToken: newRawRefreshToken, user: serializeAuthUser(user), organization });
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
