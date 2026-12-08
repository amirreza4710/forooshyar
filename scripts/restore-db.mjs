// scripts/restore-db.mjs
// Restore farakhorasan_db from a backup-db.mjs JSON snapshot, transactionally,
// or reset it to a fresh seeded state. Must run under tsx (it imports the
// TypeScript @workspace/db source, which plain node cannot resolve). Usage:
//   pnpm --filter @workspace/scripts run restore <backup-file.json>
//   pnpm --filter @workspace/scripts run restore --seed
//   node scripts/restore-db.mjs --help
//
// Safety: the snapshot is fully parsed and validated BEFORE any mutation, and
// the truncate+insert runs inside a single transaction, so a corrupt snapshot
// or a failed insert leaves the database untouched (exit non-zero).

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  db,
  sql,
  usersTable,
  refreshTokensTable,
  customersTable,
  productsTable,
  ordersTable,
  visitsTable,
  targetsTable,
  collectionsTable,
  deliveriesTable,
  auditLogsTable,
  settingsTable,
} from "@workspace/db";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const TABLE_MAP = {
  users: usersTable,
  refresh_tokens: refreshTokensTable,
  customers: customersTable,
  products: productsTable,
  orders: ordersTable,
  visits: visitsTable,
  targets: targetsTable,
  collections: collectionsTable,
  deliveries: deliveriesTable,
  audit_logs: auditLogsTable,
  settings: settingsTable,
};

// FK-safe insert order (parents before children).
const INSERT_ORDER = [
  "users",
  "settings",
  "customers",
  "products",
  "refresh_tokens",
  "visits",
  "orders",
  "targets",
  "collections",
  "deliveries",
  "audit_logs",
];

// Columns that hold timestamps (backup JSON stores them as ISO strings).
const TIMESTAMP_COLUMNS = {
  users: ["createdAt", "deletedAt"],
  refresh_tokens: ["expiresAt", "revokedAt", "createdAt"],
  customers: ["createdAt", "deletedAt"],
  products: ["createdAt", "deletedAt"],
  orders: ["createdAt", "deletedAt"],
  visits: ["checkIn", "checkOut", "createdAt", "deletedAt"],
  targets: ["startDate", "endDate", "createdAt", "deletedAt"],
  collections: ["dueDate", "createdAt", "deletedAt"],
  deliveries: ["deliveredAt", "createdAt", "deletedAt"],
  audit_logs: ["createdAt"],
  settings: ["updatedAt"],
};

function fail(message) {
  console.error(`[RESTORE] ${message}`);
  process.exit(1);
}

function printHelp() {
  console.log(`Forooshyar Plus — restore-db.mjs

Usage:
  node scripts/restore-db.mjs <backup-file.json>   Restore a backup-db.mjs snapshot
  node scripts/restore-db.mjs --seed               Reset DB to a fresh seeded state
  node scripts/restore-db.mjs --help               Show this help

The snapshot is validated (meta + data with all 11 tables, counts matching
row arrays) before any mutation, and the restore runs in a single transaction.
DATABASE_URL must be set (no silent fallback).`);
}

function normalizeRows(tableName, rows) {
  const tsCols = new Set(TIMESTAMP_COLUMNS[tableName] || []);
  return rows.map((row) => {
    const out = { ...row };
    for (const col of tsCols) {
      if (typeof out[col] === "string" && out[col]) out[col] = new Date(out[col]);
    }
    return out;
  });
}

function validateSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return "Snapshot root must be a JSON object";
  }
  if (!snapshot.meta || typeof snapshot.meta !== "object" || !snapshot.meta.tables) {
    return "Snapshot is missing meta.tables";
  }
  if (!snapshot.data || typeof snapshot.data !== "object") {
    return "Snapshot is missing data";
  }
  for (const name of Object.keys(TABLE_MAP)) {
    if (!Array.isArray(snapshot.data[name])) {
      return `Snapshot data.${name} must be an array`;
    }
    const expected = snapshot.meta.tables[name];
    if (typeof expected !== "number" || expected < 0) {
      return `Snapshot meta.tables.${name} must be a non-negative number`;
    }
    if (snapshot.data[name].length !== expected) {
      return `Snapshot meta.tables.${name} (${expected}) does not match data.${name}.length (${snapshot.data[name].length})`;
    }
    for (const row of snapshot.data[name]) {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        return `Snapshot data.${name} contains a non-object row`;
      }
    }
  }
  return null;
}

async function truncateAll(tx) {
  const tables = Object.keys(TABLE_MAP).join(", ");
  await tx.execute(sql.raw(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`));
}

async function insertSnapshot(tx, snapshot) {
  for (const name of INSERT_ORDER) {
    const rows = normalizeRows(name, snapshot.data[name]);
    if (rows.length > 0) {
      await tx.insert(TABLE_MAP[name]).values(rows);
    }
    console.log(`  ✓ Restored '${name}': ${rows.length} rows`);
  }
}

async function resetSequences(tx) {
  for (const name of Object.keys(TABLE_MAP)) {
    await tx.execute(
      sql.raw(
        `SELECT setval(pg_get_serial_sequence('${name}', 'id'), COALESCE((SELECT MAX(id) FROM ${name}), 1))`,
      ),
    );
  }
}

async function verifyCounts(snapshot) {
  for (const name of Object.keys(TABLE_MAP)) {
    const res = await db.execute(sql.raw(`SELECT COUNT(*)::int AS n FROM ${name}`));
    const live = Number(res.rows[0].n);
    if (live !== snapshot.meta.tables[name]) {
      fail(`Count mismatch after restore: ${name} live=${live}, snapshot=${snapshot.meta.tables[name]}`);
    }
  }
}

function runSeedScript() {
  return new Promise((resolve) => {
    const tsxCli = path.join(__dirname, "node_modules", "tsx", "dist", "cli.mjs");
    const child = spawn(
      process.execPath,
      [tsxCli, path.join(__dirname, "src", "seed.ts")],
      { cwd: rootDir, env: { ...process.env }, stdio: "inherit" },
    );
    child.on("close", (code) => resolve(code ?? 1));
    child.on("error", () => resolve(1));
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(0);
  }
  if (!process.env.DATABASE_URL) {
    fail("DATABASE_URL is not set — refusing to restore against an unknown database.");
  }

  const seedMode = args.includes("--seed");
  const fileArg = args.find((a) => !a.startsWith("-"));

  if (seedMode && fileArg) fail("Pass either a backup file or --seed, not both.");

  if (seedMode) {
    console.log("[RESTORE] Resetting database to a fresh seeded state...");
    await db.transaction(async (tx) => {
      await truncateAll(tx);
    });
    const seedCode = await runSeedScript();
    if (seedCode !== 0) fail(`Seed script failed with exit code ${seedCode}`);
    const counts = {};
    for (const name of Object.keys(TABLE_MAP)) {
      const res = await db.execute(sql.raw(`SELECT COUNT(*)::int AS n FROM ${name}`));
      counts[name] = Number(res.rows[0].n);
    }
    if (counts.users < 6 || counts.customers < 8 || counts.products < 200) {
      fail(`Seed verification failed: ${JSON.stringify(counts)}`);
    }
    console.log(`[RESTORE] Fresh seed restored: ${JSON.stringify(counts)}`);
    process.exit(0);
  }

  if (!fileArg) {
    console.error("[RESTORE] No backup file given. Usage: node scripts/restore-db.mjs <backup-file.json> | --seed");
    process.exit(1);
  }

  const filePath = path.isAbsolute(fileArg) ? fileArg : path.join(rootDir, fileArg);
  if (!fs.existsSync(filePath)) {
    fail(`Backup file not found: ${filePath}`);
  }

  let snapshot;
  try {
    snapshot = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    fail(`Backup file is not valid JSON (${err.message}) — database untouched.`);
  }
  const validationError = validateSnapshot(snapshot);
  if (validationError) {
    fail(`Invalid backup snapshot (${validationError}) — database untouched.`);
  }

  console.log(`[RESTORE] Restoring snapshot ${path.basename(filePath)} (${snapshot.meta.totalRecords ?? "?"} records)...`);
  try {
    await db.transaction(async (tx) => {
      await truncateAll(tx);
      await insertSnapshot(tx, snapshot);
      await resetSequences(tx);
    });
  } catch (err) {
    fail(`Restore failed, transaction rolled back: ${err.message}`);
  }
  await verifyCounts(snapshot);
  console.log("[RESTORE] Restore complete — row counts match the snapshot.");
  process.exit(0);
}

main().catch((err) => fail(err.message));
