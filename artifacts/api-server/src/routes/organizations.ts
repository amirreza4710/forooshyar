import { Router, type Request } from "express";
import { db, usersTable, userOrganizationsTable } from "@workspace/db";
import { and, eq, isNull } from "drizzle-orm";
import { requireAuth, type JwtPayload } from "../lib/auth";
import { requireOrg, getOrgId } from "../lib/org-scope";
import { CreateOrganizationBody, AddOrganizationMemberBody } from "@workspace/api-zod";
import { logAudit } from "../lib/audit";
import {
  addApprovedMembership,
  createOrganizationWithOwner,
  getApprovedMembership,
  planLimitError,
} from "../lib/organizations";

const router = Router();

function serializeOrganization(o: {
  id: number;
  name: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  economicId: string | null;
  footerText: string | null;
  signatureText: string | null;
  invoicePrefix: string | null;
  createdAt: Date;
}) {
  return {
    id: o.id,
    name: o.name,
    logoUrl: o.logoUrl,
    address: o.address,
    phone: o.phone,
    economicId: o.economicId,
    footerText: o.footerText,
    signatureText: o.signatureText,
    invoicePrefix: o.invoicePrefix,
    createdAt: o.createdAt.toISOString(),
  };
}

/**
 * ساخت سازمان تازه؛ سازنده مدیر تاییدشده آن می‌شود. سقف پلن پایه
 * (۲ سازمان برای هر کاربر) اینجا هم اعمال می‌شود.
 */
router.post("/organizations", requireAuth, async (req, res): Promise<void> => {
  const parsed = CreateOrganizationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const user = (req as Request & { user: JwtPayload }).user;
  try {
    const org = await db.transaction(async (tx) => {
      const created = await createOrganizationWithOwner(tx, {
        name: parsed.data.name,
        ownerUserId: user.id,
        logoUrl: parsed.data.logoUrl ?? null,
        address: parsed.data.address ?? null,
        phone: parsed.data.phone ?? null,
        economicId: parsed.data.economicId ?? null,
        footerText: parsed.data.footerText ?? null,
        signatureText: parsed.data.signatureText ?? null,
        invoicePrefix: parsed.data.invoicePrefix ?? null,
      });
      await logAudit(tx, {
        userId: user.id,
        actorName: user.name,
        action: "ORG_CREATE",
        entity: "organization",
        entityId: String(created.id),
        details: { name: created.name },
        ipAddress: req.ip,
      });
      return created;
    });
    res.status(201).json(serializeOrganization(org));
  } catch (err) {
    const e = err as { status?: number; message?: string; code?: string };
    if (e.code === "ORG_PLAN_LIMIT" || e.status === 403) {
      res.status(403).json({ error: planLimitError().message, code: "ORG_PLAN_LIMIT" });
      return;
    }
    if (typeof e.status === "number") {
      res.status(e.status).json({ error: e.message ?? "خطا" });
      return;
    }
    throw err;
  }
});

/**
 * فقط مدیر سازمان فعال می‌تواند اعضای آن سازمان را ببیند/اضافه کند.
 * سازمان هدف باید همان سازمان فعال توکن باشد تا با دست‌کاری id نتوان
 * به سازمان دیگر رسید.
 */
async function requireOrgManagerFor(
  req: Request,
  res: { status: (code: number) => { json: (body: unknown) => void } },
  organizationId: number,
): Promise<boolean> {
  const user = (req as Request & { user: JwtPayload }).user;
  const activeOrgId = getOrgId(req);
  if (activeOrgId !== organizationId) {
    res.status(403).json({
      error: "مدیریت اعضا فقط برای سازمان فعال شما مجاز است — اول سازمان را عوض کنید",
    });
    return false;
  }
  const membership = await getApprovedMembership(db, user.id, organizationId);
  if (!membership || membership.role !== "manager") {
    res.status(403).json({ error: "فقط مدیر سازمان مجاز به مدیریت اعضا است" });
    return false;
  }
  return true;
}

router.get(
  "/organizations/:id/members",
  requireAuth,
  requireOrg,
  async (req, res): Promise<void> => {
    const orgId = Number(req.params.id);
    if (!Number.isSafeInteger(orgId) || orgId < 1) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    if (!(await requireOrgManagerFor(req, res, orgId))) return;

    const memberships = await db
      .select()
      .from(userOrganizationsTable)
      .where(eq(userOrganizationsTable.organizationId, orgId));
    const members = [];
    for (const m of memberships) {
      const [u] = await db
        .select()
        .from(usersTable)
        .where(and(eq(usersTable.id, m.userId), isNull(usersTable.deletedAt)));
      if (!u) continue;
      members.push({
        userId: u.id,
        username: u.username,
        name: u.name,
        role: m.role,
        approvedAt: m.approvedAt ? m.approvedAt.toISOString() : null,
        approvedBy: m.approvedBy,
      });
    }
    res.json(members);
  },
);

router.post(
  "/organizations/:id/members",
  requireAuth,
  requireOrg,
  async (req, res): Promise<void> => {
    const orgId = Number(req.params.id);
    if (!Number.isSafeInteger(orgId) || orgId < 1) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const parsed = AddOrganizationMemberBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    if (!(await requireOrgManagerFor(req, res, orgId))) return;
    const user = (req as Request & { user: JwtPayload }).user;

    try {
      const member = await db.transaction(async (tx) => {
        const created = await addApprovedMembership(tx, {
          userId: parsed.data.userId,
          organizationId: orgId,
          role: parsed.data.role ?? "rep",
          approvedBy: user.id,
        });
        await logAudit(tx, {
          userId: user.id,
          actorName: user.name,
          action: "ORG_MEMBER_ADD",
          entity: "organization",
          entityId: String(orgId),
          details: { memberUserId: parsed.data.userId, role: parsed.data.role ?? "rep" },
          ipAddress: req.ip,
        });
        return created;
      });
      const [addedUser] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.id, member.userId));
      res.status(201).json({
        userId: member.userId,
        username: addedUser?.username ?? "",
        name: addedUser?.name ?? "",
        role: member.role,
        approvedAt: member.approvedAt ? member.approvedAt.toISOString() : null,
        approvedBy: member.approvedBy,
      });
    } catch (err) {
      const e = err as { status?: number; message?: string; code?: string };
      if (e.code === "ORG_PLAN_LIMIT") {
        res.status(403).json({ error: e.message, code: "ORG_PLAN_LIMIT" });
        return;
      }
      if (typeof e.status === "number") {
        res.status(e.status).json({ error: e.message ?? "خطا" });
        return;
      }
      throw err;
    }
  },
);

export default router;
