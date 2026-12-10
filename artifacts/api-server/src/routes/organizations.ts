import { Router, type Request } from "express";
import { db, usersTable, userOrganizationsTable, organizationsTable } from "@workspace/db";
import { and, eq, isNull } from "drizzle-orm";
import { requireAuth, type JwtPayload } from "../lib/auth";
import { requireOrg, getOrgId } from "../lib/org-scope";
import { CreateOrganizationBody, AddOrganizationMemberBody, UpdateOrganizationBrandingBody } from "@workspace/api-zod";
import { logAudit } from "../lib/audit";
import { requireDevAdmin } from "../lib/dev-admin";
import { assertValidInvoicePrefix } from "../lib/invoice-numbering";
import { assertValidVatRate } from "../lib/vat";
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
  invoiceNote: string | null;
  vatRate: number;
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
    invoiceNote: o.invoiceNote,
    vatRate: typeof o.vatRate === "number" ? o.vatRate : 0,
    createdAt: o.createdAt.toISOString(),
  };
}

export { serializeOrganization };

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
        invoiceNote: parsed.data.invoiceNote ?? null,
        vatRate: parsed.data.vatRate ?? null,
      });
      await logAudit(tx, {
        userId: user.id,
        organizationId: created.id,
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
 * برندینگ سازمان فعال + نقش عضویت کاربر جاری (PR-2). هر عضو تاییدشده
 * می‌تواند بخواند؛ فرانت‌اند از isManager برای فعال/غیرفعال‌کردن فرم استفاده می‌کند.
 */
router.get("/organizations/active", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = getOrgId(req)!;
  const [org] = await db
    .select()
    .from(organizationsTable)
    .where(eq(organizationsTable.id, orgId));
  if (!org) {
    res.status(404).json({ error: "Organization not found" });
    return;
  }
  const membership = await getApprovedMembership(db, user.id, orgId);
  if (!membership) {
    res.status(403).json({ error: "عضویت تاییدشده در این سازمان ندارید" });
    return;
  }
  res.json({
    ...serializeOrganization(org),
    myRole: membership.role,
    isManager: membership.role === "manager",
  });
});

/**
 * ویرایش برندینگ/سربرگ سازمان فعال (PR-2) — فقط مدیر همان سازمان.
 * رشته خالی برای invoiceNote یعنی پنهان‌کردن یادداشت فاکتور؛ null یعنی
 * برگشت به متن پیش‌فرض. بقیه فیلدهای خالی یعنی پاک‌کردن مقدار.
 */
router.patch(
  "/organizations/:id/branding",
  requireAuth,
  requireOrg,
  async (req, res): Promise<void> => {
    const orgId = Number(req.params.id);
    if (!Number.isSafeInteger(orgId) || orgId < 1) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const parsed = UpdateOrganizationBrandingBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    if (!(await requireOrgManagerFor(req, res, orgId))) return;
    const user = (req as Request & { user: JwtPayload }).user;
    const data = parsed.data;

    // اعتبارسنجی سمت سرور، جدا از Zod تولیدشده (دفاع در عمق)
    if (data.invoicePrefix !== undefined && data.invoicePrefix !== null) {
      try {
        assertValidInvoicePrefix(data.invoicePrefix.trim());
      } catch (err) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 400).json({ error: e.message ?? "پیشوند نامعتبر" });
        return;
      }
    }
    if (data.logoUrl !== undefined && data.logoUrl !== null && data.logoUrl.trim() !== "") {
      try {
        const url = new URL(data.logoUrl.trim());
        if (url.protocol !== "http:" && url.protocol !== "https:") {
          throw new Error("protocol");
        }
      } catch {
        res.status(400).json({ error: "نشانی لوگو باید یک URL معتبر http(s) باشد" });
        return;
      }
    }
    if (data.name !== undefined && data.name.trim() === "") {
      res.status(400).json({ error: "نام سازمان نمی‌تواند خالی باشد" });
      return;
    }
    // اعتبارسنجی نرخ مالیات (Fix B) — جدا از Zod تولیدشده (دفاع در عمق):
    // عدد ۰ تا ۱۰۰؛ null یعنی برگشت به ۰ (بدون مالیات).
    let vatRate: number | undefined;
    if (data.vatRate !== undefined) {
      try {
        vatRate = assertValidVatRate(data.vatRate);
      } catch (err) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 400).json({ error: e.message ?? "نرخ مالیات نامعتبر است" });
        return;
      }
    }

    const clean = (v: string | null | undefined): string | null | undefined =>
      v === undefined ? undefined : v === null ? null : v.trim() === "" ? null : v.trim();
    const updates: Record<string, string | number | null> = {};
    if (data.name !== undefined) updates.name = data.name.trim();
    if (data.logoUrl !== undefined) updates.logoUrl = clean(data.logoUrl) ?? null;
    if (data.address !== undefined) updates.address = clean(data.address) ?? null;
    if (data.phone !== undefined) updates.phone = clean(data.phone) ?? null;
    if (data.economicId !== undefined) updates.economicId = clean(data.economicId) ?? null;
    if (data.footerText !== undefined) updates.footerText = clean(data.footerText) ?? null;
    if (data.signatureText !== undefined) updates.signatureText = clean(data.signatureText) ?? null;
    if (data.invoicePrefix !== undefined) {
      updates.invoicePrefix = data.invoicePrefix === null ? null : data.invoicePrefix.trim();
    }
    if (data.invoiceNote !== undefined) {
      // رشته خالی حفظ می‌شود (پنهان‌کردن یادداشت)؛ null = متن پیش‌فرض
      updates.invoiceNote = data.invoiceNote === null ? null : data.invoiceNote;
    }
    if (vatRate !== undefined) {
      updates.vatRate = vatRate;
    }
    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "هیچ فیلدی برای به‌روزرسانی داده نشده" });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(organizationsTable)
        .set(updates)
        .where(eq(organizationsTable.id, orgId))
        .returning();
      if (!row) return null;
      await logAudit(tx, {
        userId: user.id,
        organizationId: orgId,
        actorName: user.name,
        action: "ORG_BRANDING_UPDATE",
        entity: "organization",
        entityId: String(orgId),
        details: { fields: Object.keys(updates) },
        ipAddress: req.ip,
      });
      return row;
    });
    if (!updated) {
      res.status(404).json({ error: "Organization not found" });
      return;
    }
    res.json(serializeOrganization(updated));
  },
);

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
  requireDevAdmin,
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
          organizationId: orgId,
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
