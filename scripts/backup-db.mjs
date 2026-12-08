// scripts/backup-db.mjs
// Automated snapshot backup for PostgreSQL database tables via @workspace/db

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  db,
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
const backupDir = path.join(rootDir, "backups");

if (!process.env.DATABASE_URL) {
  console.error("[BACKUP] DATABASE_URL is not set — refusing to back up an unknown database.");
  process.exit(1);
}

if (!fs.existsSync(backupDir)) {
  fs.mkdirSync(backupDir, { recursive: true });
}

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

async function runBackup() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `backup-${timestamp}.json`;
  const filePath = path.join(backupDir, filename);

  console.log(`[BACKUP] Starting automated database backup at ${new Date().toISOString()}...`);

  try {
    const snapshot = {
      meta: {
        createdAt: new Date().toISOString(),
        tables: {},
        totalRecords: 0,
      },
      data: {},
    };

    for (const [name, table] of Object.entries(TABLE_MAP)) {
      try {
        const rows = await db.select().from(table);
        snapshot.data[name] = rows;
        const count = Array.isArray(rows) ? rows.length : 0;
        snapshot.meta.tables[name] = count;
        snapshot.meta.totalRecords += count;
        console.log(`  ✓ Table '${name}': ${count} rows`);
      } catch (tableErr) {
        console.warn(`  ⚠️ Could not query '${name}':`, tableErr.message);
        snapshot.data[name] = [];
        snapshot.meta.tables[name] = 0;
      }
    }

    fs.writeFileSync(filePath, JSON.stringify(snapshot, null, 2), "utf8");
    const stat = fs.statSync(filePath);
    console.log(
      `[BACKUP] Successfully created ${filename} (${(stat.size / 1024).toFixed(1)} KB, ${snapshot.meta.totalRecords} total records).`
    );

    // چرخش فایل‌ها: نگه‌داشت ۵ نسخه آخر
    const existing = fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith("backup-") && f.endsWith(".json"))
      .sort();

    if (existing.length > 5) {
      const toDelete = existing.slice(0, existing.length - 5);
      for (const oldFile of toDelete) {
        fs.unlinkSync(path.join(backupDir, oldFile));
        console.log(`  ♻️ Pruned old backup: ${oldFile}`);
      }
    }

    process.exit(0);
  } catch (err) {
    console.error("[BACKUP] Backup failed:", err.message);
    process.exit(1);
  }
}

runBackup();
