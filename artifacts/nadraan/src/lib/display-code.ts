// پنهان‌سازی شناسه‌های آزمایشی و شماره‌های حساس در UI (PR-3).
// کدهای سید آزمایشی (COL-PILOT-… ،VIS-PILOT-… و…) شناسه داخلی‌اند و
// نباید در رابط کاربری دیده شوند؛ کد واقعی (ORD-… ،TAR-… ،VIS-…) دست‌نخورده می‌ماند.

import { toFaDigits } from "./money";

/** پیشوند کدهای آزمایشی سید که نمایش‌شان در UI ممنوع است. */
const TEST_CODE_PREFIXES = ["COL-PILOT-", "COL-DEMO2-", "VIS-PILOT-", "VIS-DEMO2-", "ORD-DEMO2-"];

/** کد را فقط وقتی برمی‌گرداند که آزمایشی نباشد؛ در غیر این صورت null. */
export function publicCode(code: string | null | undefined): string | null {
  if (!code) return null;
  return TEST_CODE_PREFIXES.some((prefix) => code.startsWith(prefix)) ? null : code;
}

/** شناسه نمایشی: کد واقعی، یا اگر کد آزمایشی/خالی بود «#id». */
export function displayCode(code: string | null | undefined, id: number | string): string {
  return publicCode(code) ?? `#${id}`;
}

/** شناسه صیادی ۱۶رقمی را ماسک می‌کند و فقط ۴ رقم آخر را نشان می‌دهد:
 * «1234567890123456» → «•••• •••• •••• ۳۴۵۶». ورودی خالی null می‌دهد. */
export function maskSayyad(sayyad: string | null | undefined): string | null {
  if (!sayyad) return null;
  const digits = sayyad.replace(/\D/g, "");
  if (digits.length < 4) return "••••";
  return `•••• •••• •••• ${toFaDigits(digits.slice(-4))}`;
}
