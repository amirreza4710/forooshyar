// scripts/backup-db.mjs
// Automated snapshot backup for PostgreSQL database tables via @workspace/db

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "@workspace/db";
import { RECOVERY_MANIFEST, checkPublicSchemaDrift } from "./db-recovery-manifest.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const backupDir = path.join(rootDir, "backups");

if (process.argv.slice(2).some((a) => a === "--help" || a === "-h")) {
  console.log("Forooshyar Plus — backup-db.mjs\nUsage: pnpm run db:backup [-- --help]\nCreates an atomic 15-table JSON snapshot in backups/. DATABASE_URL must be set.");
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error("[BACKUP] DATABASE_URL is not set — refusing to back up an unknown database.");
  process.exit(1);
}

async function runBackup() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `backup-${timestamp}.json`;
  const filePath = path.join(backupDir, filename);
  const tmpPath = path.join(backupDir, `.${filename}.${process.pid}.tmp`);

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

    await db.transaction(
      async (tx) => {
        const { unmanagedTables, missingTables } = await checkPublicSchemaDrift(tx);
        if (unmanagedTables.length > 0) {
          throw new Error(`Unmanaged public table(s) missing from recovery manifest: ${unmanagedTables.join(", ")}`);
        }
        if (missingTables.length > 0) {
          throw new Error(`Expected table(s) missing from public schema: ${missingTables.join(", ")}`);
        }

        for (const { name, table } of RECOVERY_MANIFEST) {
          const rows = await tx.select().from(table);
          snapshot.data[name] = rows;
          const count = rows.length;
          snapshot.meta.tables[name] = count;
          snapshot.meta.totalRecords += count;
          console.log(`  ✓ Table '${name}': ${count} rows`);
        }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );

    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), "utf8");
    fs.renameSync(tmpPath, filePath);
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
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    }
    console.error("[BACKUP] Backup failed:", err.message);
    process.exit(1);
  }
}

runBackup();
