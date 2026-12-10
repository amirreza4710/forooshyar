import {
  db,
  collectionsTable,
  ordersTable,
  usersTable,
  visitsTable,
} from "@workspace/db";
import { and, eq, gte, isNull, ne } from "drizzle-orm";
import { orgEq } from "../lib/org-scope";
import { logAudit } from "../lib/audit";
import { broadcast } from "../lib/notifications";
import { isSalesRepRole } from "../lib/ledger";

export type AutomationWorkflowId = "AUT-F01" | "AUT-F02" | "AUT-F03";

export const ALL_AUTOMATION_WORKFLOWS: AutomationWorkflowId[] = [
  "AUT-F01",
  "AUT-F02",
  "AUT-F03",
];

export interface AutomationWorkflowResult {
  workflow: AutomationWorkflowId;
  action: string;
  auditLogged: boolean;
  notified: boolean;
  summary: string;
  metrics: Record<string, unknown>;
}

export interface AutomationRunOptions {
  workflows?: AutomationWorkflowId[];
  inactivityHours?: number;
  reminderLookaheadHours?: number;
  actorUserId?: number | null;
  actorName: string;
  ipAddress?: string | null;
  /** سازمان فعال درخواست‌کننده؛ وقتی داده شود همه خواندن‌ها به آن محدود می‌شود. */
  orgId?: number;
}

export interface AutomationRunResult {
  executedAt: string;
  executedBy: string;
  results: AutomationWorkflowResult[];
}

/**
 * اجرای گردش‌کارهای اتوماسیون گزارش‌محور و غیرمخرب (AUT-F01..F03)
 * این سرویس هیچ‌گونه تغییر داده‌ای روی سفارش‌ها، موجودی انبار، مشتریان، پورسانت‌ها یا وصولی‌ها انجام نمی‌دهد
 * و صرفاً گزارش و هشدارها را در audit_logs ثبت و از طریق SSE اطلاع‌رسانی می‌کند.
 */
export async function runAutomationWorkflows(
  options: AutomationRunOptions,
): Promise<AutomationRunResult> {
  const now = new Date();
  const requested =
    options.workflows && options.workflows.length > 0
      ? Array.from(new Set(options.workflows))
      : ALL_AUTOMATION_WORKFLOWS;

  const orgId = options.orgId;
  const orgFilter = (table: Parameters<typeof orgEq>[0]) =>
    orgId !== undefined ? [orgEq(table, orgId)] : [];

  const inactivityHours = Math.max(1, Math.min(720, options.inactivityHours ?? 24));
  const reminderLookaheadHours = Math.max(
    1,
    Math.min(720, options.reminderLookaheadHours ?? 48),
  );

  const results: AutomationWorkflowResult[] = [];

  for (const wf of requested) {
    if (wf === "AUT-F01") {
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      const [todayOrders, todayVisits, todayCollections] = await Promise.all([
        db
          .select({ total: ordersTable.total })
          .from(ordersTable)
          .where(
            and(
              isNull(ordersTable.deletedAt),
              ne(ordersTable.status, "لغو شده"),
              gte(ordersTable.createdAt, startOfDay),
              ...orgFilter(ordersTable),
            ),
          ),
        db
          .select({ status: visitsTable.status, result: visitsTable.result })
          .from(visitsTable)
          .where(
            and(isNull(visitsTable.deletedAt), gte(visitsTable.checkIn, startOfDay), ...orgFilter(visitsTable)),
          ),
        db
          .select({ amount: collectionsTable.amount })
          .from(collectionsTable)
          .where(
            and(
              isNull(collectionsTable.deletedAt),
              eq(collectionsTable.status, "CLEARED"),
              gte(collectionsTable.createdAt, startOfDay),
              ...orgFilter(collectionsTable),
            ),
          ),
      ]);

      const ordersCount = todayOrders.length;
      const ordersTotal = todayOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
      const visitsTotal = todayVisits.length;
      const visitsCompleted = todayVisits.filter((v) => v.status === "COMPLETED").length;
      const visitsOrdered = todayVisits.filter((v) => v.result === "ORDERED").length;
      const clearedCollectionsCount = todayCollections.length;
      const clearedCollectionsTotal = todayCollections.reduce(
        (s, c) => s + (Number(c.amount) || 0),
        0,
      );

      const metrics = {
        date: startOfDay.toISOString().slice(0, 10),
        ordersCount,
        ordersTotal,
        visitsTotal,
        visitsCompleted,
        visitsOrdered,
        clearedCollectionsCount,
        clearedCollectionsTotal,
      };
      const summary = `خلاصه روزانه (AUT-F01): ${ordersCount} سفارش (${ordersTotal.toLocaleString("fa-IR")} ریال)، ${visitsCompleted}/${visitsTotal} ویزیت تکمیل‌شده، ${clearedCollectionsCount} وصولی تسویه‌شده (${clearedCollectionsTotal.toLocaleString("fa-IR")} ریال).`;

      await logAudit(db, {
        userId: options.actorUserId ?? null,
        organizationId: orgId ?? null,
        actorName: options.actorName,
        action: "AUT_F01_DAILY_SUMMARY",
        entity: "automation",
        entityId: "AUT-F01",
        details: { summary, ...metrics },
        ipAddress: options.ipAddress ?? null,
      });

      broadcast({
        type: "automation_daily_summary",
        message: summary,
        actor: options.actorName,
        meta: { workflow: "AUT-F01", ...metrics },
      });

      results.push({
        workflow: "AUT-F01",
        action: "AUT_F01_DAILY_SUMMARY",
        auditLogged: true,
        notified: true,
        summary,
        metrics,
      });
    } else if (wf === "AUT-F02") {
      const cutoffTs = now.getTime() - inactivityHours * 3600_000;

      const [allUsers, allVisits] = await Promise.all([
        db.select().from(usersTable).where(and(isNull(usersTable.deletedAt), ...orgFilter(usersTable))),
        db
          .select({ userId: visitsTable.userId, checkIn: visitsTable.checkIn })
          .from(visitsTable)
          .where(and(isNull(visitsTable.deletedAt), ...orgFilter(visitsTable))),
      ]);

      const latestVisitByRep = new Map<number, number>();
      for (const v of allVisits) {
        const ts = v.checkIn.getTime();
        const prev = latestVisitByRep.get(v.userId) ?? 0;
        if (ts > prev) latestVisitByRep.set(v.userId, ts);
      }

      const salesReps = allUsers.filter((u) => isSalesRepRole(u.role));
      const inactiveReps: Array<{ id: number; name: string; lastCheckInAt: string | null }> = [];

      for (const rep of salesReps) {
        const lastCheckInTs = latestVisitByRep.get(rep.id);
        const isInactive =
          (lastCheckInTs !== undefined && lastCheckInTs < cutoffTs) ||
          (lastCheckInTs === undefined && rep.createdAt.getTime() < cutoffTs);
        if (isInactive) {
          inactiveReps.push({
            id: rep.id,
            name: rep.name,
            lastCheckInAt: lastCheckInTs ? new Date(lastCheckInTs).toISOString() : null,
          });
        }
      }

      const metrics = {
        inactivityHours,
        totalSalesReps: salesReps.length,
        inactiveCount: inactiveReps.length,
        inactiveRepIds: inactiveReps.map((r) => r.id),
      };
      const summary =
        inactiveReps.length > 0
          ? `پایش فعالیت ویزیتورها (AUT-F02): ${inactiveReps.length} ویزیتور در ${inactivityHours} ساعت گذشته چک‌این ثبت نکرده‌اند.`
          : `پایش فعالیت ویزیتورها (AUT-F02): تمامی ${salesReps.length} ویزیتور در بازه ${inactivityHours} ساعت اخیر فعال بوده‌اند.`;

      await logAudit(db, {
        userId: options.actorUserId ?? null,
        organizationId: orgId ?? null,
        actorName: options.actorName,
        action: "AUT_F02_REP_INACTIVITY",
        entity: "automation",
        entityId: "AUT-F02",
        details: { summary, ...metrics },
        ipAddress: options.ipAddress ?? null,
      });

      const notified = inactiveReps.length > 0;
      if (notified) {
        broadcast({
          type: "automation_rep_inactivity",
          message: summary,
          actor: options.actorName,
          meta: { workflow: "AUT-F02", ...metrics },
        });
      }

      results.push({
        workflow: "AUT-F02",
        action: "AUT_F02_REP_INACTIVITY",
        auditLogged: true,
        notified,
        summary,
        metrics,
      });
    } else if (wf === "AUT-F03") {
      const dueCutoff = new Date(now.getTime() + reminderLookaheadHours * 3600_000);

      const activeCollections = await db
        .select({
          id: collectionsTable.id,
          code: collectionsTable.code,
          customerId: collectionsTable.customerId,
          customerName: collectionsTable.customerName,
          amount: collectionsTable.amount,
          status: collectionsTable.status,
          dueDate: collectionsTable.dueDate,
        })
        .from(collectionsTable)
        .where(and(isNull(collectionsTable.deletedAt), ...orgFilter(collectionsTable)));

      const reminders = activeCollections.filter(
        (c) =>
          c.status === "BOUNCED" ||
          (c.status === "PENDING" && c.dueDate !== null && c.dueDate <= dueCutoff),
      );

      const bouncedCount = reminders.filter((c) => c.status === "BOUNCED").length;
      const dueSoonOrOverdueCount = reminders.filter((c) => c.status === "PENDING").length;
      const totalAmount = reminders.reduce((s, c) => s + (Number(c.amount) || 0), 0);
      const sampleIds = reminders.slice(0, 20).map((c) => c.id);

      const metrics = {
        reminderLookaheadHours,
        reminderCount: reminders.length,
        bouncedCount,
        dueSoonOrOverdueCount,
        totalAmount,
        sampleIds,
      };
      const summary =
        reminders.length > 0
          ? `یادآور وصول مطالبات (AUT-F03): ${reminders.length} فقره چک/مطالبه نیازمند پیگیری (${bouncedCount} برگشتی، ${dueSoonOrOverdueCount} سررسیدشده یا نزدیک سررسید) به مبلغ ${totalAmount.toLocaleString("fa-IR")} ریال.`
          : `یادآور وصول مطالبات (AUT-F03): چک برگشتی یا سررسید نزدیک تا ${reminderLookaheadHours} ساعت آینده وجود ندارد.`;

      await logAudit(db, {
        userId: options.actorUserId ?? null,
        organizationId: orgId ?? null,
        actorName: options.actorName,
        action: "AUT_F03_COLLECTION_REMINDER",
        entity: "automation",
        entityId: "AUT-F03",
        details: { summary, ...metrics },
        ipAddress: options.ipAddress ?? null,
      });

      const notified = reminders.length > 0;
      if (notified) {
        broadcast({
          type: "automation_collection_reminder",
          message: summary,
          actor: options.actorName,
          meta: { workflow: "AUT-F03", ...metrics },
        });
      }

      results.push({
        workflow: "AUT-F03",
        action: "AUT_F03_COLLECTION_REMINDER",
        auditLogged: true,
        notified,
        summary,
        metrics,
      });
    }
  }

  return {
    executedAt: now.toISOString(),
    executedBy: options.actorName,
    results,
  };
}

let schedulerStarted = false;

export function startAutomationScheduler(): void {
  if (schedulerStarted) return;
  if (
    process.env.NODE_ENV === "test" ||
    process.env.ENABLE_AUTOMATION_SCHEDULER !== "true"
  ) {
    return;
  }

  schedulerStarted = true;
  const intervalMs = 60 * 60 * 1000;
  setInterval(() => {
    void runAutomationWorkflows({
      workflows: ALL_AUTOMATION_WORKFLOWS,
      actorUserId: null,
      actorName: "سیستم اتوماسیون زمان‌بندی‌شده",
      ipAddress: "127.0.0.1",
    }).catch((err) => {
      console.error("[AutomationScheduler] Error running scheduled workflows:", err);
    });
  }, intervalMs).unref();
}
