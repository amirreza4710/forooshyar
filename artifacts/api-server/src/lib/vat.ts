import { db, organizationsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

/**
 * مالیات بر ارزش افزوده (VAT) — Fix B.
 *
 * تفسیر تصمیم کاربر: نرخ «متغیر» است و «به‌صورت دستی» در «تنظیمات
 * مدیریت» وارد می‌شود، پس نرخ به‌ازای هر سازمان (per-organization) در
 * organizations.vatRate ذخیره می‌شود — نه یک نرخ سراسری واحد. هر
 * سازمان نرخ خودش را در صفحه برندینگ/مدیریت وارد می‌کند و همان نرخ
 * روی سفارش‌های همان سازمان اعمال می‌شود. اگر منظور کاربر یک نرخ
 * واقعاً سراسری بود، این انتخاب باید اصلاح شود.
 *
 * - نرخ درصد است (۱۰ یعنی ۱۰٪)، بازه مجاز ۰ تا ۱۰۰، اعشاری هم مجاز است
 *   (مثلاً ۹٫۵). null/undefined/رشته خالی یعنی «تنظیم نشده» = ۰.
 * - مبنای مالیات: مبلغ پس از تخفیف (subtotal - discount).
 * - مبلغ مالیات به نزدیک‌ترین ریال گرد می‌شود (Math.round).
 * - نرخ در لحظه ثبت سفارش روی سفارش اسنپ‌شات می‌شود (vatRate/vatAmount)
 *   تا تغییر بعدی نرخ، فاکتورهای قدیمی را عوض نکند.
 */

export const VAT_RATE_MIN = 0;
export const VAT_RATE_MAX = 100;

/** مقدار خام ورودی (عدد، رشته عددی، null) را به نرخ معتبر تبدیل می‌کند؛ نامعتبر = null. */
export function parseVatRate(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  if (n < VAT_RATE_MIN || n > VAT_RATE_MAX) return null;
  return n;
}

/** نرخ را اعتبارسنجی می‌کند؛ نامعتبر باشد خطای ۴۰۰ با پیام فارسی می‌دهد. null یعنی «تنظیم نشده» = ۰. */
export function assertValidVatRate(value: unknown): number {
  const parsed = parseVatRate(value);
  if (
    parsed === null &&
    value !== null &&
    value !== undefined &&
    !(typeof value === "string" && value.trim() === "")
  ) {
    throw Object.assign(
      new Error(
        "نرخ مالیات بر ارزش افزوده نامعتبر است — عددی بین ۰ تا ۱۰۰ درصد وارد کنید",
      ),
      { status: 400 },
    );
  }
  return parsed ?? 0;
}

/** مبلغ مالیات (ریال) روی مبنای پس از تخفیف؛ نرخ ۰ یا نامعتبر = ۰. */
export function calcVatAmount(
  baseAfterDiscount: number,
  vatRate: number | null | undefined,
): number {
  const rate =
    typeof vatRate === "number" && Number.isFinite(vatRate) ? vatRate : 0;
  if (rate <= 0 || baseAfterDiscount <= 0) return 0;
  return Math.round((baseAfterDiscount * rate) / 100);
}

/** جمع سفارش با مالیات: ‎{ vatAmount, total }‎ که total = subtotal - discount + vatAmount است. */
export function calcOrderTotalsWithVat(
  subtotal: number,
  discount: number,
  vatRate: number | null | undefined,
): { vatAmount: number; total: number } {
  const base = Math.max(0, subtotal - discount);
  const vatAmount = calcVatAmount(base, vatRate);
  return { vatAmount, total: base + vatAmount };
}

/** Minimal executor: هم db مستقیم و هم تراکنش (tx) این متدها را دارند. */
export type VatTx = Pick<typeof db, "select">;

/**
 * نرخ مالیات سازمان فعال؛ نبود سازمان یا نرخ تنظیم‌نشده = ۰.
 * خطای واقعی دیتابیس ثبت و دوباره پرتاب می‌شود تا سفارش بدون مالیات
 * به‌اشتباه ثبت نشود.
 */
export async function getOrgVatRate(
  tx: VatTx,
  organizationId: number,
): Promise<number> {
  try {
    const [org] = await tx
      .select({ vatRate: organizationsTable.vatRate })
      .from(organizationsTable)
      .where(eq(organizationsTable.id, organizationId))
      .limit(1);
    const rate = parseVatRate(org?.vatRate);
    return rate ?? 0;
  } catch (error) {
    logger.error(
      { err: error, organizationId },
      "Failed to load organization VAT rate",
    );
    throw error;
  }
}
