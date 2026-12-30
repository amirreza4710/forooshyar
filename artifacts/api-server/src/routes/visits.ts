import { Router, type Request } from "express";
import crypto from "crypto";
import { db, visitsTable, customersTable, ordersTable } from "@workspace/db";
import { eq, sql, and, isNull, desc, ne } from "drizzle-orm";
import { requireAuth, type JwtPayload } from "../lib/auth";
import { requireOrg, orgEq, type OrgRequest } from "../lib/org-scope";
import {
  CreateVisitBody,
  SubmitOfflineVisitBody,
  UpdateVisitBody,
  UpdateVisitParams,
  GetVisitParams,
  ListVisitsQueryParams,
} from "@workspace/api-zod";
import { logAudit } from "../lib/audit";
import { canViewAllVisits } from "../lib/ledger";

const router = Router();

const PG_INT32_MAX = 2_147_483_647;

function isValidPgIntId(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 1 && n <= PG_INT32_MAX;
}

function serializeVisit(v: typeof visitsTable.$inferSelect) {
  const { clientActionId: _privateActionId, ...visit } = v;
  return {
    ...visit,
    checkIn: v.checkIn.toISOString(),
    checkOut: v.checkOut ? v.checkOut.toISOString() : null,
    createdAt: v.createdAt.toISOString(),
  };
}

// ─── GET /visits (List visits with filters) ───
const VALID_VISIT_STATUSES = new Set(["IN_PROGRESS", "COMPLETED", "CANCELLED"]);

router.get("/visits", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const queryParsed = ListVisitsQueryParams.safeParse(req.query);
  if (!queryParsed.success) {
    res.status(400).json({ error: queryParsed.error.message });
    return;
  }

  const { customerId, userId, status, date } = queryParsed.data;
  if (
    (customerId !== undefined && !isValidPgIntId(customerId)) ||
    (userId !== undefined && !isValidPgIntId(userId))
  ) {
    res.status(400).json({ error: "شناسه فیلتر نامعتبر است" });
    return;
  }

  if (status !== undefined && !VALID_VISIT_STATUSES.has(status)) {
    res.status(400).json({ error: "وضعیت ویزیت نامعتبر است" });
    return;
  }

  if (date !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: "فرمت تاریخ نامعتبر است" });
      return;
    }
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date
    ) {
      res.status(400).json({ error: "تاریخ واردشده معتبر نیست" });
      return;
    }
  }

  const conditions = [isNull(visitsTable.deletedAt), orgEq(visitsTable, orgId)];

  // ایزولاسیون داده ویزیتور: نماینده فروش فقط ویزیت‌های خود را می‌بیند
  const isManager = canViewAllVisits(user.role);
  if (!isManager) {
    conditions.push(eq(visitsTable.userId, user.id));
  }

  if (customerId !== undefined) conditions.push(eq(visitsTable.customerId, customerId));
  if (userId !== undefined && isManager) conditions.push(eq(visitsTable.userId, userId));
  if (status !== undefined) conditions.push(eq(visitsTable.status, status));
  if (date !== undefined) {
    // فیلتر بر اساس تاریخ روز چک‌این
    conditions.push(sql`DATE(${visitsTable.checkIn}) = ${date}`);
  }

  const visits = await db
    .select()
    .from(visitsTable)
    .where(and(...conditions))
    .orderBy(desc(visitsTable.checkIn));

  res.json(visits.map(serializeVisit));
});

// ─── GET /visits/stats/summary (Daily & Conversion stats) ───
router.get("/visits/stats/summary", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const conditions = [isNull(visitsTable.deletedAt), orgEq(visitsTable, orgId)];
  if (!canViewAllVisits(user.role)) {
    conditions.push(eq(visitsTable.userId, user.id));
  }

  const visits = await db
    .select()
    .from(visitsTable)
    .where(and(...conditions));

  const totalVisits = visits.length;
  const completedVisits = visits.filter((v) => v.status === "COMPLETED").length;
  const orderedVisits = visits.filter((v) => v.result === "ORDERED").length;

  // نرخ تبدیل = ویزیت‌های منجر به سفارش ÷ کل ویزیت‌ها (PR-3e).
  // مخرج «تکمیل‌شده» اشتباه بود: با ۶ ویزیت و ۳ سفارش، ۳÷۳=۱۰۰٪ نشان می‌داد
  // در حالی که نرخ واقعی ۳÷۶=۵۰٪ است؛ گزارش ویزیت‌ها هم همین مخرج را دارد.
  const conversionRate =
    totalVisits === 0 ? 0 : Math.round((orderedVisits / totalVisits) * 10000) / 100;

  res.json({
    totalVisits,
    completedVisits,
    orderedVisits,
    conversionRate,
  });
});

// ─── POST /visits (Check-in / Start customer visit) ───
router.post("/visits", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const parsed = CreateVisitBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const { customerId, latitude, longitude, notes } = parsed.data;
  if (!isValidPgIntId(customerId)) {
    res.status(400).json({ error: "شناسه مشتری نامعتبر است" });
    return;
  }

  const visit = await db.transaction(async (tx) => {
    const [customer] = await tx
      .select()
      .from(customersTable)
      .where(and(eq(customersTable.id, customerId), isNull(customersTable.deletedAt), orgEq(customersTable, orgId)));

    if (!customer) {
      throw Object.assign(new Error("مشتری مورد نظر یافت نشد"), { status: 404 });
    }

    const tempCode = `pending-${crypto.randomUUID()}`;
    const [created] = await tx
      .insert(visitsTable)
      .values({
        code: tempCode,
        organizationId: orgId,
        customerId,
        customerName: customer.name,
        userId: user.id,
        repName: user.name,
        checkIn: new Date(),
        latitude: latitude ?? null,
        longitude: longitude ?? null,
        status: "IN_PROGRESS",
        notes: notes ?? null,
      })
      .returning();

    const formattedCode = `VIS-${String(created!.id).padStart(4, "0")}`;
    const [saved] = await tx
      .update(visitsTable)
      .set({ code: formattedCode })
      .where(and(eq(visitsTable.id, created!.id), orgEq(visitsTable, orgId)))
      .returning();

    await logAudit(tx, {
      userId: user.id,
      organizationId: orgId,
      actorName: user.name,
      action: "CHECK_IN",
      entity: "visit",
      entityId: String(saved!.id),
      details: `ویزیت مشتری ${customer.name}`,
      ipAddress: req.ip || null,
    });

    return saved!;
  });

  res.status(201).json(serializeVisit(visit));
});

// Explicitly submit one visit draft. The authenticated scope, not the body,
// determines ownership; the expected scope is only a stale-session guard.
router.post("/visits/offline-start", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const parsed = SubmitOfflineVisitBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "پیش‌نویس ویزیت معتبر نیست" });
    return;
  }
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const { clientActionId, customerId, expectedUserId, expectedOrganizationId } = parsed.data;
  if (!isValidPgIntId(orgId) || !isValidPgIntId(user.id) ||
      user.id !== expectedUserId || orgId !== expectedOrganizationId) {
    res.status(403).json({ error: "حساب یا سازمان پیش‌نویس با نشست فعال یکسان نیست" });
    return;
  }
  // Canonical UUIDs generated by the client; no mutable notes-based identity.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(clientActionId) ||
      !isValidPgIntId(customerId)) {
    res.status(400).json({ error: "شناسه پیش‌نویس معتبر نیست" });
    return;
  }
  const result = await db.transaction(async (tx) => {
    const key = and(eq(visitsTable.organizationId, orgId), eq(visitsTable.userId, user.id), eq(visitsTable.clientActionId, clientActionId));
    const find = async () => (await tx.select().from(visitsTable).where(key).limit(1))[0];
    const ack = (row: typeof visitsTable.$inferSelect, replayed: boolean) => {
      if (row.customerId !== customerId) {
        throw Object.assign(new Error("شناسه اقدام قبلاً برای پیش‌نویس دیگری ثبت شده است"), { status: 409 });
      }
      return { clientActionId, serverId: row.id, code: row.code, customerId: row.customerId,
        userId: user.id, organizationId: orgId, status: row.status, deleted: row.deletedAt !== null, replayed };
    };
    const existing = await find();
    if (existing) return ack(existing, true);
    const [customer] = await tx.select().from(customersTable)
      .where(and(eq(customersTable.id, customerId), isNull(customersTable.deletedAt), orgEq(customersTable, orgId)));
    if (!customer) throw Object.assign(new Error("مشتری مورد نظر یافت نشد"), { status: 404 });
    const [created] = await tx.insert(visitsTable).values({
      code: `pending-${crypto.randomUUID()}`, organizationId: orgId, customerId,
      customerName: customer.name, userId: user.id, repName: user.name,
      clientActionId, checkIn: new Date(), status: "IN_PROGRESS",
    }).onConflictDoNothing({ target: [visitsTable.organizationId, visitsTable.userId, visitsTable.clientActionId] }).returning();
    if (!created) {
      // The unique key persists after status/note changes and soft deletion.
      const winner = await find();
      if (!winner) throw new Error("Offline visit action receipt unavailable");
      return ack(winner, true);
    }
    const code = `VIS-${String(created.id).padStart(4, "0")}`;
    const [saved] = await tx.update(visitsTable).set({ code })
      .where(and(eq(visitsTable.id, created.id), orgEq(visitsTable, orgId))).returning();
    if (!saved) throw new Error("Offline visit action could not be saved");
    await logAudit(tx, {
      userId: user.id, organizationId: orgId, actorName: user.name, action: "CHECK_IN",
      entity: "visit", entityId: String(saved.id), details: { clientActionId, code },
      ipAddress: req.ip || null,
    });
    return ack(saved, false);
  });
  res.status(result.replayed ? 200 : 201).json(result);
});

// ─── GET /visits/:id (Visit detail) ───
router.get("/visits/:id", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const paramParsed = GetVisitParams.safeParse(req.params);
  if (!paramParsed.success) {
    res.status(400).json({ error: paramParsed.error.message });
    return;
  }
  if (!isValidPgIntId(paramParsed.data.id)) {
    res.status(400).json({ error: "شناسه ویزیت نامعتبر است" });
    return;
  }

  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;

  const [visit] = await db
    .select()
    .from(visitsTable)
    .where(and(eq(visitsTable.id, paramParsed.data.id), isNull(visitsTable.deletedAt), orgEq(visitsTable, orgId)));

  if (!visit) {
    res.status(404).json({ error: "ویزیت مورد نظر یافت نشد" });
    return;
  }

  if (!canViewAllVisits(user.role) && visit.userId !== user.id) {
    res.status(403).json({ error: "دسترسی به ویزیت سایر ویزیتورها مجاز نیست" });
    return;
  }

  res.json(serializeVisit(visit));
});

// ─── PATCH /visits/:id (Check-out & Record Outcome) ───
router.patch("/visits/:id", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const paramParsed = UpdateVisitParams.safeParse(req.params);
  if (!paramParsed.success) {
    res.status(400).json({ error: paramParsed.error.message });
    return;
  }
  if (!isValidPgIntId(paramParsed.data.id)) {
    res.status(400).json({ error: "شناسه ویزیت نامعتبر است" });
    return;
  }

  const bodyParsed = UpdateVisitBody.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.error.message });
    return;
  }

  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const visitId = paramParsed.data.id;

  const { status, result, notes, orderId } = bodyParsed.data;
  if (orderId !== undefined && orderId !== null && !isValidPgIntId(orderId)) {
    res.status(400).json({ error: "شناسه سفارش نامعتبر است" });
    return;
  }

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(visitsTable)
      .where(and(eq(visitsTable.id, visitId), isNull(visitsTable.deletedAt), orgEq(visitsTable, orgId)))
      .for("update");

    if (!existing) return null;

    if (!canViewAllVisits(user.role) && existing.userId !== user.id) {
      throw Object.assign(new Error("ویرایش ویزیت سایر ویزیتورها مجاز نیست"), { status: 403 });
    }

    if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
      throw Object.assign(new Error("ویزیت قبلاً نهایی یا لغو شده و قابل ویرایش نیست"), {
        status: 409,
      });
    }

    const newStatus = status ?? existing.status;
    const hasLinkedOrIncomingOrder =
      existing.orderId !== null || (orderId !== undefined && orderId !== null);
    if (newStatus === "CANCELLED" && hasLinkedOrIncomingOrder) {
      throw Object.assign(new Error("ویزیت دارای سفارش متصل قابل لغو نیست"), { status: 409 });
    }

    if (orderId !== undefined) {
      if (existing.orderId !== null && orderId !== existing.orderId) {
        throw Object.assign(new Error("این ویزیت قبلاً به یک سفارش متصل شده است"), {
          status: 409,
        });
      }

      if (orderId !== null && orderId !== existing.orderId) {
        const [order] = await tx
          .select()
          .from(ordersTable)
          .where(and(eq(ordersTable.id, orderId), isNull(ordersTable.deletedAt), orgEq(ordersTable, orgId)))
          .for("update");

        if (!order) {
          throw Object.assign(new Error("سفارش مورد نظر یافت نشد"), { status: 404 });
        }

        if (order.status === "لغو شده") {
          throw Object.assign(new Error("امکان اتصال سفارش لغوشده به ویزیت وجود ندارد"), {
            status: 400,
          });
        }

        if (order.customerId !== existing.customerId) {
          throw Object.assign(new Error("مشتری سفارش باید با مشتری ویزیت یکسان باشد"), {
            status: 400,
          });
        }

        if (!canViewAllVisits(user.role) && order.userId !== user.id) {
          throw Object.assign(new Error("اتصال سفارش سایر ویزیتورها مجاز نیست"), {
            status: 403,
          });
        }

        if (order.visitId !== null && order.visitId !== visitId) {
          throw Object.assign(new Error("این سفارش قبلاً به ویزیت دیگری متصل شده است"), {
            status: 409,
          });
        }

        const [otherVisit] = await tx
          .select({ id: visitsTable.id })
          .from(visitsTable)
          .where(
            and(
              eq(visitsTable.orderId, orderId),
              ne(visitsTable.id, visitId),
              isNull(visitsTable.deletedAt),
              orgEq(visitsTable, orgId),
            ),
          )
          .limit(1);

        if (otherVisit) {
          throw Object.assign(new Error("این سفارش قبلاً به ویزیت دیگری متصل شده است"), {
            status: 409,
          });
        }

        if (order.visitId === null) {
          await tx
            .update(ordersTable)
            .set({ visitId })
            .where(and(eq(ordersTable.id, orderId), orgEq(ordersTable, orgId)));
        }
      }
    }

    const checkOutTime =
      newStatus === "COMPLETED" && !existing.checkOut ? new Date() : existing.checkOut;

    const [saved] = await tx
      .update(visitsTable)
      .set({
        status: newStatus,
        result: result !== undefined ? result : existing.result,
        notes: notes !== undefined ? notes : existing.notes,
        orderId: orderId !== undefined ? orderId : existing.orderId,
        checkOut: checkOutTime,
      })
      .where(and(eq(visitsTable.id, visitId), orgEq(visitsTable, orgId)))
      .returning();

    const auditAction =
      newStatus === "COMPLETED"
        ? "CHECK_OUT"
        : newStatus === "CANCELLED"
          ? "VISIT_CANCEL"
          : "VISIT_UPDATE";

    await logAudit(tx, {
      userId: user.id,
      organizationId: orgId,
      actorName: user.name,
      action: auditAction,
      entity: "visit",
      entityId: String(saved!.id),
      details:
        newStatus === "COMPLETED"
          ? `ثبت نتیجه ${saved!.result ?? "بدون سفارش"} برای ویزیت ${saved!.code}`
          : newStatus === "CANCELLED"
            ? `لغو ویزیت ${saved!.code}`
            : `به‌روزرسانی ویزیت ${saved!.code}`,
      ipAddress: req.ip || null,
    });

    return saved!;
  });

  if (!updated) {
    res.status(404).json({ error: "ویزیت مورد نظر یافت نشد" });
    return;
  }

  res.json(serializeVisit(updated));
});

export default router;
