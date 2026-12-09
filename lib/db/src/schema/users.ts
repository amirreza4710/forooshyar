import { pgTable, text, serial, integer, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { organizationsTable } from "./organizations";

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  name: text("name").notNull(),
  phone: text("phone"),
  role: text("role").notNull().default("نماینده فروش"),
  assignedZone: text("assigned_zone"),
  // سازمان اصلی (home) کاربر. کاربر می‌تواند عضو چند سازمان باشد
  // (جدول user_organizations)؛ این ستون فقط سازمان پیش‌فرض/اصلی اوست.
  // nullable است تا مهاجرت push روی دیتابیس دارای داده، بدون شکست
  // (backfill در سید انجام می‌شود) — لایه برنامه همیشه آن را مقداردهی می‌کند.
  organizationId: integer("organization_id").references(() => organizationsTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (table) => ({
  deletedAtIdx: index("users_deleted_at_idx").on(table.deletedAt),
  organizationIdIdx: index("users_organization_id_idx").on(table.organizationId),
}));

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true, deletedAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;

export const refreshTokensTable = pgTable("refresh_tokens", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  tokenHash: text("token_hash").notNull(),
  // سازمان فعالی که این refresh token برای آن صادر شده؛ refresh بعدی
  // همان سازمان را در JWT تازه حفظ می‌کند (نه سازمان پیش‌فرض کاربر).
  organizationId: integer("organization_id").references(() => organizationsTable.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  userIdIdx: index("refresh_tokens_user_id_idx").on(table.userId),
  tokenHashIdx: index("refresh_tokens_token_hash_idx").on(table.tokenHash),
}));
