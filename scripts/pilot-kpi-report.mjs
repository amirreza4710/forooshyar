// scripts/pilot-kpi-report.mjs
// Live pilot KPI report for Forooshyar Plus, computed from farakhorasan_db.
//   node scripts/pilot-kpi-report.mjs               human-readable (markdown-ish)
//   node scripts/pilot-kpi-report.mjs --format json structured JSON (no NaN/Infinity)
//   node scripts/pilot-kpi-report.mjs --help
//
// Rules:
// - Every metric is computed from the live database; nothing is invented.
// - Pre-pilot partner baselines are NOT available in this system, so they are
//   always reported literally as PENDING_PARTNER_DATA — never fabricated.
// - Soft-deleted products (deletedAt != null) are excluded from stockout counts.
// - All ratios guard against zero denominators (0 instead of NaN/Infinity).
// DATABASE_URL must be set (no silent fallback).

import { db, sql } from "@workspace/db";

function printHelp() {
  console.log(`Forooshyar Plus — pilot-kpi-report.mjs

Usage:
  node scripts/pilot-kpi-report.mjs [--format json|markdown]
  node scripts/pilot-kpi-report.mjs --help

Prints live pilot KPIs (visits, orders, collections, stock, returns) from the
database. Pre-pilot baselines are marked PENDING_PARTNER_DATA. DATABASE_URL
must be set.`);
}

function safeRatio(numerator, denominator) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return 0;
  const value = numerator / denominator;
  return Number.isFinite(value) ? value : 0;
}

function round2(value) {
  const rounded = Math.round(value * 100) / 100;
  return Number.isFinite(rounded) ? rounded : 0;
}

async function computeKpis() {
  const [visits] = await db.execute(sql`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
           COUNT(*) FILTER (WHERE result = 'ORDERED')::int AS ordered
    FROM visits WHERE deleted_at IS NULL
  `).then((r) => r.rows);
  const [orders] = await db.execute(sql`
    SELECT COUNT(*)::int AS total,
           COALESCE(SUM(total), 0)::int AS total_sales,
           COUNT(*) FILTER (WHERE status = 'لغو شده')::int AS cancelled
    FROM orders WHERE deleted_at IS NULL
  `).then((r) => r.rows);
  const [products] = await db.execute(sql`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE stock <= 0)::int AS stockout,
           COUNT(*) FILTER (WHERE stock > 0 AND stock <= min_stock)::int AS low_stock
    FROM products WHERE deleted_at IS NULL
  `).then((r) => r.rows);
  const [collections] = await db.execute(sql`
    SELECT COUNT(*)::int AS total,
           COALESCE(SUM(amount) FILTER (WHERE status = 'CLEARED'), 0)::int AS cleared_total,
           COALESCE(SUM(amount) FILTER (WHERE status = 'PENDING'), 0)::int AS pending_total,
           COUNT(*) FILTER (WHERE status = 'CLEARED')::int AS cleared_count
    FROM collections WHERE deleted_at IS NULL
  `).then((r) => r.rows);
  const [returns] = await db.execute(sql`
    SELECT COALESCE(SUM(returned_amount), 0)::int AS returned_total,
           COALESCE(SUM(jsonb_array_length(returned_items)), 0)::int AS returned_lines
    FROM deliveries WHERE deleted_at IS NULL
  `).then((r) => r.rows);
  const [returnItems] = await db.execute(sql`
    SELECT COALESCE(SUM((item->>'qty')::int * (item->>'price')::int), 0)::int AS items_sum
    FROM deliveries d, jsonb_array_elements(d.returned_items) AS item
    WHERE d.deleted_at IS NULL
  `).then((r) => r.rows);

  const totalVisits = Number(visits.total);
  const completedVisits = Number(visits.completed);
  const orderedVisits = Number(visits.ordered);
  const totalOrders = Number(orders.total);
  const totalSales = Number(orders.total_sales);
  const stockoutCount = Number(products.stockout);
  const clearedTotal = Number(collections.cleared_total);
  const pendingTotal = Number(collections.pending_total);
  const returnedTotal = Number(returns.returned_total);

  const metrics = {
    totalVisits,
    completedVisits,
    orderedVisits,
    conversionRate: round2(safeRatio(orderedVisits, completedVisits)),
    conversion: round2(safeRatio(orderedVisits, completedVisits)),
    totalOrders,
    totalSales,
    cancelledOrders: Number(orders.cancelled),
    totalProducts: Number(products.total),
    stockoutCount,
    lowStockCount: Number(products.low_stock),
    clearedCollectionsTotal: clearedTotal,
    pendingCollectionsTotal: pendingTotal,
    collectionVelocity: round2(safeRatio(clearedTotal, clearedTotal + pendingTotal)),
    collectionRate: round2(safeRatio(clearedTotal, clearedTotal + pendingTotal)),
    totalReturns: returnedTotal,
    returnedLines: Number(returns.returned_lines),
    returnParity: returnedTotal === Number(returnItems.items_sum),
    returnRate: round2(safeRatio(returnedTotal, totalSales)),
  };

  return {
    generatedAt: new Date().toISOString(),
    metrics,
    baselines: {
      beforePilot: "PENDING_PARTNER_DATA",
      baselineNote: "Pre-pilot baselines are partner data that has not been provided; values are marked PENDING_PARTNER_DATA and never fabricated.",
    },
  };
}

function renderMarkdown(report) {
  const m = report.metrics;
  const lines = [
    "# Pilot KPI Report — Forooshyar Plus (فروشیار پلاس)",
    "",
    `Generated at: ${report.generatedAt}`,
    "",
    "## Visits (ویزیت‌ها)",
    `- Total visits: ${m.totalVisits}`,
    `- Completed visits: ${m.completedVisits}`,
    `- Ordered visits: ${m.orderedVisits}`,
    `- Conversion rate (نرخ تبدیل): ${m.conversionRate}`,
    "",
    "## Orders & Sales (سفارش‌ها و فروش)",
    `- Total orders: ${m.totalOrders}`,
    `- Total sales (ریال): ${m.totalSales}`,
    `- Cancelled orders: ${m.cancelledOrders}`,
    "",
    "## Stock (موجودی انبار)",
    `- Total products: ${m.totalProducts}`,
    `- Stockout count (ناموجودی): ${m.stockoutCount}`,
    `- Low-stock count: ${m.lowStockCount}`,
    "",
    "## Collections (وصول‌ها)",
    `- Cleared collections total (ریال): ${m.clearedCollectionsTotal}`,
    `- Pending collections total (ریال): ${m.pendingCollectionsTotal}`,
    `- Collection velocity (سرعت وصول): ${m.collectionVelocity}`,
    "",
    "## Returns (مرجوعی‌ها)",
    `- Total returns (ریال): ${m.totalReturns}`,
    `- Returned lines: ${m.returnedLines}`,
    `- Return parity (تطابق مرجوعی): ${m.returnParity ? "OK" : "MISMATCH"}`,
    `- Return rate: ${m.returnRate}`,
    "",
    "## Pre-pilot baselines",
    "- Before-pilot baseline: PENDING_PARTNER_DATA",
    "- Partner before/after comparison is not available yet; no baseline numbers are fabricated.",
  ];
  return lines.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(0);
  }
  if (!process.env.DATABASE_URL) {
    console.error("[KPI] DATABASE_URL is not set — refusing to report on an unknown database.");
    process.exit(1);
  }
  const formatIdx = args.indexOf("--format");
  const format = formatIdx >= 0 ? args[formatIdx + 1] : "markdown";
  if (!["json", "markdown"].includes(format)) {
    console.error(`[KPI] Unknown --format '${format}' (expected json or markdown).`);
    process.exit(1);
  }

  const report = await computeKpis();
  if (format === "json") {
    const text = JSON.stringify(report, null, 2);
    if (/\bNaN\b|\bInfinity\b/.test(text)) {
      console.error("[KPI] Refusing to emit non-finite KPI values.");
      process.exit(1);
    }
    console.log(text);
  } else {
    console.log(renderMarkdown(report));
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(`[KPI] Unexpected error: ${err.message}`);
  process.exit(1);
});
