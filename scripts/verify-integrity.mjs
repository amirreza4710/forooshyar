// scripts/verify-integrity.mjs
// Read-only integrity checks for the live farakhorasan_db.
//   pnpm run db:verify-integrity          exit 0 when healthy, 1 on any failure
//   pnpm run db:verify-integrity -- --help
//
// Checks (all SELECT-only, no locks, no writes):
//  1. Schema drift: live public tables match the shared 15-table recovery manifest.
//  2. No negative products.stock.
//  3. Order financial parity: total == subtotal - discount + vatAmount - sum(deliveries.returnedAmount)
//     for every non-deleted order (returns live on deliveries, not on orders).
//  4. Customer balance ledger: for every customer WITH at least one non-deleted,
//     non-cancelled order, balance == sum(order totals) - sum(CLEARED collections).
//     Customers without order history keep seeded opening balances, which have
//     no ledger backing by design, so they are reported as informational only.
//  5. Delivery return parity: returnedAmount == sum(returnedItems qty*price).
//  6. Referential orphans: orders, visits, collections, deliveries, targets,
//     user_organizations, and invoice_sequences must point at existing rows.
// DATABASE_URL must be set (no silent fallback).

import { db, sql } from "@workspace/db";
import { RECOVERY_MANIFEST, checkPublicSchemaDrift } from "./db-recovery-manifest.mjs";

function printHelp() {
  console.log(`Forooshyar Plus — verify-integrity.mjs

Usage:
  pnpm run db:verify-integrity           Run all read-only integrity checks
  pnpm run db:verify-integrity -- --help Show this help

Exit 0: all checks pass. Exit 1: at least one check failed (details on stdout).
DATABASE_URL must be set.`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(0);
  }
  if (!process.env.DATABASE_URL) {
    console.error("[INTEGRITY] DATABASE_URL is not set — refusing to check an unknown database.");
    process.exit(1);
  }

  const failures = [];
  const notes = [];
  const ok = (label, detail) => console.log(`  ✓ ${label}${detail ? ` — ${detail}` : ""}`);
  const bad = (label, detail) => {
    failures.push(`${label}: ${detail}`);
    console.log(`  ✗ ${label} — ${detail}`);
  };

  console.log("[INTEGRITY] Running read-only checks against live database...");

  // 0. Schema drift against shared recovery manifest
  {
    const { unmanagedTables, missingTables } = await checkPublicSchemaDrift(db);
    if (unmanagedTables.length > 0 || missingTables.length > 0) {
      const parts = [];
      if (unmanagedTables.length > 0) parts.push(`unmanaged: ${unmanagedTables.join(", ")}`);
      if (missingTables.length > 0) parts.push(`missing: ${missingTables.join(", ")}`);
      bad("schema-drift", `public schema diverges from recovery manifest (${parts.join("; ")})`);
    } else {
      ok("schema-drift", `all ${RECOVERY_MANIFEST.length} public tables match recovery manifest`);
    }
  }

  // 1. Negative stock
  {
    const res = await db.execute(
      sql`SELECT id, code, stock FROM products WHERE stock < 0 ORDER BY id LIMIT 10`,
    );
    if (res.rows.length > 0) {
      bad("negative-stock", `${res.rows.length} product(s) with stock < 0, e.g. id=${res.rows[0].id} stock=${res.rows[0].stock}`);
    } else {
      ok("negative-stock", "no product has stock < 0");
    }
  }

  // 2. Order financial parity
  {
    const res = await db.execute(sql`
      SELECT o.id, o.code, o.subtotal, o.discount, o.vat_amount, o.total,
             COALESCE(SUM(d.returned_amount), 0)::int AS returned_total
      FROM orders o
      LEFT JOIN deliveries d ON d.order_id = o.id AND d.deleted_at IS NULL
      WHERE o.deleted_at IS NULL
      GROUP BY o.id
      HAVING o.total <> o.subtotal - o.discount + o.vat_amount - COALESCE(SUM(d.returned_amount), 0)
      ORDER BY o.id LIMIT 10
    `);
    if (res.rows.length > 0) {
      const r = res.rows[0];
      const expected = Number(r.subtotal) - Number(r.discount) + Number(r.vat_amount) - Number(r.returned_total);
      bad(
        "order-parity",
        `${res.rows.length} order(s) with total != subtotal - discount + vatAmount - returnedAmount, e.g. order #${r.id}: total=${r.total}, expected=${expected}`,
      );
    } else {
      ok("order-parity", "every order total equals subtotal - discount + vatAmount - returnedAmount");
    }
  }

  // 3. Customer balance ledger (only customers with order history; see header note)
  {
    const res = await db.execute(sql`
      SELECT c.id, c.code, c.balance,
             COALESCE(SUM(o.total), 0)::int AS orders_total,
             COALESCE((
               SELECT SUM(amount) FROM collections
               WHERE customer_id = c.id AND deleted_at IS NULL AND status = 'CLEARED'
             ), 0)::int AS cleared_total
      FROM customers c
      JOIN orders o ON o.customer_id = c.id AND o.deleted_at IS NULL AND o.status <> 'لغو شده'
      GROUP BY c.id
      HAVING c.balance <> COALESCE(SUM(o.total), 0) - COALESCE((
               SELECT SUM(amount) FROM collections
               WHERE customer_id = c.id AND deleted_at IS NULL AND status = 'CLEARED'
             ), 0)
      ORDER BY c.id LIMIT 10
    `);
    if (res.rows.length > 0) {
      const r = res.rows[0];
      bad(
        "customer-balance",
        `${res.rows.length} customer(s) with balance drift, e.g. customer #${r.id}: balance=${r.balance}, expected=${Number(r.orders_total) - Number(r.cleared_total)}`,
      );
    } else {
      ok("customer-balance", "every customer with order history matches its ledger");
    }
    const seedRes = await db.execute(sql`
      SELECT COUNT(*)::int AS n FROM customers c
      WHERE NOT EXISTS (
        SELECT 1 FROM orders o
        WHERE o.customer_id = c.id AND o.deleted_at IS NULL AND o.status <> 'لغو شده'
      )
    `);
    notes.push(`${Number(seedRes.rows[0].n)} customer(s) without order history keep seeded opening balances (not ledger-checked)`);
  }

  // 4. Delivery return parity
  {
    const res = await db.execute(sql`
      SELECT id, code, returned_amount, returned_items FROM deliveries
      WHERE deleted_at IS NULL
    `);
    const mismatched = [];
    for (const d of res.rows) {
      const items = Array.isArray(d.returned_items) ? d.returned_items : [];
      const sum = items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
      if (Number(d.returned_amount) !== sum) mismatched.push({ id: d.id, returnedAmount: d.returned_amount, itemsSum: sum });
    }
    if (mismatched.length > 0) {
      const m = mismatched[0];
      bad("delivery-return-parity", `${mismatched.length} deliverie(s) with returnedAmount != sum(returnedItems), e.g. delivery #${m.id}: returnedAmount=${m.returnedAmount}, itemsSum=${m.itemsSum}`);
    } else {
      ok("delivery-return-parity", `${res.rows.length} deliverie(s) reconcile`);
    }
  }

  // 5. Referential orphans
  {
    const checks = [
      ["orders.visit_id", "SELECT o.id FROM orders o LEFT JOIN visits v ON v.id = o.visit_id WHERE o.visit_id IS NOT NULL AND v.id IS NULL LIMIT 5"],
      ["orders.customer_id", "SELECT o.id FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE c.id IS NULL LIMIT 5"],
      ["orders.user_id", "SELECT o.id FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE o.user_id IS NOT NULL AND u.id IS NULL LIMIT 5"],
      ["visits.customer_id", "SELECT v.id FROM visits v LEFT JOIN customers c ON c.id = v.customer_id WHERE c.id IS NULL LIMIT 5"],
      ["visits.user_id", "SELECT v.id FROM visits v LEFT JOIN users u ON u.id = v.user_id WHERE u.id IS NULL LIMIT 5"],
      ["collections.customer_id", "SELECT c.id FROM collections c LEFT JOIN customers cu ON cu.id = c.customer_id WHERE cu.id IS NULL LIMIT 5"],
      ["collections.order_id", "SELECT c.id FROM collections c LEFT JOIN orders o ON o.id = c.order_id WHERE c.order_id IS NOT NULL AND o.id IS NULL LIMIT 5"],
      ["collections.user_id", "SELECT c.id FROM collections c LEFT JOIN users u ON u.id = c.user_id WHERE u.id IS NULL LIMIT 5"],
      ["deliveries.order_id", "SELECT d.id FROM deliveries d LEFT JOIN orders o ON o.id = d.order_id WHERE o.id IS NULL LIMIT 5"],
      ["deliveries.customer_id", "SELECT d.id FROM deliveries d LEFT JOIN customers c ON c.id = d.customer_id WHERE c.id IS NULL LIMIT 5"],
      ["deliveries.driver_id", "SELECT d.id FROM deliveries d LEFT JOIN users u ON u.id = d.driver_id WHERE u.id IS NULL LIMIT 5"],
      ["targets.user_id", "SELECT t.id FROM targets t LEFT JOIN users u ON u.id = t.user_id WHERE u.id IS NULL LIMIT 5"],
      ["user_organizations.user_id", "SELECT uo.id FROM user_organizations uo LEFT JOIN users u ON u.id = uo.user_id WHERE u.id IS NULL LIMIT 5"],
      ["user_organizations.organization_id", "SELECT uo.id FROM user_organizations uo LEFT JOIN organizations o ON o.id = uo.organization_id WHERE o.id IS NULL LIMIT 5"],
      ["user_organizations.approved_by", "SELECT uo.id FROM user_organizations uo LEFT JOIN users u ON u.id = uo.approved_by WHERE uo.approved_by IS NOT NULL AND u.id IS NULL LIMIT 5"],
      ["invoice_sequences.organization_id", "SELECT iseq.organization_id AS id FROM invoice_sequences iseq LEFT JOIN organizations o ON o.id = iseq.organization_id WHERE o.id IS NULL LIMIT 5"],
    ];
    let orphanCount = 0;
    for (const [label, query] of checks) {
      const res = await db.execute(sql.raw(query));
      if (res.rows.length > 0) {
        orphanCount += res.rows.length;
        bad(`orphan:${label}`, `${res.rows.length} row(s) point at missing rows, e.g. id=${res.rows[0].id}`);
      }
    }
    if (orphanCount === 0) ok("orphans", "no dangling foreign keys in orders/visits/collections/deliveries/targets/user_organizations/invoice_sequences");
  }

  for (const note of notes) console.log(`  (i) ${note}`);
  if (failures.length > 0) {
    console.log(`[INTEGRITY] FAILED — ${failures.length} check(s) failed.`);
    process.exit(1);
  }
  console.log("[INTEGRITY] PASSED — all checks green.");
  process.exit(0);
}

main().catch((err) => {
  console.error(`[INTEGRITY] Unexpected error: ${err.message}`);
  process.exit(1);
});
