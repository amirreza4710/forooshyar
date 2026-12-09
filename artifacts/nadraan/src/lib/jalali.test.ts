import { describe, it, expect } from "vitest";
import {
  gregorianToJalali,
  jalaliToGregorian,
  gregorianIsoToJalali,
  jalaliTextToGregorianIso,
  formatJalaliDate,
} from "./jalali";

describe("تبدیل جلالی", () => {
  it("میلادی به جلالی: 2026-12-09 برابر ۱۴۰۵/۰۹/۱۸ است", () => {
    expect(gregorianToJalali(new Date("2026-12-09T00:00:00.000Z"))).toEqual({ year: 1405, month: 9, day: 18 });
    expect(gregorianIsoToJalali("2026-12-09")).toBe("۱۴۰۵/۰۹/۱۸");
  });
  it("جلالی به میلادی رفت‌وبرگشت دارد", () => {
    expect(jalaliToGregorian(1405, 9, 18)?.toISOString().slice(0, 10)).toBe("2026-12-09");
    expect(jalaliTextToGregorianIso("۱۴۰۵/۰۹/۱۸")).toBe("2026-12-09");
    expect(jalaliTextToGregorianIso("1404-01-15")).toBe("2025-04-04");
  });
  it("تاریخ جلالی ناموجود را رد می‌کند", () => {
    expect(jalaliTextToGregorianIso("۱۴۰۴/۱۳/۰۱")).toBeNull();
    expect(jalaliTextToGregorianIso("۱۴۰۴/۰۷/۳۱")).toBeNull(); // مهر ۳۰ روزه است
    expect(jalaliTextToGregorianIso("۱۴۰۴/۰۹/۱۸x")).toBeNull();
    expect(jalaliTextToGregorianIso("")).toBeNull();
    expect(gregorianIsoToJalali("2026-13-01")).toBeNull();
  });
  it("نمایش جدول جلالی است", () => {
    expect(formatJalaliDate("2026-12-09")).toBe("۱۸ آذر ۱۴۰۵");
    expect(formatJalaliDate("نامعتبر")).toBe("نامعتبر");
  });
});
