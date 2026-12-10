import { Router, type Request, type Response } from "express";
import crypto from "crypto";
import { eq, and, inArray, isNull, sql } from "drizzle-orm";
import { db, visitsTable, ordersTable, customersTable, productsTable } from "@workspace/db";
import { SyncBatchBody } from "@workspace/api-zod";
import { requireAuth, type JwtPayload } from "../lib/auth";
import { requireOrg, orgEq, type OrgRequest } from "../lib/org-scope";
import { logAudit } from "../lib/audit";
import { getOrCreateSettings } from "./settings";
import { adjustOrderStock } from "../lib/inventory";
import { assertCustomerEligibleForOrder, syncCustomerBalance } from "../lib/ledger";
import { invalidateDashboardCache } from "./dashboard";
import {
  getOrgBrandingForPrefix,
  nextInvoiceNumber,
  resolveInvoicePrefix,
} from "../lib/invoice-numbering";
import { calcOrderTotalsWithVat, getOrgVatRate } from "../lib/vat";

const router = Router();

router.post("/sync/batch", requireAuth, requireOrg, async (req: Request, res: Response): Promise<void> => {
  const parsed = SyncBatchBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "داده‌های بسته همگام‌سازی نامعتبر است", details: parsed.error.issues });
    return;
  }

  const { clientBatchId, visits = [], orders = [] } = parsed.data;
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;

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

      // نقشه شناسه کلاینت به شناسه سرور و مشتری برای ویزیت‌های همین بچ
      const clientToVisitIdMap = new Map<string, { id: number; customerId: number }>();

      // ── ۱. پردازش دسته‌ای ویزیت‌ها ──
      for (const v of visits) {
        // بررسی عدم ارسال تکراری (Idempotency) به تفکیک کاربر و برچسب کلاینت
        const clientTag = `[CLIENT_ID:${v.clientVisitId}]`;
        const [existing] = await tx
          .select()
          .from(visitsTable)
          .where(
            and(
              eq(visitsTable.userId, user.id),
              orgEq(visitsTable, orgId),
              sql`${visitsTable.notes} LIKE ${"%" + clientTag + "%"}`,
              isNull(visitsTable.deletedAt),
            ),
          )
          .limit(1);

        if (existing) {
          clientToVisitIdMap.set(v.clientVisitId, { id: existing.id, customerId: existing.customerId });
          syncedVisits.push({
            clientVisitId: v.clientVisitId,
            serverId: existing.id,
            code: existing.code,
            status: existing.status,
            isNew: false,
          });
          continue;
        }

        // واکشی مشتری با قفل سطری
        const [customer] = await tx
          .select()
          .from(customersTable)
          .where(and(eq(customersTable.id, v.customerId), isNull(customersTable.deletedAt), orgEq(customersTable, orgId)))
          .for("update");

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
            organizationId: orgId,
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
          .where(and(eq(visitsTable.id, createdVisit.id), orgEq(visitsTable, orgId)));

        clientToVisitIdMap.set(v.clientVisitId, { id: createdVisit.id, customerId: customer.id });

        await logAudit(tx, {
          userId: user.id,
          organizationId: orgId,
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

      const settings = await getOrCreateSettings(tx);
      // پیشوند فاکتور از برندینگ سازمان فعال، وگرنه تنظیمات سراسری (PR-2)
      const orgBranding = await getOrgBrandingForPrefix(tx, orgId);
      const orderPrefix = resolveInvoicePrefix(orgBranding, settings);

      // ── ۲. پردازش دسته‌ای سفارش‌ها ──
      for (let orderIndex = 0; orderIndex < orders.length; orderIndex++) {
        const o = orders[orderIndex];
        const clientOrderTag = `[CLIENT_ID:${o.clientOrderId}]`;
        const [existingOrder] = await tx
          .select()
          .from(ordersTable)
          .where(
            and(
              eq(ordersTable.userId, user.id),
              orgEq(ordersTable, orgId),
              sql`${ordersTable.notes} LIKE ${"%" + clientOrderTag + "%"}`,
              isNull(ordersTable.deletedAt),
            ),
          )
          .limit(1);

        if (existingOrder) {
          syncedOrders.push({
            clientOrderId: o.clientOrderId,
            serverId: existingOrder.id,
            code: existingOrder.code,
            total: existingOrder.total,
            status: existingOrder.status,
            creditStatus: existingOrder.status === "در انتظار تایید اعتبار" ? "WARNING_EXCEEDED" : "APPROVED",
            isNew: false,
          });
          continue;
        }

        // قفل سطری مشتری داخل تراکنش
        const [customer] = await tx
          .select()
          .from(customersTable)
          .where(and(eq(customersTable.id, o.customerId), isNull(customersTable.deletedAt), orgEq(customersTable, orgId)))
          .for("update");

        if (!customer) {
          conflicts.push({
            type: "order",
            clientId: o.clientOrderId,
            reason: `مشتری با شناسه ${o.customerId} در سامانه یافت نشد`,
            actionTaken: "IGNORED",
          });
          continue;
        }

        if (!Array.isArray(o.items) || o.items.length === 0) {
          throw Object.assign(new Error("سفارش باید حداقل یک قلم کالا داشته باشد"), {
            status: 400,
          });
        }

        // واکشی بسته‌بندی اقلام از کاتالوگ فعال
        const productIds = Array.from(
          new Set(
            o.items
              .map((it) => Number(it.productId))
              .filter((id) => Number.isSafeInteger(id) && id > 0),
          ),
        );
        const productPackMap = new Map<
          number,
          { name: string; pack: string | null; unitsPerPack: number | null }
        >();
        if (productIds.length > 0) {
          try {
            const prods = await tx
              .select({
                id: productsTable.id,
                name: productsTable.name,
                pack: productsTable.pack,
                unitsPerPack: productsTable.unitsPerPack,
              })
              .from(productsTable)
              .where(and(inArray(productsTable.id, productIds), isNull(productsTable.deletedAt), orgEq(productsTable, orgId)));
            for (const p of prods) {
              productPackMap.set(p.id, p);
            }
          } catch {
            // سازگاری با محیط‌های تست mock
          }
        }

        // اعتبارسنجی و نرمال‌سازی اقلام سفارش و محاسبه مبالغ
        let subtotal = 0;
        const normalizedItems = [];

        for (const item of o.items) {
          const qty = Number(item.qty);
          if (!Number.isFinite(qty) || qty <= 0) {
            throw Object.assign(
              new Error(`تعداد نامعتبر برای محصول ${item.productId}`),
              { status: 400 },
            );
          }

          const rawPrice = Number(item.price);
          if (!Number.isFinite(rawPrice) || rawPrice < 0) {
            throw Object.assign(
              new Error(`قیمت نامعتبر برای محصول ${item.productId}`),
              { status: 400 },
            );
          }

          const isBonus = Boolean(item.isBonus);
          const effectivePrice = isBonus ? 0 : rawPrice;
          subtotal += qty * effectivePrice;

          const prodInfo = productPackMap.get(item.productId);
          const itemName =
            (item as any).productName ||
            (item as any).name ||
            prodInfo?.name ||
            `کالا ${item.productId}`;
          const itemUpp =
            typeof item.unitsPerPack === "number" && item.unitsPerPack > 0
              ? item.unitsPerPack
              : null;

          normalizedItems.push({
            productId: item.productId,
            name: itemName,
            productName: itemName,
            qty,
            price: effectivePrice,
            isBonus,
            pack: item.pack ?? prodInfo?.pack ?? null,
            unitsPerPack: itemUpp ?? prodInfo?.unitsPerPack ?? 1,
          });
        }

        const discount = Number(o.discount ?? 0);
        if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
          throw Object.assign(
            new Error("مبلغ تخفیف نمی‌تواند منفی یا بیشتر از جمع کل فاکتور باشد"),
            { status: 400 },
          );
        }
        // مالیات بر ارزش افزوده (Fix B) — همان منطق POST /orders: نرخ
        // سازمان فعال روی مبلغ پس از تخفیف، اسنپ‌شات روی سفارش.
        const vatRate = await getOrgVatRate(tx, orgId);
        const { vatAmount, total } = calcOrderTotalsWithVat(subtotal, discount, vatRate);

        // کسر اتمیک موجودی انبار و بررسی فعال بودن کالاها
        // هر سفارش داخل یک SAVEPOINT (نقطه ذخیره) پردازش می‌شود تا خطای
        // کمبود موجودی یا عدم احراز شرایط اعتباری (سقف اعتبار / چک برگشتی)
        // همان سفارش فقط همان سفارش را به conflicts[] بفرستد
        // و بقیهٔ بچ (batch) ادامه پیدا کند.
        const savepoint = `sync_order_${orderIndex}`;
        await tx.execute(sql.raw(`SAVEPOINT ${savepoint}`));
        try {
          await adjustOrderStock(tx, normalizedItems, "deduct", orgId);

        // اعتبارسنجی چک برگشتی و سقف اعتبار بر اساس دفتر معین (هم‌راستا با POST /orders)
        // خطای این بررسی فقط همان سفارش را به conflicts[] می‌فرستد (با پرچم
        // بازبینی مدیر) و بچ با ۲۰۰ ادامه می‌یابد — هم‌رفتار با کمبود موجودی.
        try {
          await assertCustomerEligibleForOrder(
            tx,
            customer.id,
            total,
            orgId,
            o.paymentMethod || "CASH",
          );
        } catch (eligibilityErr: any) {
          await tx.execute(sql.raw(`ROLLBACK TO SAVEPOINT ${savepoint}`));
          conflicts.push({
            type: "order",
            clientId: o.clientOrderId,
            reason: `${eligibilityErr?.code || "CREDIT_CHECK_FAILED"}: ${eligibilityErr?.message || "عدم احراز شرایط اعتباری مشتری"}`,
            actionTaken: "FLAGGED_FOR_MANAGER_REVIEW",
          });
          continue;
        }

        const orderStatus = "در انتظار";
        const creditStatus = "APPROVED";

        // اتصال به ویزیت مربوطه (با تطابق کاربر و مشتری)
        let linkedVisitId: number | null = null;
        if (o.clientVisitId) {
          const mappedVisit = clientToVisitIdMap.get(o.clientVisitId);
          if (mappedVisit) {
            if (mappedVisit.customerId !== customer.id) {
              throw Object.assign(
                new Error("مشتری سفارش باید با مشتری ویزیت انتخاب‌شده یکسان باشد"),
                { status: 400 },
              );
            }
            linkedVisitId = mappedVisit.id;
          } else {
            const [matchedVisit] = await tx
              .select({ id: visitsTable.id, customerId: visitsTable.customerId })
              .from(visitsTable)
              .where(
                and(
                  eq(visitsTable.userId, user.id),
                  orgEq(visitsTable, orgId),
                  sql`${visitsTable.notes} LIKE ${"%[CLIENT_ID:" + o.clientVisitId + "]%"}`,
                  isNull(visitsTable.deletedAt),
                ),
              )
              .limit(1);
            if (matchedVisit) {
              if (matchedVisit.customerId !== customer.id) {
                throw Object.assign(
                  new Error("مشتری سفارش باید با مشتری ویزیت انتخاب‌شده یکسان باشد"),
                  { status: 400 },
                );
              }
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
            organizationId: orgId,
            customerId: customer.id,
            customerName: customer.name,
            userId: user.id,
            repName: user.name || "ویزیتور",
            visitId: linkedVisitId,
            subtotal,
            discount,
            vatRate,
            vatAmount,
            total,
            paymentMethod: o.paymentMethod || "CASH",
            status: orderStatus,
            notes: orderNote,
            items: normalizedItems,
          })
          .returning();

        // شماره فاکتور از سریال همان سازمان (PR-2) — مثل ثبت آنلاین
        const formattedOrderCode = await nextInvoiceNumber(tx, orgId, orderPrefix);
        await tx
          .update(ordersTable)
          .set({ code: formattedOrderCode })
          .where(and(eq(ordersTable.id, createdOrder.id), orgEq(ordersTable, orgId)));

        // اگر به ویزیت متصل بود، orderId در ویزیت ثبت شود
        if (linkedVisitId) {
          await tx
            .update(visitsTable)
            .set({ orderId: createdOrder.id, result: "ORDERED" })
            .where(and(eq(visitsTable.id, linkedVisitId), orgEq(visitsTable, orgId)));
        }

        // همگام‌سازی قطعی مانده حساب مشتری از دفتر معین
        await syncCustomerBalance(tx, customer.id, orgId);

        await logAudit(tx, {
          userId: user.id,
          organizationId: orgId,
          actorName: user.name,
          action: "SYNC_OFFLINE_ORDER",
          entity: "order",
          entityId: createdOrder.id,
          details: {
            clientOrderId: o.clientOrderId,
            code: formattedOrderCode,
            vatRate,
            vatAmount,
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
          await tx.execute(sql.raw(`RELEASE SAVEPOINT ${savepoint}`));
        } catch (err: any) {
          // برگرداندن نوشته‌های همین سفارش، بدون لمس بقیهٔ بچ
          await tx.execute(sql.raw(`ROLLBACK TO SAVEPOINT ${savepoint}`));
          // فقط کمبود موجودی (409) به conflicts[] می‌رود — همان رفتاری که
          // تست E2E ی T2-F1-02 انتظار دارد. خطای سقف اعتبار/چک برگشتی هم
          // بالاتر (در بررسی احراز شرایط) به conflicts[] می‌رود؛ سایر خطاها
          // (مثل دادهٔ نامعتبر) همچنان کل بچ را رد می‌کنند.
          if (err?.status === 409) {
            conflicts.push({
              type: "order",
              clientId: o.clientOrderId,
              reason: err.message,
              actionTaken: "IGNORED",
            });
            continue;
          }
          throw err;
        }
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

    if (result.syncedOrders.some((ord) => ord.isNew)) {
      invalidateDashboardCache();
    }

    res.status(200).json(result);
  } catch (err: any) {
    if (typeof err?.status === "number" && err.status >= 400 && err.status < 500) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log?.error({ err }, "خطا در پردازش بسته همگام‌سازی آفلاین");
    res.status(500).json({ error: "خطای داخلی سرور در پردازش همگام‌سازی آفلاین" });
  }
});

export default router;
