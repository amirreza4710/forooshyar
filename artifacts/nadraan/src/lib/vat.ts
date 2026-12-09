/**
 * مالیات بر ارزش افزوده (VAT) — Fix B — سمت فرانت‌اند.
 *
 * نرخ هر سازمان (درصد ۰ تا ۱۰۰) است و مبلغ مالیات روی مبلغ پس از
 * تخفیف حساب می‌شود؛ مبلغ نهایی = مبلغ پس از تخفیف + مالیات.
 * نرخ روی سفارش در سرور اسنپ‌شات می‌شود (order.vatRate/vatAmount) و
 * نمایش فاکتور همیشه از همان اسنپ‌شات می‌خواند، نه از نرخ جاری سازمان.
 */

/** مبلغ مالیات (ریال) روی مبنای پس از تخفیف؛ نرخ ۰/نامعتبر = ۰. */
export function calcVatAmount(
  baseAfterDiscount: number,
  vatRate: number | null | undefined,
): number {
  const rate =
    typeof vatRate === "number" && Number.isFinite(vatRate) ? vatRate : 0;
  if (rate <= 0 || baseAfterDiscount <= 0) return 0;
  return Math.round((baseAfterDiscount * rate) / 100);
}

/** جمع سفارش با مالیات در پیش‌نمایش ثبت سفارش. */
export function calcOrderTotalsWithVat(
  subtotal: number,
  discount: number,
  vatRate: number | null | undefined,
): { vatAmount: number; total: number } {
  const base = Math.max(0, subtotal - discount);
  const vatAmount = calcVatAmount(base, vatRate);
  return { vatAmount, total: base + vatAmount };
}

/** نمایش ردیف مالیات فقط وقتی مالیات واقعی ثبت شده است (نرخ ۰ = دقیقاً مثل قبل، بدون ردیف). */
export function hasVat(order: { vatAmount?: number | null }): boolean {
  return typeof order.vatAmount === "number" && order.vatAmount > 0;
}

/** برچسب فارسی ردیف مالیات، با نرخ اگر موجود باشد: «مالیات بر ارزش افزوده (۱۰٪)». */
export function vatRowLabel(vatRate: number | null | undefined): string {
  if (typeof vatRate === "number" && Number.isFinite(vatRate) && vatRate > 0) {
    return `مالیات بر ارزش افزوده (${vatRate.toLocaleString("fa-IR")}٪)`;
  }
  return "مالیات بر ارزش افزوده";
}

/** اعتبارسنجی ورودی دستی نرخ در فرم تنظیمات: رشته خالی = ۰؛ غیرعدد یا خارج ۰–۱۰۰ = خطا. */
export function parseVatRateInput(
  raw: string,
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, value: 0 };
  // ارقام فارسی/عربی و جداکننده اعشار فارسی را به انگلیسی برگردان تا Number بفهمد.
  const latin = trimmed
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/[٬,]/g, "");
  const n = Number(latin);
  if (!Number.isFinite(n))
    return { ok: false, error: "نرخ مالیات باید عدد باشد" };
  if (n < 0 || n > 100)
    return { ok: false, error: "نرخ مالیات باید بین ۰ تا ۱۰۰ درصد باشد" };
  return { ok: true, value: n };
}
