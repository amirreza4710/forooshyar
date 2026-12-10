import { pgTable, text, serial, integer, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * رویداد خطای سرور (error_events) — پنل DEVELOPER، فاز ۱.
 * خطاهای 5xx در error handler سراسری (app.ts) اینجا ثبت می‌شوند تا
 * پنل دولوپر بتواند آن‌ها را ببیند. درج خطا هرگز نباید درخواست را
 * بشکند، پس insert داخل try/catch است (سمت app.ts).
 * جدول فقط‌خواندنی برای پنل است؛ هیچ روت نوشتن/حذفی ندارد.
 */
export const errorEventsTable = pgTable("error_events", {
  id: serial("id").primaryKey(),
  method: text("method"),
  path: text("path"),
  status: integer("status").notNull(),
  message: text("message"),
  requestId: text("request_id"),
  userId: integer("user_id"),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  createdAtIdx: index("error_events_created_at_idx").on(table.createdAt),
}));

export const insertErrorEventSchema = createInsertSchema(errorEventsTable).omit({ id: true, createdAt: true });
export type InsertErrorEvent = z.infer<typeof insertErrorEventSchema>;
export type ErrorEvent = typeof errorEventsTable.$inferSelect;
