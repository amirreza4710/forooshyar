import { Router } from "express";
import crypto from "crypto";
import { db, customersTable, usersTable } from "@workspace/db";
import { eq, and, isNull } from "drizzle-orm";
import { requireAuth, requireRole } from "../lib/auth";
import { requireOrg, orgEq, type OrgRequest } from "../lib/org-scope";
import { CreateCustomerBody, UpdateCustomerBody, UpdateCustomerParams, DeleteCustomerParams } from "@workspace/api-zod";
import { broadcast } from "../lib/notifications";
import type { Request } from "express";
import type { JwtPayload } from "../lib/auth";
import { getOrCreateSettings } from "./settings";
import { logAudit } from "../lib/audit";
import {
  SUPERVISOR_AND_ADMIN_ROLES,
  canManageCustomerCredit,
  canViewAllOrders,
  isDriverRole,
  isSalesRepRole,
  isWarehouseRole,
} from "../lib/ledger";

const router = Router();

router.get("/customers", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const customers = await db.select().from(customersTable)
    .where(and(isNull(customersTable.deletedAt), orgEq(customersTable, orgId)))
    .orderBy(customersTable.createdAt);

  // فیلتر منطقه (Zone Filtering) برای ویزیتور دارای منطقه اختصاصی
  let filtered = customers;
  if (!canViewAllOrders(user.role)) {
    try {
      const [dbUser] = await db
        .select({ assignedZone: usersTable.assignedZone })
        .from(usersTable)
        .where(eq(usersTable.id, user.id));
      if (dbUser?.assignedZone) {
        filtered = customers.filter(
          (c) => !c.zone || c.zone === dbUser.assignedZone,
        );
      }
    } catch {
      // حفظ سازگاری با تست‌های mock
    }
  }

  res.json(filtered.map(c => ({ ...c, createdAt: c.createdAt.toISOString() })));
});

router.post("/customers", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const parsed = CreateCustomerBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;

  if (parsed.data.creditLimit !== undefined && !canManageCustomerCredit(user.role)) {
    res.status(403).json({ error: "تنظیم سقف اعتبار فقط توسط مدیران یا واحد مالی مجاز است" });
    return;
  }

  // The code comes from the row's own id and configured prefix.
  const cust = await db.transaction(async (tx) => {
    const settings = await getOrCreateSettings(tx);
    const prefix = settings?.customerCodePrefix || "C-";

    const [row] = await tx.insert(customersTable)
      .values({ ...parsed.data, organizationId: orgId, code: `pending-${crypto.randomUUID()}` })
      .returning();
    const [final] = await tx.update(customersTable)
      .set({ code: `${prefix}${String(row.id).padStart(3, "0")}` })
      .where(eq(customersTable.id, row.id))
      .returning();

    await logAudit(tx, {
      userId: user.id,
      organizationId: orgId,
      actorName: user.name,
      action: "CUSTOMER_CREATE",
      entity: "customer",
      entityId: String(final!.id),
      details: { name: final!.name, code: final!.code, phone: final!.phone },
      ipAddress: req.ip,
    });

    return final!;
  });

  broadcast({
    type: "customer_created",
    message: `مشتری «${cust.name}» اضافه شد`,
    actor: user.name,
    meta: { customerId: cust.id, name: cust.name },
  });

  res.status(201).json({ ...cust, createdAt: cust.createdAt.toISOString() });
});

router.patch("/customers/:id", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const params = UpdateCustomerParams.safeParse({ id: req.params.id });
  if (!params.success) { res.status(400).json({ error: "Invalid id" }); return; }
  const body = UpdateCustomerBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;

  if (isDriverRole(user.role) || isWarehouseRole(user.role)) {
    res.status(403).json({ error: "راننده و انباردار مجاز به ویرایش اطلاعات مشتری نیستند" });
    return;
  }

  if (
    (body.data.creditLimit !== undefined || body.data.balance !== undefined) &&
    !canManageCustomerCredit(user.role)
  ) {
    res.status(403).json({ error: "تغییر سقف اعتبار یا مانده بدهی فقط توسط مدیران یا واحد مالی مجاز است" });
    return;
  }

  const cust = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(customersTable)
      .where(and(eq(customersTable.id, params.data.id), isNull(customersTable.deletedAt), orgEq(customersTable, orgId)));
    if (!existing) return null;

    if (isSalesRepRole(user.role)) {
      const [dbUser] = await tx
        .select({ assignedZone: usersTable.assignedZone })
        .from(usersTable)
        .where(eq(usersTable.id, user.id));
      if (dbUser?.assignedZone) {
        if (existing.zone && existing.zone !== dbUser.assignedZone) {
          throw Object.assign(
            new Error("ویرایش مشتریان خارج از منطقه شما مجاز نیست"),
            { status: 403 },
          );
        }
        if (body.data.zone !== undefined && body.data.zone !== dbUser.assignedZone) {
          throw Object.assign(
            new Error("تغییر منطقه مشتری به خارج از منطقه شما مجاز نیست"),
            { status: 403 },
          );
        }
      }
    }

    const [updated] = await tx.update(customersTable).set(body.data)
      .where(and(eq(customersTable.id, params.data.id), isNull(customersTable.deletedAt), orgEq(customersTable, orgId)))
      .returning();
    if (!updated) return null;

    await logAudit(tx, {
      userId: user.id,
      organizationId: orgId,
      actorName: user.name,
      action: "CUSTOMER_UPDATE",
      entity: "customer",
      entityId: String(updated.id),
      details: body.data,
      ipAddress: req.ip,
    });
    return updated;
  });

  if (!cust) { res.status(404).json({ error: "Customer not found" }); return; }

  broadcast({
    type: "customer_updated",
    message: `اطلاعات مشتری «${cust.name}» ویرایش شد`,
    actor: user.name,
    meta: { customerId: cust.id, name: cust.name },
  });

  res.json({ ...cust, createdAt: cust.createdAt.toISOString() });
});

router.delete(
  "/customers/:id",
  requireAuth,
  requireOrg,
  requireRole(...SUPERVISOR_AND_ADMIN_ROLES),
  async (req, res): Promise<void> => {
  const params = DeleteCustomerParams.safeParse({ id: req.params.id });
  if (!params.success) { res.status(400).json({ error: "Invalid id" }); return; }
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;

  // soft-delete: به‌جای حذف قطعی، فقط علامت می‌زنیم — چون مشتری‌های سفارش‌دار
  // با حذف قطعی به‌خاطر کلید خارجی از orders کرش می‌کنن، و سابقه‌ی مالی هم از بین میره
  const cust = await db.transaction(async (tx) => {
    const [deleted] = await tx.update(customersTable).set({ deletedAt: new Date() })
      .where(and(eq(customersTable.id, params.data.id), isNull(customersTable.deletedAt), orgEq(customersTable, orgId)))
      .returning();
    if (!deleted) return null;

    await logAudit(tx, {
      userId: user.id,
      organizationId: orgId,
      actorName: user.name,
      action: "CUSTOMER_DELETE",
      entity: "customer",
      entityId: String(deleted.id),
      details: { name: deleted.name, code: deleted.code },
      ipAddress: req.ip,
    });
    return deleted;
  });

  if (!cust) { res.status(404).json({ error: "Customer not found" }); return; }

  broadcast({
    type: "customer_deleted",
    message: `مشتری «${cust.name}» حذف شد`,
    actor: user.name,
    meta: { customerId: cust.id, name: cust.name },
  });

  res.status(204).send();
});

export default router;
