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
  it("تاریخ‌های دقیق YYYY-MM-DD را مستقل از منطقه زمانی در UTC قالب‌بندی می‌کند و سایر ورودی‌ها را در مسیر قبلی نگه می‌دارد", () => {
    // تاریخ‌های دقیق و معتبر تقویمی: همیشه در UTC
    expect(formatJalaliDate("2026-12-09")).toBe("۱۸ آذر ۱۴۰۵");
    expect(formatJalaliDate("2024-02-29")).toBe("۱۰ اسفند ۱۴۰۲"); // سال کبیسه
    expect(formatJalaliDate("2025-03-21")).toBe("۱ فروردین ۱۴۰۴"); // نوروز

    // سرریز تقویمی و ماه نامعتبر: نباید در مسیر UTC بازگردند
    const overflowDate = new Date("2026-02-30");
    expect(formatJalaliDate("2026-02-30")).toBe(
      Number.isNaN(overflowDate.getTime())
        ? "2026-02-30"
        : overflowDate.toLocaleDateString("fa-IR", { dateStyle: "long" }),
    );
    expect(formatJalaliDate("2026-13-01")).toBe("2026-13-01");

    // فاصله یا خط جدید پیرامون YYYY-MM-DD: نباید مسیر date-only UTC را بگیرد
    for (const padded of [" 2026-12-09", "2026-12-09 ", " 2026-12-09 ", "2026-12-09\n", "\n2026-12-09"]) {
      const parsed = new Date(padded);
      const expected = Number.isNaN(parsed.getTime())
        ? padded
        : parsed.toLocaleDateString("fa-IR", { dateStyle: "long" });
      expect(formatJalaliDate(padded)).toBe(expected);
    }

    // کنترل‌های مهر زمان کامل و شیء Date: همچنان مسیر قبلی (منطقه زمانی محلی)
    const timestamp = "2026-12-09T12:00:00Z";
    expect(formatJalaliDate(timestamp)).toBe(
      new Date(timestamp).toLocaleDateString("fa-IR", { dateStyle: "long" }),
    );
    const midnightTimestamp = "2026-12-09T00:00:00Z";
    expect(formatJalaliDate(midnightTimestamp)).toBe(
      new Date(midnightTimestamp).toLocaleDateString("fa-IR", { dateStyle: "long" }),
    );
    const dateObj = new Date("2026-12-09T12:00:00Z");
    expect(formatJalaliDate(dateObj)).toBe(
      dateObj.toLocaleDateString("fa-IR", { dateStyle: "long" }),
    );
    const midnightDateObj = new Date("2026-12-09T00:00:00Z");
    expect(formatJalaliDate(midnightDateObj)).toBe(
      midnightDateObj.toLocaleDateString("fa-IR", { dateStyle: "long" }),
    );
  });
});
