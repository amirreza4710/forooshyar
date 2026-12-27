// scripts/restore-db.mjs
// Restore farakhorasan_db from a backup-db.mjs JSON snapshot, transactionally,
// or reset it to a fresh seeded state. Must run under tsx (it imports the
// TypeScript @workspace/db source, which plain node cannot resolve). Usage:
//   pnpm run db:restore <backup-file.json>
//   pnpm run db:restore --seed
//   pnpm run db:restore -- --help
//
// Safety: the snapshot is fully parsed and validated BEFORE any mutation, and
// the truncate+insert runs inside a single transaction, so a corrupt snapshot
// or a failed insert leaves the database untouched (exit non-zero).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, sql } from "@workspace/db";
import {
  TABLE_MAP,
  INSERT_ORDER,
  TIMESTAMP_COLUMNS,
  SERIAL_ID_TABLES,
  checkPublicSchemaDrift,
} from "./db-recovery-manifest.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const MANAGED_SET = new Set(INSERT_ORDER);
const LOCAL_DB_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

function printHelp() {
  console.log(`Forooshyar Plus — restore-db.mjs

Usage:
  NODE_ENV=test RESTORE_DISPOSABLE_TARGET=1 pnpm run db:restore <backup-file.json> --confirm-target=<host>/<db>
  pnpm run db:restore -- --help

Safety: target must be a loopback PostgreSQL database with NODE_ENV=test, RESTORE_DISPOSABLE_TARGET=1,
and exact --confirm-target=<host>/<db>. Remote/ambiguous hosts are unconditionally refused.
The snapshot is validated (schema drift, meta.createdAt, meta.tables + data with all ${INSERT_ORDER.length} tables,
valid timestamps, and exact counts) before any mutation, and restore + count verification run inside
a single transaction. --seed is refused because non-transactional seeding is unsafe.`);
}

export function validateTargetEnvironment(env = process.env, args = []) {
  if (!env.DATABASE_URL) {
    return "DATABASE_URL is not set — refusing to restore against an unknown database.";
  }
  let parsed;
  try {
    parsed = new URL(env.DATABASE_URL);
  } catch {
    return "DATABASE_URL is invalid — refusing to restore against an unverified target.";
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    return `DATABASE_URL has unsupported protocol '${parsed.protocol}' — refusing to restore.`;
  }
  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (!dbName) {
    return "DATABASE_URL is missing a database name — refusing to restore.";
  }
  if (env.NODE_ENV === "production") {
    return "Refusing destructive restore when NODE_ENV=production.";
  }
  if (env.NODE_ENV !== "test") {
    return `Refusing destructive restore when NODE_ENV is absent or ambiguous ('${env.NODE_ENV ?? ""}'); require NODE_ENV=test.`;
  }
  if (env.RESTORE_DISPOSABLE_TARGET !== "1") {
    return "Refusing destructive restore without explicit disposable target opt-in (set RESTORE_DISPOSABLE_TARGET=1).";
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!LOCAL_DB_HOSTS.has(host)) {
    return `Refusing destructive restore against non-loopback or ambiguous host '${host}': only local loopback targets are permitted.`;
  }
  const expectedTarget = `${host}/${dbName}`;
  const confirmArg = Array.isArray(args) ? args.find((a) => a.startsWith("--confirm-target=")) : undefined;
  const confirmedTarget = confirmArg ? confirmArg.slice("--confirm-target=".length) : "";
  if (confirmedTarget !== expectedTarget) {
    return `Refusing destructive restore against unconfirmed target '${expectedTarget}': pass --confirm-target=${expectedTarget}.`;
  }
  return null;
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

export function validateSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return "Snapshot root must be a JSON object";
  }
  if (!snapshot.meta || typeof snapshot.meta !== "object" || Array.isArray(snapshot.meta) || !snapshot.meta.tables || typeof snapshot.meta.tables !== "object" || Array.isArray(snapshot.meta.tables)) {
    return "Snapshot is missing meta.tables";
  }
  if (typeof snapshot.meta.createdAt !== "string" || snapshot.meta.createdAt.trim() === "" || Number.isNaN(new Date(snapshot.meta.createdAt).getTime())) {
    return "Snapshot is missing valid meta.createdAt timestamp";
  }
  if (!snapshot.data || typeof snapshot.data !== "object" || Array.isArray(snapshot.data)) {
    return "Snapshot is missing data";
  }
  const missingTables = INSERT_ORDER.filter(
    (name) => !(name in snapshot.data) || !(name in snapshot.meta.tables),
  );
  if (missingTables.length > 0) {
    return `Legacy or incomplete snapshot — missing required table(s): ${missingTables.join(", ")} (expected all ${INSERT_ORDER.length} tables)`;
  }
  const extraDataTables = Object.keys(snapshot.data).filter((k) => !MANAGED_SET.has(k));
  if (extraDataTables.length > 0) {
    return `Snapshot data contains unknown/unexpected table(s): ${extraDataTables.join(", ")}`;
  }
  const extraMetaTables = Object.keys(snapshot.meta.tables).filter((k) => !MANAGED_SET.has(k));
  if (extraMetaTables.length > 0) {
    return `Snapshot meta.tables contains unknown/unexpected table(s): ${extraMetaTables.join(", ")}`;
  }

  let actualTotal = 0;
  for (const name of INSERT_ORDER) {
    if (!Array.isArray(snapshot.data[name])) {
      return `Snapshot data.${name} must be an array`;
    }
    const expected = snapshot.meta.tables[name];
    if (!Number.isInteger(expected) || expected < 0) {
      return `Snapshot meta.tables.${name} must be a non-negative integer`;
    }
    if (snapshot.data[name].length !== expected) {
      return `Snapshot meta.tables.${name} (${expected}) does not match data.${name}.length (${snapshot.data[name].length})`;
    }
    actualTotal += expected;
    const tsCols = TIMESTAMP_COLUMNS[name] || [];
    for (const row of snapshot.data[name]) {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        return `Snapshot data.${name} contains a non-object row`;
      }
      for (const col of tsCols) {
        const val = row[col];
        if (val !== undefined && val !== null) {
          if (typeof val !== "string" || val.trim() === "" || Number.isNaN(new Date(val).getTime())) {
            return `Snapshot data.${name}.${col} contains invalid timestamp/date value`;
          }
        }
      }
    }
  }
  if (!Number.isInteger(snapshot.meta.totalRecords) || snapshot.meta.totalRecords !== actualTotal) {
    return `Snapshot meta.totalRecords (${snapshot.meta.totalRecords}) does not match sum of table counts (${actualTotal})`;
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
  for (const name of SERIAL_ID_TABLES) {
    await tx.execute(
      sql.raw(
        `SELECT setval(pg_get_serial_sequence('${name}', 'id'), COALESCE((SELECT MAX(id) FROM ${name}), 1), (SELECT MAX(id) IS NOT NULL FROM ${name}))`,
      ),
    );
  }
}

async function verifyCounts(tx, snapshot) {
  for (const name of Object.keys(TABLE_MAP)) {
    const res = await tx.execute(sql.raw(`SELECT COUNT(*)::int AS n FROM ${name}`));
    const live = Number(res.rows[0].n);
    if (live !== snapshot.meta.tables[name]) {
      throw new Error(`Count mismatch after restore: ${name} live=${live}, snapshot=${snapshot.meta.tables[name]}`);
    }
  }
}

export async function runRestoreCli(args = [], { env = process.env, dbClient = db } = {}) {
  const err = (msg) => {
    console.error(`[RESTORE] ${msg}`);
    return 1;
  };

  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return 0;
  }

  const envError = validateTargetEnvironment(env, args);
  if (envError) return err(envError);

  const seedMode = args.includes("--seed");
  const fileArg = args.find((a) => !a.startsWith("-"));

  if (seedMode && fileArg) return err("Pass either a backup file or --seed, not both.");
  if (seedMode) {
    return err("--seed is refused: truncating before a non-transactional seed script risks data loss on failure. Restore a validated snapshot instead.");
  }
  if (!fileArg) {
    return err("No backup file given. Usage: pnpm run db:restore <backup-file.json>");
  }

  const filePath = path.isAbsolute(fileArg) ? fileArg : path.join(rootDir, fileArg);
  if (!fs.existsSync(filePath)) {
    return err(`Backup file not found: ${filePath}`);
  }

  let snapshot;
  try {
    snapshot = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (parseErr) {
    return err(`Backup file is not valid JSON (${parseErr.message}) — database untouched.`);
  }
  const validationError = validateSnapshot(snapshot);
  if (validationError) {
    return err(`Invalid backup snapshot (${validationError}) — database untouched.`);
  }

  console.log(`[RESTORE] Restoring snapshot ${path.basename(filePath)} (${snapshot.meta.totalRecords} records)...`);
  try {
    await dbClient.transaction(async (tx) => {
      const { unmanagedTables, missingTables } = await checkPublicSchemaDrift(tx);
      if (unmanagedTables.length > 0) {
        throw new Error(`Unmanaged public table(s) missing from recovery manifest: ${unmanagedTables.join(", ")}`);
      }
      if (missingTables.length > 0) {
        throw new Error(`Expected table(s) missing from public schema: ${missingTables.join(", ")}`);
      }
      await truncateAll(tx);
      await insertSnapshot(tx, snapshot);
      await resetSequences(tx);
      await verifyCounts(tx, snapshot);
    });
  } catch (txErr) {
    return err(`Restore failed, transaction rolled back: ${txErr.message}`);
  }
  console.log("[RESTORE] Restore complete — row counts verified inside transaction.");
  return 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runRestoreCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error(`[RESTORE] ${e.message}`);
      process.exit(1);
    });
}
