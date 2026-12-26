// scripts/db-recovery-manifest.mjs
// Shared 15-table manifest for database backup, restore, and integrity checks.
// Ordered in FK-safe parent-before-child insert order.

import {
  sql, organizationsTable, usersTable, userOrganizationsTable, invoiceSequencesTable,
  settingsTable, customersTable, productsTable, refreshTokensTable, visitsTable,
  ordersTable, targetsTable, collectionsTable, deliveriesTable, auditLogsTable, errorEventsTable,
} from "@workspace/db";

export const RECOVERY_MANIFEST = [
  { name: "organizations", table: organizationsTable, timestampColumns: ["createdAt"], hasSerialId: true },
  { name: "users", table: usersTable, timestampColumns: ["createdAt", "deletedAt"], hasSerialId: true },
  { name: "user_organizations", table: userOrganizationsTable, timestampColumns: ["approvedAt", "createdAt"], hasSerialId: true },
  { name: "invoice_sequences", table: invoiceSequencesTable, timestampColumns: ["updatedAt"], hasSerialId: false },
  { name: "settings", table: settingsTable, timestampColumns: ["updatedAt"], hasSerialId: true },
  { name: "customers", table: customersTable, timestampColumns: ["createdAt", "deletedAt"], hasSerialId: true },
  { name: "products", table: productsTable, timestampColumns: ["createdAt", "deletedAt"], hasSerialId: true },
  { name: "refresh_tokens", table: refreshTokensTable, timestampColumns: ["expiresAt", "revokedAt", "createdAt"], hasSerialId: true },
  { name: "visits", table: visitsTable, timestampColumns: ["checkIn", "checkOut", "createdAt", "deletedAt"], hasSerialId: true },
  { name: "orders", table: ordersTable, timestampColumns: ["createdAt", "deletedAt"], hasSerialId: true },
  { name: "targets", table: targetsTable, timestampColumns: ["startDate", "endDate", "createdAt", "deletedAt"], hasSerialId: true },
  { name: "collections", table: collectionsTable, timestampColumns: ["dueDate", "createdAt", "deletedAt"], hasSerialId: true },
  { name: "deliveries", table: deliveriesTable, timestampColumns: ["deliveredAt", "createdAt", "deletedAt"], hasSerialId: true },
  { name: "audit_logs", table: auditLogsTable, timestampColumns: ["createdAt"], hasSerialId: true },
  { name: "error_events", table: errorEventsTable, timestampColumns: ["createdAt"], hasSerialId: true },
];

export const TABLE_MAP = Object.fromEntries(RECOVERY_MANIFEST.map((e) => [e.name, e.table]));
export const INSERT_ORDER = RECOVERY_MANIFEST.map((e) => e.name);
export const TIMESTAMP_COLUMNS = Object.fromEntries(RECOVERY_MANIFEST.map((e) => [e.name, e.timestampColumns]));
export const SERIAL_ID_TABLES = RECOVERY_MANIFEST.filter((e) => e.hasSerialId).map((e) => e.name);

export async function checkPublicSchemaDrift(executor) {
  const res = await executor.execute(sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  const liveTables = res.rows.map((r) => String(r.table_name));
  const managedSet = new Set(INSERT_ORDER);
  const liveSet = new Set(liveTables);
  const unmanagedTables = liveTables.filter((t) => !managedSet.has(t));
  const missingTables = INSERT_ORDER.filter((t) => !liveSet.has(t));
  return { liveTables, unmanagedTables, missingTables };
}
