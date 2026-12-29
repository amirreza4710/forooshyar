// تبدیل تاریخ میلادی ↔ جلالی بدون وابستگی خارجی (PR-3).
// تبدیل میلادی→جلالی با Intl (تقویم persian) انجام می‌شود و تبدیل
// جلالی→میلادی با جست‌وجوی دودویی روی همان نگاشت یکنوا؛ پس هر دو جهت
// دقیقاً با تقویم پلتفرم هم‌خوان هستند و نیازی به کتابخانه جدا نیست.

const persianFormatter = new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-latn", {
  timeZone: "UTC",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

export interface JalaliParts {
  year: number;
  month: number;
  day: number;
}

const DAY_MS = 86_400_000;

/** میلادی (UTC) → اجزای جلالی؛ ورودی نامعتبر null می‌دهد. */
export function gregorianToJalali(date: Date): JalaliParts | null {
  if (Number.isNaN(date.getTime())) return null;
  const parts = persianFormatter.formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  if (![year, month, day].every((v) => Number.isFinite(v))) return null;
  return { year, month, day };
}

function compareJalali(a: JalaliParts, b: JalaliParts): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

/** جلالی → میلادی (نیمه‌شب UTC)؛ تاریخ جلالی ناموجود (مثلاً ۱۴۰۴/۱۳/۳۲) null می‌دهد. */
export function jalaliToGregorian(year: number, month: number, day: number): Date | null {
  if (![year, month, day].every((v) => Number.isInteger(v))) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const target: JalaliParts = { year, month, day };
  // ۱ فروردین سال جلالی حوالی ۲۱ مارس میلادی است؛ پنجره ±۴۰۰ روز امن است.
  const approx = Date.UTC(year + 621, 2, 21);
  let lo = approx - 400 * DAY_MS;
  let hi = approx + 400 * DAY_MS;
  while (lo <= hi) {
    const mid = lo + Math.floor((hi - lo) / (2 * DAY_MS)) * DAY_MS;
    const midDate = new Date(mid);
    const parts = gregorianToJalali(midDate);
    if (!parts) return null;
    const cmp = compareJalali(parts, target);
    if (cmp === 0) return midDate;
    if (cmp < 0) lo = mid + DAY_MS;
    else hi = mid - DAY_MS;
  }
  return null;
}

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
function toFaDigits(value: string): string {
  return value.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

function pad2(v: number): string {
  return String(v).padStart(2, "0");
}

/** «2026-12-09» → «۱۴۰۵/۰۹/۱۸»؛ ورودی نامعتبر null می‌دهد. */
export function gregorianIsoToJalali(iso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const parts = gregorianToJalali(new Date(`${iso}T00:00:00.000Z`));
  if (!parts) return null;
  return toFaDigits(`${parts.year}/${pad2(parts.month)}/${pad2(parts.day)}`);
}

/** متن جلالی تایپ‌شده («۱۴۰۴/۹/۱۸»، «1404-09-18») → «2026-12-09» میلادی؛ نامعتبر null می‌دهد. */
export function jalaliTextToGregorianIso(text: string): string | null {
  const latin = text
    .trim()
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const match = /^(\d{4})[/\-.\s](\d{1,2})[/\-.\s](\d{1,2})$/.exec(latin);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1300 || year > 1500) return null;
  const gregorian = jalaliToGregorian(year, month, day);
  if (!gregorian) return null;
  // رفت‌وبرگشت: اگر تاریخ جلالی ورودی واقعاً وجود داشته باشد، تبدیل برمی‌گردد.
  const roundTrip = gregorianToJalali(gregorian);
  if (!roundTrip || compareJalali(roundTrip, { year, month, day }) !== 0) return null;
  return gregorian.toISOString().slice(0, 10);
}

/** نمایش خوانا برای تاریخ‌های جدول: «2026-12-09» → «۱۸ آذر ۱۴۰۵»؛ نامعتبر همان رشته ورودی. */
export function formatJalaliDate(value: string | Date): string {
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const utcDate = new Date(`${value}T00:00:00.000Z`);
      if (
        utcDate.getUTCFullYear() === year &&
        utcDate.getUTCMonth() === month - 1 &&
        utcDate.getUTCDate() === day
      ) {
        return utcDate.toLocaleDateString("fa-IR", { dateStyle: "long", timeZone: "UTC" });
      }
    }
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("fa-IR", { dateStyle: "long" });
}
