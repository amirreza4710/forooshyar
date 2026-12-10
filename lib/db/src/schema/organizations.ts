import { pgTable, text, serial, integer, real, boolean, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

/**
 * سازمان (tenant) — واحد ایزولاسیون داده در مدل چندسازمانی (multi-tenancy).
 *
 * تصمیم معماری (ADR-0001 در docs/adr/0001-shared-database-multi-tenancy.md):
 * یک دیتابیس مشترک PostgreSQL با ستون organization_id روی همه جدول‌های
 * مستأجر. ستون‌های برندینگ (logoUrl و...) همین‌جا تعریف شده‌اند تا PR-2
 * (سربرگ فاکتور) بدون مهاجرت دوباره کار کند؛ صفحه تنظیمات برندینگ و
 * قالب چاپ در PR-2 ساخته می‌شود، نه اینجا.
 */
export const organizationsTable = pgTable("organizations", {
  id: serial("id").primaryKey(),
  // نام یکتای سازمان؛ سید پیش‌فرض «پخش مواد غذایی خراسان» و سازمان دوم
  // «پخش مواد غذایی نمونه دوم» با همین نام پیدا/ساخته می‌شوند.
  name: text("name").notNull().unique(),
  // ستون‌های برندینگ برای PR-2 (سربرگ فاکتور)
  logoUrl: text("logo_url"),
  address: text("address"),
  phone: text("phone"),
  economicId: text("economic_id"),
  footerText: text("footer_text"),
  signatureText: text("signature_text"),
  invoicePrefix: text("invoice_prefix"),
  /**
   * متن یادداشت پایین فاکتور (PR-2): ‏null‏ = متن پیش‌فرض
   * «این سند سفارش ثبت‌شده است و فاکتور مالی قطعی نیست.»؛ رشته خالی = پنهان‌کردن
   * یادداشت؛ هر متن دیگر = نمایش همان متن به‌جای پیش‌فرض.
   */
  invoiceNote: text("invoice_note"),
  /**
   * نرخ مالیات بر ارزش افزوده سازمان (Fix B) — درصد، ۰ تا ۱۰۰، پیش‌فرض ۰
   * (یعنی بدون مالیات). هر سازمان نرخ خودش را در صفحه مدیریت/برندینگ
   * وارد می‌کند؛ نرخ در لحظه ثبت سفارش روی همان سفارش ذخیره می‌شود
   * (orders.vatRate/vatAmount) تا تغییر بعدی نرخ، فاکتورهای قدیمی را
   * عوض نکند. drizzle-kit push این ستون را با مقدار پیش‌فرض روی
   * ردیف‌های موجود پر می‌کند، پس مهاجرت idempotent است.
   */
  vatRate: real("vat_rate").notNull().default(0),
  /**
   * سازمان دمو است یا واقعی (پنل DEVELOPER، فاز ۱) — nullable یعنی
   * «نامشخص»؛ فقط برای سازمان‌های جدید/شناخته‌شده پر می‌شود، هیچ
   * backfill روی ردیف‌های موجود انجام نمی‌شود.
   */
  isDemo: boolean("is_demo"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  nameIdx: index("organizations_name_idx").on(table.name),
}));

export const insertOrganizationSchema = createInsertSchema(organizationsTable).omit({ id: true, createdAt: true });
export type InsertOrganization = z.infer<typeof insertOrganizationSchema>;
export type Organization = typeof organizationsTable.$inferSelect;

/**
 * عضویت کاربر در سازمان. عضویت فقط بعد از تایید فعال است
 * (approvedAt != null)؛ تا آن زمان کاربر به داده‌های سازمان دسترسی ندارد.
 * نقش عضویت در سطح سازمان است: manager (مدیر/مدیرعامل سازمان — می‌تواند
 * عضو اضافه کند) یا rep (نماینده/کاربر عادی سازمان).
 */
export const MEMBERSHIP_ROLES = ["manager", "rep"] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export const userOrganizationsTable = pgTable("user_organizations", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  organizationId: integer("organization_id").notNull().references(() => organizationsTable.id),
  role: text("role").notNull().default("rep"),
  // چه کسی عضویت را تایید کرده (مدیرعامل/مدیر سازمان) و چه زمانی.
  // در این PR افزودن عضو توسط مدیر سازمان خودش همان تایید است.
  approvedBy: integer("approved_by").references(() => usersTable.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  userOrgUnique: uniqueIndex("user_organizations_user_id_organization_id_idx").on(table.userId, table.organizationId),
  userIdIdx: index("user_organizations_user_id_idx").on(table.userId),
  organizationIdIdx: index("user_organizations_organization_id_idx").on(table.organizationId),
}));

export const insertUserOrganizationSchema = createInsertSchema(userOrganizationsTable).omit({ id: true, createdAt: true });
export type InsertUserOrganization = z.infer<typeof insertUserOrganizationSchema>;
export type UserOrganization = typeof userOrganizationsTable.$inferSelect;

/**
 * شمارنده سریال فاکتور هر سازمان (PR-2) — شماره‌گذاری فاکتور به‌ازای هر
 * سازمان مستقل است. افزایش آن با update-اول (قفل سطری ردیف شمارنده) انجام
 * می‌شود تا ساخت هم‌زمان دو سفارش شماره تکراری نسازد؛ ردیف در اولین فاکتور
 * سازمان ساخته می‌شود. شماره‌های قدیمی دست نمی‌خورند: شمارنده از ۱ شروع
 * می‌شود و کدهای قبلی (ORD-9xxx) سر جای خود می‌مانند.
 */
export const invoiceSequencesTable = pgTable("invoice_sequences", {
  organizationId: integer("organization_id").primaryKey().references(() => organizationsTable.id, { onDelete: "cascade" }),
  lastNumber: integer("last_number").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertInvoiceSequenceSchema = createInsertSchema(invoiceSequencesTable);
export type InsertInvoiceSequence = z.infer<typeof insertInvoiceSequenceSchema>;
export type InvoiceSequence = typeof invoiceSequencesTable.$inferSelect;
