// نمایش یکپارچه مبلغ‌ها (PR-3): تنها جای فرمت مبلغ در فرانت‌اند.
// همه صفحات باید مبلغ را از همین‌جا بگیرند تا خط‌خوردگی/واحد تکراری
// دوباره از مسیرهای جدا برنگردد.

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const FA_NUMBER_FORMATTER = new Intl.NumberFormat("fa-IR");

/** ارقام لاتین رشته را به فارسی تبدیل می‌کند؛ ورودی خالی دست‌نخورده می‌ماند. */
export function toFaDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

/** عدد را با جداکننده هزارگان و ارقام فارسی برمی‌گرداند. */
export function formatFaNumber(value: number): string {
  return FA_NUMBER_FORMATTER.format(value);
}

/** قالب یکتای نمایش مبلغ: «۱۲٬۵۰۰ ریال» — فقط ریال، بدون واحد دوم. */
export function formatMoney(value: number): string {
  return `${formatFaNumber(value)} ریال`;
}
