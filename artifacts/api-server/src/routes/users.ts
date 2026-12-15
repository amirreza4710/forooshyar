import { Router, type Request } from "express";
import bcrypt from "bcryptjs";
import { db, usersTable, refreshTokensTable, userOrganizationsTable } from "@workspace/db";
import { eq, and, isNull, isNotNull, inArray } from "drizzle-orm";
import { requireAuth, requireRole, type JwtPayload } from "../lib/auth";
import { requireDevAdmin } from "../lib/dev-admin";
import { requireOrg, type OrgRequest } from "../lib/org-scope";
import { addApprovedMembership, defaultMembershipRole, userInOrg } from "../lib/organizations";
import { CreateUserBody, UpdateUserBody, UpdateUserParams, DeleteUserParams, PasswordSchema } from "@workspace/api-zod";
import { logAudit } from "../lib/audit";
import { ADMIN_ROLES, getRoleLevel, normalizeRole } from "../lib/ledger";

const router = Router();

const PG_INT32_MAX = 2_147_483_647;

function isValidPgIntId(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 1 && n <= PG_INT32_MAX;
}

function isPgUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

function serializeUser(u: typeof usersTable.$inferSelect) {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    phone: u.phone ?? undefined,
    role: u.role,
    assignedZone: u.assignedZone ?? null,
    organizationId: u.organizationId ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

// اعضای سازمان فعال: کاربرانی که عضویت تاییدشده در این سازمان دارند
// (نه فقط organizationId اصلی — کاربر می‌تواند عضو چند سازمان باشد).
async function listOrgMemberUsers(orgId: number) {
  const memberships = await db
    .select({ userId: userOrganizationsTable.userId })
    .from(userOrganizationsTable)
    .where(eq(userOrganizationsTable.organizationId, orgId));
  const ids = memberships.map((m) => m.userId);
  if (ids.length === 0) return [];
  return db
    .select()
    .from(usersTable)
    .where(and(inArray(usersTable.id, ids), isNull(usersTable.deletedAt)));
}

router.get("/users", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const orgId = (req as OrgRequest).orgId;
  const users = await listOrgMemberUsers(orgId);
  res.json(users.map(serializeUser));
});

router.post("/users", requireAuth, requireOrg, requireRole(...ADMIN_ROLES), requireDevAdmin, async (req, res): Promise<void> => {
  const parsed = CreateUserBody.safeParse(req.body);
  if (parsed.success) {
    const pwParsed = PasswordSchema.safeParse(parsed.data.password);
    if (!pwParsed.success) {
      res.status(400).json({ error: pwParsed.error.issues[0]?.message || "Invalid password" });
      return;
    }
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const username = parsed.data.username.trim();
  const name = parsed.data.name.trim();
  const role = parsed.data.role.trim();
  if (!username || !name || !role) {
    res.status(400).json({ error: "نام کاربری، نام و نقش نمی‌توانند خالی باشند" });
    return;
  }

  const admin = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const actorLevel = getRoleLevel(admin.role);
  const targetLevel = getRoleLevel(role);
  if (targetLevel === 99) {
    res.status(400).json({ error: "نقش سازمانی نامعتبر است" });
    return;
  }
  // قانون سلسله‌مراتب (تسهیل‌شده با دستور مهندس جان): هر سطح می‌تواند کاربر
  // هم‌سطح یا پایین‌تر بسازد؛ فقط ساخت سطح بالاتر ممنوع است. ساخت «مدیر عامل»
  // (سطح ۱) همچنان فقط برای مدیر عامل ممکن است — چون روی سیستم زنده هیچ
  // مدیر عاملی نیست، قانون قبلی (منع هم‌سطح) ساخت هر ادمین تازه‌ای را قفل کرده بود.
  if (targetLevel < actorLevel) {
    res.status(403).json({ error: "ایجاد کاربر با سطح سازمانی بالاتر از سطح شما مجاز نیست" });
    return;
  }

  const { password, phone, assignedZone } = parsed.data;
  const existing = await db.select().from(usersTable).where(eq(usersTable.username, username));
  if (existing.length > 0) {
    res.status(400).json({ error: "این نام کاربری قبلاً ثبت شده است" });
    return;
  }

  const hashed = await bcrypt.hash(password, 10);

  let user: typeof usersTable.$inferSelect;
  try {
    user = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(usersTable)
        .values({
          username,
          password: hashed,
          name,
          phone: phone?.trim() || null,
          role,
          assignedZone: assignedZone?.trim() || null,
          organizationId: orgId,
        })
        .returning();
      // کاربر تازه در همان سازمان فعال، عضو تاییدشده می‌شود
      // (مدیر سازمان او را ساخته = تایید مدیر سازمان).
      await addApprovedMembership(tx, {
        userId: created!.id,
        organizationId: orgId,
        role: defaultMembershipRole(role),
        approvedBy: admin.id,
      });
      await logAudit(tx, {
        userId: admin.id,
        organizationId: orgId,
        actorName: admin.name,
        action: "USER_CREATE",
        entity: "user",
        entityId: String(created!.id),
        details: { username: created!.username, role: created!.role, name: created!.name, phone: created!.phone, assignedZone: created!.assignedZone },
        ipAddress: req.ip,
      });
      return created!;
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      res.status(400).json({ error: "این نام کاربری قبلاً ثبت شده است" });
      return;
    }
    throw err;
  }

  res.status(201).json(serializeUser(user));
});

router.patch("/users/:id", requireAuth, requireOrg, requireRole(...ADMIN_ROLES), async (req, res): Promise<void> => {
  const params = UpdateUserParams.safeParse({ id: req.params.id });
  if (!params.success || !isValidPgIntId(params.data.id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const body = UpdateUserBody.safeParse(req.body);
  if (body.success && body.data.password !== undefined && body.data.password !== null) {
    const pwParsed = PasswordSchema.safeParse(body.data.password);
    if (!pwParsed.success) {
      res.status(400).json({ error: pwParsed.error.issues[0]?.message || "Invalid password" });
      return;
    }
  }
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const admin = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const updates: Record<string, unknown> = {};
  if (body.data.name !== undefined) {
    const trimmedName = body.data.name.trim();
    if (!trimmedName) {
      res.status(400).json({ error: "نام نمی‌تواند خالی باشد" });
      return;
    }
    updates.name = trimmedName;
  }
  if (body.data.phone !== undefined) updates.phone = body.data.phone.trim() || null;
  if (body.data.role !== undefined) {
    const trimmedRole = body.data.role.trim();
    if (!trimmedRole) {
      res.status(400).json({ error: "نقش نمی‌تواند خالی باشد" });
      return;
    }
    if (getRoleLevel(trimmedRole) === 99) {
      res.status(400).json({ error: "نقش سازمانی نامعتبر است" });
      return;
    }
    if (params.data.id === admin.id && normalizeRole(trimmedRole) !== normalizeRole(admin.role)) {
      res.status(403).json({ error: "امکان تغییر نقش حساب کاربری خودتان وجود ندارد" });
      return;
    }
    updates.role = trimmedRole;
  }
  if (body.data.assignedZone !== undefined) updates.assignedZone = body.data.assignedZone?.trim() || null;
  if (body.data.password) updates.password = await bcrypt.hash(body.data.password, 10);

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "هیچ فیلدی برای به‌روزرسانی ارسال نشده است" });
    return;
  }

  const user = await db.transaction(async (tx) => {
    const [existingTarget] = await tx
      .select()
      .from(usersTable)
      .where(and(eq(usersTable.id, params.data.id), isNull(usersTable.deletedAt)));
    if (!existingTarget) return null;
    // هدف باید عضو همین سازمان باشد (نه فقط سازمان اصلی او)
    if (!(await userInOrg(tx, existingTarget.id, orgId))) return null;

    const actorLevel = getRoleLevel(admin.role);
    if (getRoleLevel(existingTarget.role) < actorLevel) {
      throw Object.assign(
        new Error("امکان ویرایش کاربر با سطح سازمانی بالاتر از سطح شما وجود ندارد"),
        { status: 403 },
      );
    }
    if (body.data.role !== undefined) {
      const incomingLevel = getRoleLevel(String(updates.role));
      if (incomingLevel < actorLevel) {
        throw Object.assign(
          new Error("امکان ارتقای نقش کاربر به سطحی بالاتر از سطح شما وجود ندارد"),
          { status: 403 },
        );
      }
    }

    // توجه: فیلتر سازمان اینجا همان userInOrg بالای تراکنش است؛
    // organizationId جدول users فقط سازمان اصلی کاربر است و عضو چندسازمانی
    // ممکن است سازمان اصلی‌اش جای دیگری باشد.
    const [updated] = await tx.update(usersTable).set(updates)
      .where(and(eq(usersTable.id, params.data.id), isNull(usersTable.deletedAt)))
      .returning();
    if (!updated) return null;

    if (body.data.password) {
      await tx
        .update(refreshTokensTable)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(refreshTokensTable.userId, updated.id),
            isNull(refreshTokensTable.revokedAt)
          )
        );
    }

    await logAudit(tx, {
      userId: admin.id,
      organizationId: orgId,
      actorName: admin.name,
      action: "USER_UPDATE",
      entity: "user",
      entityId: String(updated.id),
      details: {
        updatedFields: Object.keys(updates).filter(k => k !== "password"),
        passwordChanged: Boolean(body.data.password),
      },
      ipAddress: req.ip,
    });
    return updated;
  });

  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(serializeUser(user));
});

router.delete("/users/:id", requireAuth, requireOrg, requireRole(...ADMIN_ROLES), async (req, res): Promise<void> => {
  const params = DeleteUserParams.safeParse({ id: req.params.id });
  if (!params.success || !isValidPgIntId(params.data.id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const admin = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  if (params.data.id === admin.id) {
    res.status(400).json({ error: "امکان حذف حساب کاربری خودتان وجود ندارد" });
    return;
  }

  // فقط عضویت سازمان فعال حذف می‌شود؛ حساب سراسری کاربر فقط وقتی غیرفعال
  // می‌شود که دیگر هیچ عضویت تاییدشده‌ای در سازمان دیگری نداشته باشد.
  const user = await db.transaction(async (tx) => {
    const [existingTarget] = await tx
      .select()
      .from(usersTable)
      .where(and(eq(usersTable.id, params.data.id), isNull(usersTable.deletedAt)));
    if (!existingTarget) return null;
    // هدف باید عضو همین سازمان باشد (نه فقط سازمان اصلی او)
    if (!(await userInOrg(tx, existingTarget.id, orgId))) return null;

    const actorLevel = getRoleLevel(admin.role);
    if (getRoleLevel(existingTarget.role) < actorLevel) {
      throw Object.assign(
        new Error("امکان حذف کاربر با سطح سازمانی بالاتر از سطح شما وجود ندارد"),
        { status: 403 },
      );
    }

    const [membership] = await tx
      .delete(userOrganizationsTable)
      .where(
        and(
          eq(userOrganizationsTable.userId, params.data.id),
          eq(userOrganizationsTable.organizationId, orgId),
        ),
      )
      .returning({ id: userOrganizationsTable.id });
    if (!membership) return null;

    const remainingMemberships = await tx
      .select({ id: userOrganizationsTable.id })
      .from(userOrganizationsTable)
      .where(
        and(
          eq(userOrganizationsTable.userId, params.data.id),
          isNotNull(userOrganizationsTable.approvedAt),
        ),
      );
    const [deleted] = remainingMemberships.length === 0
      ? await tx.update(usersTable).set({ deletedAt: new Date() })
          .where(and(eq(usersTable.id, params.data.id), isNull(usersTable.deletedAt)))
          .returning()
      : [existingTarget];

    await logAudit(tx, {
      userId: admin.id,
      organizationId: orgId,
      actorName: admin.name,
      action: "USER_DELETE",
      entity: "user",
      entityId: String(deleted.id),
      details: { username: deleted.username, organizationId: orgId, membershipId: membership.id },
      ipAddress: req.ip,
    });
    return deleted;
  });

  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.status(204).send();
});

export default router;
