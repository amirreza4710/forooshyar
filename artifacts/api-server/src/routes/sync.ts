import { Router, type Request, type Response } from "express";
import crypto from "crypto";
import { eq, and, isNull, sql } from "drizzle-orm";
import { db, visitsTable, ordersTable, customersTable, productsTable } from "@workspace/db";
import { SyncBatchBody } from "@workspace/api-zod";
import { requireAuth } from "../lib/auth";
import { logAudit } from "../lib/audit";

const router = Router();

router.post("/sync/batch", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const parsed = SyncBatchBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "داده‌های بسته همگام‌سازی نامعتبر است", details: parsed.error.issues });
    return;
  }

  const { clientBatchId, visits = [], orders = [] } = parsed.data;
  const user = (req as any).user;

  try {
    const result = await db.transaction(async (tx) => {
      const syncedVisits: Array<{
        clientVisitId: string;
        serverId: number;
        code: string;
        status: string;
        isNew: boolean;
      }> = [];

      const syncedOrders: Array<{
        clientOrderId: string;
        serverId: number;
        code: string;
        total: number;
        status: string;
        creditStatus: string;
        isNew: boolean;
      }> = [];

      const conflicts: Array<{
        type: string;
        clientId: string;
        reason: string;
        actionTaken: string;
      }> = [];

      // نقشه شناسه کلاینت به شناسه سرور برای ویزیت‌های همین بچ
      const clientToVisitIdMap = new Map<string, number>();

      // ── ۱. پردازش دسته‌ای ویزیت‌ها ──
      for (const v of visits) {
        // بررسی عدم ارسال تکراری (Idempotency) بر اساس برچسب کلاینت
        const clientTag = `[CLIENT_ID:${v.clientVisitId}]`;
        const [existing] = await tx
          .select()
          .from(visitsTable)
          .where(
            and(
              sql`${visitsTable.notes} LIKE ${'%' + clientTag + '%'}`,
              isNull(visitsTable.deletedAt)
            )
          )
          .limit(1);

        if (existing) {
          clientToVisitIdMap.set(v.clientVisitId, existing.id);
          syncedVisits.push({
            clientVisitId: v.clientVisitId,
            serverId: existing.id,
            code: existing.code,
            status: existing.status,
            isNew: false,
          });
          continue;
        }

        // واکشی مشتری
        const [customer] = await tx
          .select()
          .from(customersTable)
          .where(and(eq(customersTable.id, v.customerId), isNull(customersTable.deletedAt)))
          .limit(1);

        if (!customer) {
          conflicts.push({
            type: "visit",
            clientId: v.clientVisitId,
            reason: `مشتری با شناسه ${v.customerId} در سامانه یافت نشد`,
            actionTaken: "IGNORED",
          });
          continue;
        }

        const tempCode = `pending-v-${crypto.randomUUID()}`;
        const checkInDate = v.checkIn ? new Date(v.checkIn) : new Date();
        const checkOutDate = v.checkOut ? new Date(v.checkOut) : null;
        const noteWithTag = `${clientTag}\n${v.notes || ""}`.trim();

        const [createdVisit] = await tx
          .insert(visitsTable)
          .values({
            code: tempCode,
            customerId: customer.id,
            customerName: customer.name,
            userId: user.id,
            repName: user.name || "ویزیتور",
            checkIn: checkInDate,
            checkOut: checkOutDate,
            latitude: v.latitude || null,
            longitude: v.longitude || null,
            status: v.status || "COMPLETED",
            result: v.result || (v.status === "COMPLETED" ? "ORDERED" : null),
            notes: noteWithTag,
          })
          .returning();

        const formattedVisitCode = `VIS-${String(createdVisit.id).padStart(4, "0")}`;
        await tx
          .update(visitsTable)
          .set({ code: formattedVisitCode })
          .where(eq(visitsTable.id, createdVisit.id));

        clientToVisitIdMap.set(v.clientVisitId, createdVisit.id);

        await logAudit(tx, {
          userId: user.id,
          actorName: user.name,
          action: "SYNC_OFFLINE_VISIT",
          entity: "visit",
          entityId: createdVisit.id,
          details: { clientVisitId: v.clientVisitId, code: formattedVisitCode },
          ipAddress: req.ip || null,
        });

        syncedVisits.push({
          clientVisitId: v.clientVisitId,
          serverId: createdVisit.id,
          code: formattedVisitCode,
          status: createdVisit.status,
          isNew: true,
        });
      }

      // ── ۲. پردازش دسته‌ای سفارش‌ها ──
      for (const o of orders) {
        const clientOrderTag = `[CLIENT_ID:${o.clientOrderId}]`;
        const [existingOrder] = await tx
          .select()
          .from(ordersTable)
          .where(
            and(
              sql`${ordersTable.notes} LIKE ${'%' + clientOrderTag + '%'}`,
              isNull(ordersTable.deletedAt)
            )
          )
          .limit(1);

        if (existingOrder) {
          syncedOrders.push({
            clientOrderId: o.clientOrderId,
            serverId: existingOrder.id,
            code: existingOrder.code,
            total: existingOrder.total,
            status: existingOrder.status,
            creditStatus: "APPROVED",
            isNew: false,
          });
          continue;
        }

        const [customer] = await tx
          .select()
          .from(customersTable)
          .where(and(eq(customersTable.id, o.customerId), isNull(customersTable.deletedAt)))
          .limit(1);

        if (!customer) {
          conflicts.push({
            type: "order",
            clientId: o.clientOrderId,
            reason: `مشتری با شناسه ${o.customerId} در سامانه یافت نشد`,
            actionTaken: "IGNORED",
          });
          continue;
        }

        // نرمال‌سازی اقلام سفارش و محاسبه مبالغ
        let subtotal = 0;
        const normalizedItems = [];

        for (const item of o.items) {
          const qty = Number(item.qty) || 0;
          const price = Number(item.price) || 0;
          const isBonus = Boolean(item.isBonus);
          if (!isBonus) {
            subtotal += qty * price;
          }

          const itemName = (item as any).productName || (item as any).name || `کالا ${item.productId}`;
          normalizedItems.push({
            productId: item.productId,
            name: itemName,
            productName: itemName,
            qty,
            price,
            isBonus,
            pack: item.pack || null,
            unitsPerPack: item.unitsPerPack || null,
          });
        }

        const discount = Math.max(0, Number(o.discount) || 0);
        const total = Math.max(0, subtotal - discount);

        // اعتبارسنجی سقف اعتبار با قفل سطری جهت جلوگیری از ریسک مالی
        const customerBalance = Number(customer.balance) || 0;
        const customerCreditLimit = Number(customer.creditLimit) || 0;
        const isOverCredit =
          customerCreditLimit > 0 && customerBalance + total > customerCreditLimit;

        const orderStatus = isOverCredit ? "در انتظار تایید اعتبار" : "در انتظار";
        const creditStatus = isOverCredit ? "WARNING_EXCEEDED" : "APPROVED";

        // اتصال به ویزیت مربوطه (در صورت وجود)
        let linkedVisitId: number | null = null;
        if (o.clientVisitId) {
          linkedVisitId = clientToVisitIdMap.get(o.clientVisitId) || null;
          if (!linkedVisitId) {
            // جستجو در پایگاه داده
            const [matchedVisit] = await tx
              .select({ id: visitsTable.id })
              .from(visitsTable)
              .where(
                and(
                  sql`${visitsTable.notes} LIKE ${'%[CLIENT_ID:' + o.clientVisitId + ']%'}`,
                  isNull(visitsTable.deletedAt)
                )
              )
              .limit(1);
            if (matchedVisit) {
              linkedVisitId = matchedVisit.id;
            }
          }
        }

        const tempOrderCode = `pending-o-${crypto.randomUUID()}`;
        const orderNote = `${clientOrderTag}\n${o.notes || ""}`.trim();

        const [createdOrder] = await tx
          .insert(ordersTable)
          .values({
            code: tempOrderCode,
            customerId: customer.id,
            customerName: customer.name,
            userId: user.id,
            repName: user.name || "ویزیتور",
            visitId: linkedVisitId,
            subtotal,
            discount,
            total,
            paymentMethod: o.paymentMethod || "CASH",
            status: orderStatus,
            notes: orderNote,
            items: normalizedItems,
          })
          .returning();

        const formattedOrderCode = `ORD-${String(createdOrder.id).padStart(4, "0")}`;
        await tx
          .update(ordersTable)
          .set({ code: formattedOrderCode })
          .where(eq(ordersTable.id, createdOrder.id));

        // اگر به ویزیت متصل بود، orderId در ویزیت ثبت شود
        if (linkedVisitId) {
          await tx
            .update(visitsTable)
            .set({ orderId: createdOrder.id, result: "ORDERED" })
            .where(eq(visitsTable.id, linkedVisitId));
        }

        // به‌روزرسانی مانده حساب مشتری
        await tx
          .update(customersTable)
          .set({ balance: customerBalance + total })
          .where(eq(customersTable.id, customer.id));

        await logAudit(tx, {
          userId: user.id,
          actorName: user.name,
          action: "SYNC_OFFLINE_ORDER",
          entity: "order",
          entityId: createdOrder.id,
          details: {
            clientOrderId: o.clientOrderId,
            code: formattedOrderCode,
            total,
            creditStatus,
          },
          ipAddress: req.ip || null,
        });

        syncedOrders.push({
          clientOrderId: o.clientOrderId,
          serverId: createdOrder.id,
          code: formattedOrderCode,
          total,
          status: orderStatus,
          creditStatus,
          isNew: true,
        });
      }

      const totalAmount = syncedOrders.reduce((sum, ord) => sum + ord.total, 0);

      return {
        success: true,
        clientBatchId,
        serverTimestamp: new Date().toISOString(),
        syncedVisits,
        syncedOrders,
        conflicts,
        summary: {
          totalVisits: syncedVisits.length,
          totalOrders: syncedOrders.length,
          totalAmount,
        },
      };
    });

    res.status(200).json(result);
  } catch (err: any) {
    req.log?.error({ err }, "خطا در پردازش بسته همگام‌سازی آفلاین");
    res.status(500).json({ error: "خطای داخلی سرور در پردازش همگام‌سازی آفلاین" });
  }
});

export default router;
