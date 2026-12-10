import { pgTable, text, serial, integer, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { organizationsTable } from "./organizations";

export const auditLogsTable = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  actorName: text("actor_name"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  details: text("details"),
  ipAddress: text("ip_address"),
  /**
   * سازمان مالک رکورد (رفع نشت بین‌سازمانی GET /audit-logs).
   * nullable یعنی «نامشخص»: ردیف‌های تاریخی را نمی‌توان backfill کرد
   * و رویدادهای پیش از ورود (مثل LOGIN_FAILURE برای کاربر ناشناس)
   * سازمانی ندارند. خواندن /audit-logs فقط ردیف‌های سازمان فعال
   * درخواست‌کننده را برمی‌گرداند؛ ردیف‌های null از دید مدیر سازمان
   * پنهان‌اند (فقط در پنل سراسری dev-admin دیده می‌شوند).
   */
  organizationId: integer("organization_id").references(() => organizationsTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  createdAtIdx: index("audit_logs_created_at_idx").on(table.createdAt),
  userIdIdx: index("audit_logs_user_id_idx").on(table.userId),
  entityIdx: index("audit_logs_entity_idx").on(table.entity),
  organizationIdIdx: index("audit_logs_organization_id_idx").on(table.organizationId),
}));

export const insertAuditLogSchema = createInsertSchema(auditLogsTable).omit({ id: true, createdAt: true });
export type InsertAuditLog = z.infer<typeof insertAuditLogSchema>;
export type AuditLog = typeof auditLogsTable.$inferSelect;
