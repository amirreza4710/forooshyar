import { describe, it, expect } from "vitest";
import {
  calcOrderTotalsWithVat,
  calcVatAmount,
  hasVat,
  parseVatRateInput,
  vatRowLabel,
} from "./vat";

/** تست‌های خالص منطق مالیات فرانت‌اند (Fix B) — بدون سرور. */
describe("VAT helpers (Fix B)", () => {
  it("calcVatAmount: 100,000 at 10% → 10,000; rate 0/unset → 0", () => {
    expect(calcVatAmount(100_000, 10)).toBe(10_000);
    expect(calcVatAmount(100_000, 0)).toBe(0);
    expect(calcVatAmount(100_000, null)).toBe(0);
    expect(calcVatAmount(100_000, undefined)).toBe(0);
  });

  it("calcOrderTotalsWithVat: 100,000 at 10% → VAT 10,000, total 110,000; rate 0 → unchanged", () => {
    expect(calcOrderTotalsWithVat(100_000, 0, 10)).toEqual({
      vatAmount: 10_000,
      total: 110_000,
    });
    expect(calcOrderTotalsWithVat(120_000, 20_000, 10)).toEqual({
      vatAmount: 10_000,
      total: 110_000,
    });
    expect(calcOrderTotalsWithVat(100_000, 20_000, 0)).toEqual({
      vatAmount: 0,
      total: 80_000,
    });
  });

  it("hasVat is true only when a real VAT amount was recorded", () => {
    expect(hasVat({ vatAmount: 10_000 })).toBe(true);
    expect(hasVat({ vatAmount: 0 })).toBe(false);
    expect(hasVat({})).toBe(false);
    expect(hasVat({ vatAmount: null })).toBe(false);
  });

  it("vatRowLabel shows the rate when present", () => {
    expect(vatRowLabel(10)).toContain("۱۰٪");
    expect(vatRowLabel(0)).toBe("مالیات بر ارزش افزوده");
    expect(vatRowLabel(undefined)).toBe("مالیات بر ارزش افزوده");
  });

  it("parseVatRateInput: empty means 0; rejects non-numeric and out-of-range input", () => {
    expect(parseVatRateInput("")).toEqual({ ok: true, value: 0 });
    expect(parseVatRateInput("10")).toEqual({ ok: true, value: 10 });
    expect(parseVatRateInput("۹٫۵")).toEqual({ ok: true, value: 9.5 });
    expect(parseVatRateInput("100")).toEqual({ ok: true, value: 100 });
    expect(parseVatRateInput("-1").ok).toBe(false);
    expect(parseVatRateInput("101").ok).toBe(false);
    expect(parseVatRateInput("abc").ok).toBe(false);
  });
});
