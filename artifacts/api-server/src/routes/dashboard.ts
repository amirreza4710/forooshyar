import { Router, type Request } from "express";
import { db, ordersTable, customersTable, productsTable, collectionsTable, visitsTable, targetsTable } from "@workspace/db";
import { sql, count, sum, isNull, and, eq, lte, ne, lt, gte, desc } from "drizzle-orm";
import { requireAuth, type JwtPayload } from "../lib/auth";
import { requireOrg, orgEq, type OrgRequest } from "../lib/org-scope";
import { isAccountantRole, isSupervisorOrAdminRole } from "../lib/ledger";

const router = Router();

const salesChartCache = new Map<
  string,
  { data: Array<{ label: string; value: number }>; expiry: number }
>();
const CACHE_TTL_MS = 5 * 60 * 1000;

export function invalidateDashboardCache(): void {
  salesChartCache.clear();
}

function canViewCompanyDashboard(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role);
}

async function computeExtraKpis(scopedUserId: number | null, orgId: number): Promise<{
  grossProfit: number;
  pendingOrdersCount: number;
  lowStockCount: number;
  bouncedChequesCount: number;
}> {
  let pendingOrdersCount = 0;
  let lowStockCount = 0;
  let bouncedChequesCount = 0;
  let grossProfit = 0;

  try {
    const [pendingRow] = await db
      .select({ count: count() })
      .from(ordersTable)
      .where(
        and(
          isNull(ordersTable.deletedAt),
          orgEq(ordersTable, orgId),
          eq(ordersTable.status, "در انتظار"),
          ...(scopedUserId !== null ? [eq(ordersTable.userId, scopedUserId)] : []),
        ),
      );
    pendingOrdersCount = Number(pendingRow?.count ?? 0) || 0;
  } catch {
    pendingOrdersCount = 0;
  }

  try {
    const [lowStockRow] = await db
      .select({ count: count() })
      .from(productsTable)
      .where(and(isNull(productsTable.deletedAt), orgEq(productsTable, orgId), lte(productsTable.stock, productsTable.minStock)));
    lowStockCount = Number(lowStockRow?.count ?? 0) || 0;
  } catch {
    lowStockCount = 0;
  }

  try {
    const [bouncedRow] = await db
      .select({ count: count() })
      .from(collectionsTable)
      .where(
        and(
          isNull(collectionsTable.deletedAt),
          orgEq(collectionsTable, orgId),
          eq(collectionsTable.status, "BOUNCED"),
          ...(scopedUserId !== null ? [eq(collectionsTable.userId, scopedUserId)] : []),
        ),
      );
    bouncedChequesCount = Number(bouncedRow?.count ?? 0) || 0;
  } catch {
    bouncedChequesCount = 0;
  }

  try {
    const [allProducts, activeOrders] = await Promise.all([
      db
        .select({ id: productsTable.id, costPrice: productsTable.costPrice })
        .from(productsTable)
        .where(and(isNull(productsTable.deletedAt), orgEq(productsTable, orgId))),
      db
        .select({ total: ordersTable.total, items: ordersTable.items })
        .from(ordersTable)
        .where(
          and(
            isNull(ordersTable.deletedAt),
            orgEq(ordersTable, orgId),
            ne(ordersTable.status, "لغو شده"),
            ...(scopedUserId !== null ? [eq(ordersTable.userId, scopedUserId)] : []),
          ),
        ),
    ]);

    const costMap = new Map<number, number>();
    for (const p of allProducts) {
      costMap.set(p.id, Number(p.costPrice ?? 0) || 0);
    }

    for (const o of activeOrders) {
      const items = Array.isArray(o.items)
        ? (o.items as Array<{ productId: number; qty: number }>)
        : [];
      const orderCogs = items.reduce(
        (acc, item) => acc + (Number(item.qty) || 0) * (costMap.get(item.productId) ?? 0),
        0,
      );
      grossProfit += (Number(o.total) || 0) - orderCogs;
    }
  } catch {
    grossProfit = 0;
  }

  return {
    grossProfit: Math.round(grossProfit),
    pendingOrdersCount,
    lowStockCount,
    bouncedChequesCount,
  };
}

router.get(
  "/dashboard/summary",
  requireAuth,
  requireOrg,
  async (req, res): Promise<void> => {
    const user = (req as Request & { user: JwtPayload }).user;
    const orgId = (req as OrgRequest).orgId;
    const scopedUserId = canViewCompanyDashboard(user?.role) ? null : (user?.id ?? null);
    const activeOrderFilter = and(
      isNull(ordersTable.deletedAt),
      orgEq(ordersTable, orgId),
      ne(ordersTable.status, "لغو شده"),
      ...(scopedUserId !== null ? [eq(ordersTable.userId, scopedUserId)] : []),
    );
    const recentOrderFilter = and(
      isNull(ordersTable.deletedAt),
      orgEq(ordersTable, orgId),
      ...(scopedUserId !== null ? [eq(ordersTable.userId, scopedUserId)] : []),
    );

    try {
      const [
        [salesRow],
        [orderCountRow],
        [customerCountRow],
        [productCountRow],
        recentOrders,
      ] = await Promise.all([
        db
          .select({ total: sum(ordersTable.total) })
          .from(ordersTable)
          .where(activeOrderFilter),
        db
          .select({ count: count() })
          .from(ordersTable)
          .where(activeOrderFilter),
        db
          .select({ count: count() })
          .from(customersTable)
          .where(and(isNull(customersTable.deletedAt), orgEq(customersTable, orgId))),
        db
          .select({ count: count() })
          .from(productsTable)
          .where(and(isNull(productsTable.deletedAt), orgEq(productsTable, orgId))),
        db
          .select()
          .from(ordersTable)
          .where(recentOrderFilter)
          .orderBy(sql`${ordersTable.createdAt} desc`)
          .limit(8),
      ]);

      const extraKpis = await computeExtraKpis(scopedUserId, orgId);

      const totalSalesRaw = salesRow?.total;
      const totalSales =
        totalSalesRaw === null || totalSalesRaw === undefined
          ? 0
          : Number(totalSalesRaw);

      res.json({
        totalSales: isNaN(totalSales) ? 0 : totalSales,
        ...extraKpis,
        orderCount: Number(orderCountRow?.count ?? 0) || 0,
        customerCount: Number(customerCountRow?.count ?? 0) || 0,
        productCount: Number(productCountRow?.count ?? 0) || 0,
        recentOrders: (recentOrders || []).map((o) => ({
          ...o,
          items: o.items as unknown[],
          createdAt: o.createdAt?.toISOString() ?? new Date().toISOString(),
        })),
      });
    } catch {
      res.json({
        totalSales: 0,
        grossProfit: 0,
        orderCount: 0,
        pendingOrdersCount: 0,
        customerCount: 0,
        productCount: 0,
        lowStockCount: 0,
        bouncedChequesCount: 0,
        recentOrders: [],
      });
    }
  },
);

router.get("/dashboard/sales-chart", requireAuth, requireOrg, async (req, res): Promise<void> => {
  const user = (req as Request & { user: JwtPayload }).user;
  const orgId = (req as OrgRequest).orgId;
  const scopedUserId = canViewCompanyDashboard(user?.role) ? null : (user?.id ?? null);
  const cacheKey = `org:${orgId}:` + (scopedUserId === null ? "all" : `user:${scopedUserId}`);

  const now = Date.now();
  const cached = salesChartCache.get(cacheKey);
  if (cached && now < cached.expiry) {
    res.json(cached.data);
    return;
  }

  const dayNames: Record<string, string> = {
    "0": "یکشنبه", "1": "دوشنبه", "2": "سه‌شنبه",
    "3": "چهارشنبه", "4": "پنجشنبه", "5": "جمعه", "6": "شنبه",
  };

  const defaultLabels = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "امروز"];

  try {
    const rows = await db
      .select({
        day: sql<string>`TO_CHAR(${ordersTable.createdAt} AT TIME ZONE 'Asia/Tehran', 'YYYY-MM-DD')`,
        total: sql<string>`COALESCE(SUM(${ordersTable.total}), 0)`,
      })
      .from(ordersTable)
      .where(
        and(
          sql`${ordersTable.createdAt} >= NOW() - INTERVAL '7 days'`,
          isNull(ordersTable.deletedAt),
          orgEq(ordersTable, orgId),
          ne(ordersTable.status, "لغو شده"),
          ...(scopedUserId !== null ? [eq(ordersTable.userId, scopedUserId)] : []),
        )
      )
      .groupBy(sql`1`)
      .orderBy(sql`1 ASC`);

    const mapped = rows
      .map((r) => {
        if (!r || !r.day) return null;
        const d = new Date(r.day);
        const parsedTotal = typeof r.total === "number" ? r.total : parseInt(String(r.total), 10);
        return {
          label: dayNames[String(d.getDay())] ?? r.day,
          value: isNaN(parsedTotal) ? 0 : parsedTotal,
        };
      })
      .filter((item): item is { label: string; value: number } => item !== null);

    const finalData = mapped.length === 0
      ? defaultLabels.map((label) => ({ label, value: 0 }))
      : mapped;

    salesChartCache.set(cacheKey, { data: finalData, expiry: now + CACHE_TTL_MS });
    res.json(finalData);
  } catch {
    res.json(defaultLabels.map((label) => ({ label, value: 0 })));
  }
});

router.get("/dashboard/morning-briefing", requireAuth, requireOrg, async (req, res): Promise<void> => {
  try {
    const user = (req as Request & { user: JwtPayload }).user;
    const orgId = (req as OrgRequest).orgId;
    const scopedUserId = canViewCompanyDashboard(user?.role) ? null : (user?.id ?? null);

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const expectedLinearPacingPercent = Math.min(100, Math.round((now.getDate() / daysInMonth) * 100));

    const collectionScope = scopedUserId !== null ? [eq(collectionsTable.userId, scopedUserId)] : [];
    const orderScope = scopedUserId !== null ? [eq(ordersTable.userId, scopedUserId)] : [];
    const targetScope = scopedUserId !== null ? [eq(targetsTable.userId, scopedUserId)] : [];
    const visitScope = scopedUserId !== null ? [eq(visitsTable.userId, scopedUserId)] : [];

    const [
      [overdueStats],
      topOverdueCollections,
      [monthSales],
      [monthTargets],
      todayVisits,
    ] = await Promise.all([
      db
        .select({
          count: count(),
          totalAmount: sum(collectionsTable.amount),
        })
        .from(collectionsTable)
        .where(
          and(
            isNull(collectionsTable.deletedAt),
            orgEq(collectionsTable, orgId),
            eq(collectionsTable.status, "PENDING"),
            lt(collectionsTable.dueDate, now),
            ...collectionScope,
          ),
        ),
      db
        .select({
          id: collectionsTable.id,
          code: collectionsTable.code,
          customerId: collectionsTable.customerId,
          customerName: collectionsTable.customerName,
          amount: collectionsTable.amount,
          dueDate: collectionsTable.dueDate,
          method: collectionsTable.method,
        })
        .from(collectionsTable)
        .where(
          and(
            isNull(collectionsTable.deletedAt),
            orgEq(collectionsTable, orgId),
            eq(collectionsTable.status, "PENDING"),
            lt(collectionsTable.dueDate, now),
            ...collectionScope,
          ),
        )
        .orderBy(desc(collectionsTable.amount))
        .limit(5),
      db
        .select({ total: sum(ordersTable.total) })
        .from(ordersTable)
        .where(
          and(
            isNull(ordersTable.deletedAt),
            orgEq(ordersTable, orgId),
            ne(ordersTable.status, "لغو شده"),
            gte(ordersTable.createdAt, startOfMonth),
            ...orderScope,
          ),
        ),
      db
        .select({ totalTarget: sum(targetsTable.targetAmount) })
        .from(targetsTable)
        .where(and(isNull(targetsTable.deletedAt), orgEq(targetsTable, orgId), ...targetScope)),
      db
        .select({
          status: visitsTable.status,
          result: visitsTable.result,
        })
        .from(visitsTable)
        .where(and(isNull(visitsTable.deletedAt), orgEq(visitsTable, orgId), gte(visitsTable.checkIn, startOfDay), ...visitScope)),
    ]);

    const achievedAmount = Number(monthSales?.total ?? 0) || 0;
    const totalTargetAmount = Number(monthTargets?.totalTarget ?? 0) || 0;
    const pacingPercent = totalTargetAmount > 0 ? Math.round((achievedAmount / totalTargetAmount) * 100) : 0;

    const totalVisitsToday = todayVisits.length;
    const completedVisitsToday = todayVisits.filter((v) => v.status === "COMPLETED").length;
    const inProgressVisitsToday = todayVisits.filter((v) => v.status === "IN_PROGRESS").length;
    const orderedVisitsToday = todayVisits.filter((v) => v.result === "ORDERED").length;
    const complianceRatePercent =
      totalVisitsToday > 0 ? Math.round((completedVisitsToday / totalVisitsToday) * 100) : 0;

    res.json({
      generatedAt: now.toISOString(),
      overdueCollections: {
        count: Number(overdueStats?.count ?? 0) || 0,
        totalAmount: Number(overdueStats?.totalAmount ?? 0) || 0,
        items: topOverdueCollections.map((c) => ({
          ...c,
          dueDate: c.dueDate ? c.dueDate.toISOString() : null,
        })),
      },
      targetsPacing: {
        achievedAmount,
        totalTargetAmount,
        pacingPercent,
        expectedLinearPacingPercent,
        onTrack: pacingPercent >= expectedLinearPacingPercent,
      },
      visitCompliance: {
        totalVisitsToday,
        completedVisitsToday,
        inProgressVisitsToday,
        orderedVisitsToday,
        complianceRatePercent,
      },
    });
  } catch (err) {
    res.status(500).json({ error: "خطا در محاسبه گزارش صبحگاهی" });
  }
});

export default router;
