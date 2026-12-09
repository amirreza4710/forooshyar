import { describe, it, expect } from "vitest";
import { formatMoney, formatFaNumber, toFaDigits } from "./money";
import { publicCode, displayCode, maskSayyad } from "./display-code";
import { categoryStyle } from "./category-style";

describe("قالب مبلغ یکتا", () => {
  it("فقط ریال، با ارقام فارسی و بدون واحد دوم", () => {
    expect(formatMoney(12500)).toBe("۱۲٬۵۰۰ ریال");
    expect(formatMoney(0)).toBe("۰ ریال");
    expect(formatFaNumber(200)).toBe("۲۰۰");
    expect(toFaDigits("0")).toBe("۰");
    expect(toFaDigits(123)).toBe("۱۲۳");
  });
});

describe("پنهان‌سازی کد آزمایشی و ماسک صیاد", () => {
  it("کدهای آزمایشی سید پنهان و کد واقعی نمایان می‌ماند", () => {
    expect(publicCode("COL-PILOT-001")).toBeNull();
    expect(publicCode("COL-DEMO2-001")).toBeNull();
    expect(publicCode("VIS-PILOT-003")).toBeNull();
    expect(publicCode("ORD-DEMO2-001")).toBeNull();
    expect(publicCode("ORD-1001")).toBe("ORD-1001");
    expect(publicCode("TAR-0001")).toBe("TAR-0001");
    expect(displayCode("COL-PILOT-001", 7)).toBe("#7");
    expect(displayCode("ORD-1001", 7)).toBe("ORD-1001");
  });
  it("شناسه صیادی فقط ۴ رقم آخر را نشان می‌دهد", () => {
    expect(maskSayyad("1234567890123456")).toBe("•••• •••• •••• ۳۴۵۶");
    expect(maskSayyad(null)).toBeNull();
    expect(maskSayyad("12")).toBe("••••");
  });
});

describe("سبک دسته‌بندی محصول", () => {
  it("هر دسته ایموجی و رنگ متمایز خودش را دارد", () => {
    const styles = ["نوشیدنی", "تنقلات", "لبنیات", "قهوه و دمنوش", "شوینده", "کنسرو و سس", "بیسکویت و کیک", "آدامس و آبنبات"].map(categoryStyle);
    const emojis = new Set(styles.map((s) => s.emoji));
    const tiles = new Set(styles.map((s) => s.tile));
    expect(emojis.size).toBe(styles.length);
    expect(tiles.size).toBe(styles.length);
  });
  it("دسته ناشناخته سبک پایدار می‌گیرد", () => {
    expect(categoryStyle("دسته عجیب")).toEqual(categoryStyle("دسته عجیب"));
  });
});
