import { db, invoiceSequencesTable, organizationsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";

/**
 * شماره‌گذاری فاکتور به‌ازای هر سازمان + اعتبارسنجی برندینگ (PR-2).
 *
 * - هر سازمان سریال خودش را دارد: کد فاکتور = پیشوند سازمان + شماره ترتیبی
 *   همان سازمان (از ۱). فاکتورهای قدیمی (ORD-9xxx) دست نمی‌خورند.
 * - هم‌زمانی: افزایش شمارنده با UPDATE روی ردیف شمارنده انجام می‌شود؛
 *   پستگرس ردیف را قفل می‌کند، پس دو تراکنش هم‌زمان شماره تکراری نمی‌گیرند.
 *   اگر ردیف هنوز وجود نداشت، INSERT می‌شود و در صورت برخورد هم‌زمان،
 *   UPDATE دوباره تکرار می‌شود. هیچ MAX()+1 در کد برنامه نیست.
 * - یکتایی کد فقط درون سازمان است (unique index روی organization_id, code).
 */

export const DEFAULT_ORDER_CODE_PREFIX = "ORD-";

/** پیشوند فاکتور: ۱ تا ۱۲ نویسه، شروع با حرف/عدد، بدون فاصله و نویسه خاص. */
export const INVOICE_PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\-_/.]{0,11}$/;

export function isValidInvoicePrefix(value: string): boolean {
  return INVOICE_PREFIX_PATTERN.test(value);
}

export function assertValidInvoicePrefix(value: string): void {
  if (!isValidInvoicePrefix(value)) {
    throw Object.assign(
      new Error(
        "پیشوند فاکتور نامعتبر است — حداکثر ۱۲ نویسه، فقط حروف و عدد انگلیسی و ‎- _ . /‎، بدون فاصله",
      ),
      { status: 400 },
    );
  }
}

/** پیشوند موثر: برندینگ سازمان، وگرنه پیشوند سراسری تنظیمات، وگرنه ORD- */
export function resolveInvoicePrefix(
  org: { invoicePrefix?: string | null } | null | undefined,
  settings?: { orderCodePrefix?: string | null } | null,
): string {
  const orgPrefix = org?.invoicePrefix?.trim();
  if (orgPrefix) return orgPrefix;
  const settingsPrefix = settings?.orderCodePrefix?.trim();
  if (settingsPrefix) return settingsPrefix;
  return DEFAULT_ORDER_CODE_PREFIX;
}

export const DEFAULT_INVOICE_NOTE =
  "این سند سفارش ثبت‌شده است و فاکتور مالی قطعی نیست.";

/**
 * یادداشت پایین فاکتور: ‏invoiceNote‏ برابر null/undefined یعنی متن پیش‌فرض،
 * رشته خالی یعنی پنهان‌کردن یادداشت، بقیه یعنی همان متن سفارشی.
 * برمی‌گرداند: رشته برای نمایش، یا null برای پنهان‌کردن.
 */
export function resolveInvoiceNote(
  org: { invoiceNote?: string | null } | null | undefined,
): string | null {
  if (org?.invoiceNote === undefined || org?.invoiceNote === null) {
    return DEFAULT_INVOICE_NOTE;
  }
  if (org.invoiceNote === "") return null;
  return org.invoiceNote;
}

/** Minimal executor: هم db مستقیم و هم تراکنش (tx) این متدها را دارند. */
export type InvoiceTx = Pick<typeof db, "select" | "insert" | "update">;

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; message?: string };
  return e?.code === "23505" || /duplicate key/i.test(e?.message ?? "");
}

/** شماره ترتیبی بعدی سازمان را به‌صورت اتمی برمی‌گرداند (داخل تراکنش). */
export async function nextInvoiceSequence(
  tx: InvoiceTx,
  organizationId: number,
): Promise<number> {
  const [updated] = await tx
    .update(invoiceSequencesTable)
    .set({
      lastNumber: sql`${invoiceSequencesTable.lastNumber} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(invoiceSequencesTable.organizationId, organizationId))
    .returning({ lastNumber: invoiceSequencesTable.lastNumber });
  if (updated) return updated.lastNumber;

  // اولین فاکتور این سازمان: ردیف شمارنده را بساز.
  try {
    const [created] = await tx
      .insert(invoiceSequencesTable)
      .values({ organizationId, lastNumber: 1 })
      .returning({ lastNumber: invoiceSequencesTable.lastNumber });
    if (created) return created.lastNumber;
  } catch (err) {
    // تراکنش هم‌زمان ردیف را ساخته؛ خطای یکتایی را قورت بده و دوباره UPDATE بزن.
    if (!isUniqueViolation(err)) throw err;
  }
  const [retried] = await tx
    .update(invoiceSequencesTable)
    .set({
      lastNumber: sql`${invoiceSequencesTable.lastNumber} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(invoiceSequencesTable.organizationId, organizationId))
    .returning({ lastNumber: invoiceSequencesTable.lastNumber });
  if (!retried) {
    throw new Error("شمارنده فاکتور سازمان ساخته نشد");
  }
  return retried.lastNumber;
}

/** کد فاکتور بعدی سازمان: پیشوند + شماره ترتیبی همان سازمان. */
export async function nextInvoiceNumber(
  tx: InvoiceTx,
  organizationId: number,
  prefix: string,
): Promise<string> {
  const seq = await nextInvoiceSequence(tx, organizationId);
  return `${prefix}${seq}`;
}

/** برندینگ سازمان برای تعیین پیشوند (خطا را قورت می‌دهد: fallback به تنظیمات). */
export async function getOrgBrandingForPrefix(
  tx: InvoiceTx,
  organizationId: number,
): Promise<{ invoicePrefix: string | null } | null> {
  try {
    const [org] = await tx
      .select({ invoicePrefix: organizationsTable.invoicePrefix })
      .from(organizationsTable)
      .where(eq(organizationsTable.id, organizationId))
      .limit(1);
    return org ?? null;
  } catch {
    return null;
  }
}
