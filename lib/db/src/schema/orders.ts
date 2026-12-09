import { pgTable, text, serial, timestamp, integer, real, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { customersTable } from "./customers";
import { visitsTable } from "./visits";
import { organizationsTable } from "./organizations";

export const ordersTable = pgTable("orders", {
  id: serial("id").primaryKey(),
  // سازمان مالک رکورد (multi-tenancy) — همه کوئری‌های مستأجر باید
  // روی همین ستون فیلتر شوند. nullable برای backfill امن در push.
  organizationId: integer("organization_id").references(() => organizationsTable.id),
  // Human-facing identifier. یکتایی کد فقط درون هر سازمان اعمال می‌شود
  // (PR-2: هر سازمان سریال فاکتور خودش را دارد و دو سازمان می‌توانند
  // شماره یکسان با پیشوند یکسان داشته باشند) — دیگر unique سراسری نیست.
  code: text("code").notNull(),
  customerId: integer("customer_id").notNull().references(() => customersTable.id),
  customerName: text("customer_name").notNull(),
  userId: integer("user_id").references(() => usersTable.id),
  repName: text("rep_name").notNull(),
  visitId: integer("visit_id").references(() => visitsTable.id),
  subtotal: integer("subtotal").notNull().default(0),
  discount: integer("discount").notNull().default(0),
  /**
   * مالیات بر ارزش افزوده ثبت‌شده در لحظه ایجاد سفارش (Fix B) — اسنپ‌شات
   * نرخ سازمان همان لحظه. total = subtotal - discount + vatAmount.
   * نرخ ۰ یعنی بدون مالیات و total دقیقاً مثل قبل می‌ماند.
   */
  vatRate: real("vat_rate").notNull().default(0),
  vatAmount: integer("vat_amount").notNull().default(0),
  total: integer("total").notNull().default(0),
  paymentMethod: text("payment_method").notNull().default("CASH"),
  status: text("status").notNull().default("در انتظار"),
  notes: text("notes"),
  items: jsonb("items").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (table) => ({
  // برای ORDER BY created_at desc که همه‌جا استفاده میشه (لیست سفارش‌ها، داشبورد)
  createdAtIdx: index("orders_created_at_idx").on(table.createdAt),
  // کلید خارجی — پستگرس خودکار ایندکس نمی‌سازه؛ لازم برای حذف/آپدیت مشتری و فیلتر آینده
  customerIdIdx: index("orders_customer_id_idx").on(table.customerId),
  userIdIdx: index("orders_user_id_idx").on(table.userId),
  visitIdIdx: index("orders_visit_id_idx").on(table.visitId),
  deletedAtIdx: index("orders_deleted_at_idx").on(table.deletedAt),
  organizationIdIdx: index("orders_organization_id_idx").on(table.organizationId),
  // یکتایی کد فاکتور در سطح هر سازمان (PR-2) — جایگزین unique سراسری قبلی
  organizationCodeUnique: uniqueIndex("orders_organization_id_code_idx").on(table.organizationId, table.code),
}));

export const insertOrderSchema = createInsertSchema(ordersTable).omit({ code: true, id: true, createdAt: true, deletedAt: true });
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type Order = typeof ordersTable.$inferSelect;
