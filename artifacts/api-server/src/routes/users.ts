import { Router, type Request } from "express";
import bcrypt from "bcryptjs";
import { db, usersTable, userOrganizationsTable, refreshTokensTable } from "@workspace/db";
import { eq, and, isNull, isNotNull, inArray, ne, exists, notExists } from "drizzle-orm";
import { requireAuth, requireRole, type JwtPayload } from "../lib/auth";
import { requireDevAdmin } from "../lib/dev-admin";
import { requireOrg, type OrgRequest } from "../lib/org-scope";
import { addApprovedMembership, countApprovedMemberships, defaultMembershipRole, getApprovedMembership, userInOrg } from "../lib/organizations";
import { CreateUserBody, UpdateUserBody, UpdateUserParams, DeleteUserParams, PasswordSchema } from "@workspace/api-zod";
import { logAudit } from "../lib/audit";
import { closeOrgMemberClients } from "../lib/notifications";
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

type DirectoryUser = Pick<typeof usersTable.$inferSelect, "id" | "name" | "role" | "assignedZone">;

function serializeDirectoryUser(u: DirectoryUser) {
  return { id: u.id, name: u.name, role: u.role, assignedZone: u.assignedZone ?? null };
}

// A global working-zone value is not an organization-scoped attribute. It is
// available only in approved, single-organization management; absent and
// unavailable use the same null representation.
function isDirectoryManager(actor: JwtPayload, membershipRole: string) {
  return membershipRole === "manager" && ADMIN_ROLES.some(role => normalizeRole(role) === normalizeRole(actor.role));
}

async function listOrgMemberUsers(orgId: number, actor: JwtPayload, membershipRole: string) {
  const memberships = await db
    .select({ userId: userOrganizationsTable.userId })
    .from(userOrganizationsTable)
    .where(and(eq(userOrganizationsTable.organizationId, orgId), isNotNull(userOrganizationsTable.approvedAt)));
  const ids = memberships.map(m => m.userId);
  if (ids.length === 0) return [];
  const members = await db.select({ id: usersTable.id, name: usersTable.name, role: usersTable.role })
    .from(usersTable)
    .where(and(inArray(usersTable.id, ids), isNull(usersTable.deletedAt)));
  const zones = new Map<number, string | null>();
  if (isDirectoryManager(actor, membershipRole)) {
    const eligibleIds = members.filter(member => getRoleLevel(member.role) < 99 && getRoleLevel(member.role) >= getRoleLevel(actor.role)).map(member => member.id);
    if (eligibleIds.length > 0) {
      const rows = await db.select({ id: usersTable.id, assignedZone: usersTable.assignedZone })
        .from(usersTable)
        .where(and(inArray(usersTable.id, eligibleIds), isNull(usersTable.deletedAt),
          exists(db.select({ id: userOrganizationsTable.id }).from(userOrganizationsTable)
            .where(and(eq(userOrganizationsTable.userId, usersTable.id), eq(userOrganizationsTable.organizationId, orgId), isNotNull(userOrganizationsTable.approvedAt)))),
          notExists(db.select({ id: userOrganizationsTable.id }).from(userOrganizationsTable)
            .where(and(eq(userOrganizationsTable.userId, usersTable.id), ne(userOrganizationsTable.organizationId, orgId), isNotNull(userOrganizationsTable.approvedAt))))));
      for (const row of rows) zones.set(row.id, row.assignedZone);
    }
  }
  return members.map(member => serializeDirectoryUser({ ...member, assignedZone: zones.get(member.id) ?? null }));
}

router.get("/users", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const { orgId, user } = req as OrgRequest;
  const membership = await getApprovedMembership(db, user.id, orgId);
  if (!membership) {
    res.status(403).json({ error: "دسترسی به فهرست کاری مجاز نیست" });
    return;
  }
  res.json(await listOrgMemberUsers(orgId, user, membership.role));
});

router.post("/users", requireAuth, requireOrg, requireRole(...ADMIN_ROLES), requireDevAdmin, async (req, res): Promise<void> => {
  // Initial developer-approved account provisioning is distinct from editing
  // an existing account. Private phone data must not be provisioned by a manager.
  if (req.body && typeof req.body === "object" && Object.hasOwn(req.body, "phone")) {
    res.status(403).json({ error: "شماره تماس جزو اطلاعات خصوصی حساب است" });
    return;
  }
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

  const actorMembership = await getApprovedMembership(db, admin.id, orgId);
  const { password, assignedZone } = parsed.data;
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
        details: { role: created!.role, initialProvisioning: true },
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

  res.status(201).json(serializeDirectoryUser({ ...user,
    assignedZone: actorMembership && isDirectoryManager(admin, actorMembership.role) ? user.assignedZone : null,
  }));
});

router.patch("/users/:id", requireAuth, requireOrg, requireRole(...ADMIN_ROLES), async (req, res): Promise<void> => {
  const params = UpdateUserParams.safeParse({ id: req.params.id });
  if (!params.success || !isValidPgIntId(params.data.id)) { res.status(400).json({ error: "Invalid id" }); return; }
  // The account owner changes their password via /auth/change-password.
  // Ordinary organization management never changes private account data.
  if (req.body && typeof req.body === "object" && ["password", "phone", "username"].some(key => Object.hasOwn(req.body, key))) {
    res.status(403).json({ error: "تغییر اطلاعات خصوصی حساب در مدیریت سازمان مجاز نیست" });
    return;
  }
  const body = UpdateUserBody.safeParse(req.body);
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

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "هیچ فیلدی برای به‌روزرسانی ارسال نشده است" });
    return;
  }

  const user = await db.transaction(async (tx) => {
    const [existingTarget] = await tx
      .select()
      .from(usersTable)
      .where(and(eq(usersTable.id, params.data.id), isNull(usersTable.deletedAt)))
      .for("update");
    if (!existingTarget) return null;
    // هدف باید عضو همین سازمان باشد (نه فقط سازمان اصلی او)
    if (!(await userInOrg(tx, existingTarget.id, orgId))) return null;
    const actorMembership = await getApprovedMembership(tx, admin.id, orgId);
    if (!actorMembership || !isDirectoryManager(admin, actorMembership.role)) {
      throw Object.assign(new Error("ویرایش مشخصات کاری در این بخش مجاز نیست"), { status: 403 });
    }

    // These working fields are still account-wide columns. Without a scoped
    // schema, do not edit them for an account approved in more than one org.
    if (await countApprovedMemberships(tx, existingTarget.id) !== 1) {
      throw Object.assign(new Error("ویرایش مشخصات کاری در این بخش مجاز نیست"), { status: 403 });
    }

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

    await logAudit(tx, {
      userId: admin.id,
      organizationId: orgId,
      actorName: admin.name,
      action: "USER_UPDATE",
      entity: "user",
      entityId: String(updated.id),
      details: {
        updatedFields: Object.keys(updates),
      },
      ipAddress: req.ip,
    });
    return updated;
  });

  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(serializeDirectoryUser(user));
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

  // Membership removal never deletes or disables the personal account.
  const user = await db.transaction(async (tx) => {
    // Same target-user lock as membership addition and session issuance/rotation.
    const [existingTarget] = await tx.select().from(usersTable)
      .where(and(eq(usersTable.id, params.data.id), isNull(usersTable.deletedAt))).for("update");
    if (!existingTarget || !(await userInOrg(tx, existingTarget.id, orgId))) return null;
    const actorMembership = await getApprovedMembership(tx, admin.id, orgId);
    if (!actorMembership || !isDirectoryManager(admin, actorMembership.role)) {
      throw Object.assign(new Error("مدیریت عضویت در این بخش مجاز نیست"), { status: 403 });
    }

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
          isNotNull(userOrganizationsTable.approvedAt),
        ),
      )
      .returning({ id: userOrganizationsTable.id });
    if (!membership) return null;

    // Revoke only refresh credentials bound to the removed organization.
    // Personal and other authorized organization sessions remain untouched.
    await tx.update(refreshTokensTable).set({ revokedAt: new Date() })
      .where(and(eq(refreshTokensTable.userId, existingTarget.id), eq(refreshTokensTable.organizationId, orgId), isNull(refreshTokensTable.revokedAt)));
    if (existingTarget.organizationId === orgId) {
      await tx.update(usersTable).set({ organizationId: null })
        .where(and(eq(usersTable.id, existingTarget.id), eq(usersTable.organizationId, orgId)));
    }

    await logAudit(tx, {
      userId: admin.id,
      organizationId: orgId,
      actorName: admin.name,
      action: "USER_DELETE",
      entity: "user",
      entityId: String(existingTarget.id),
      details: { organizationId: orgId, membershipId: membership.id, operation: "MEMBERSHIP_REMOVE" },
      ipAddress: req.ip,
    });
    return existingTarget;
  });

  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  closeOrgMemberClients(user.id, orgId); // only after commit
  res.status(204).send();
});

export default router;
