import { describe, it, expect, vi } from "vitest";
import { organizationsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  assertValidVatRate,
  calcOrderTotalsWithVat,
  calcVatAmount,
  parseVatRate,
  getOrgVatRate,
  type VatTx,
} from "./vat";

/**
 * تست‌های خالص منطق مالیات بر ارزش افزوده (Fix B) — بدون دیتابیس.
 * - اعتبارسنجی نرخ: ۰ تا ۱۰۰ مجاز؛ کمتر از ۰، بیشتر از ۱۰۰ و غیرعدد رد می‌شوند.
 * - ریاضی جمع: مالیات روی مبلغ پس از تخفیف؛ نرخ ۰ یعنی جمع دقیقاً مثل قبل.
 */
describe("VAT rate validation + order totals (Fix B)", () => {
  it("parseVatRate accepts 0, 100, decimals and numeric strings; null/undefined/empty means unset", () => {
    expect(parseVatRate(0)).toBe(0);
    expect(parseVatRate(10)).toBe(10);
    expect(parseVatRate(100)).toBe(100);
    expect(parseVatRate(9.5)).toBe(9.5);
    expect(parseVatRate("10")).toBe(10);
    expect(parseVatRate(" 9.5 ")).toBe(9.5);
    expect(parseVatRate(null)).toBeNull();
    expect(parseVatRate(undefined)).toBeNull();
    expect(parseVatRate("")).toBeNull();
    expect(parseVatRate("   ")).toBeNull();
  });

  it("parseVatRate rejects below 0, above 100 and non-numeric values", () => {
    expect(parseVatRate(-1)).toBeNull();
    expect(parseVatRate(-0.01)).toBeNull();
    expect(parseVatRate(100.01)).toBeNull();
    expect(parseVatRate(101)).toBeNull();
    expect(parseVatRate("abc")).toBeNull();
    expect(parseVatRate("10%")).toBeNull();
    expect(parseVatRate(NaN)).toBeNull();
    expect(parseVatRate(Infinity)).toBeNull();
    expect(parseVatRate({})).toBeNull();
  });

  it("assertValidVatRate returns the rate, normalizes unset to 0, and throws 400 on invalid input", () => {
    expect(assertValidVatRate(10)).toBe(10);
    expect(assertValidVatRate(0)).toBe(0);
    expect(assertValidVatRate(null)).toBe(0);
    expect(assertValidVatRate(undefined)).toBe(0);
    expect(assertValidVatRate("")).toBe(0);
    for (const bad of [-1, 101, "abc", NaN]) {
      expect(() => assertValidVatRate(bad)).toThrowError(/بین ۰ تا ۱۰۰/);
      try {
        assertValidVatRate(bad);
      } catch (err) {
        expect((err as { status?: number }).status).toBe(400);
      }
    }
  });

  it("calcVatAmount: subtotal 100,000 at 10% → VAT 10,000", () => {
    expect(calcVatAmount(100_000, 10)).toBe(10_000);
    expect(calcVatAmount(100_000, 0)).toBe(0);
    expect(calcVatAmount(100_000, null)).toBe(0);
    expect(calcVatAmount(100_000, undefined)).toBe(0);
  });

  it("calcOrderTotalsWithVat: subtotal 100,000 at 10% → VAT 10,000, total 110,000", () => {
    expect(calcOrderTotalsWithVat(100_000, 0, 10)).toEqual({
      vatAmount: 10_000,
      total: 110_000,
    });
  });

  it("VAT is charged on the amount after discount, not on the gross subtotal", () => {
    // جمع ۱۲۰٬۰۰۰، تخفیف ۲۰٬۰۰۰، نرخ ۱۰٪ → مبنا ۱۰۰٬۰۰۰، مالیات ۱۰٬۰۰۰، جمع ۱۱۰٬۰۰۰
    expect(calcOrderTotalsWithVat(120_000, 20_000, 10)).toEqual({
      vatAmount: 10_000,
      total: 110_000,
    });
  });

  it("rate 0 or unset leaves totals exactly as today", () => {
    expect(calcOrderTotalsWithVat(100_000, 20_000, 0)).toEqual({
      vatAmount: 0,
      total: 80_000,
    });
    expect(calcOrderTotalsWithVat(100_000, 20_000, null)).toEqual({
      vatAmount: 0,
      total: 80_000,
    });
    expect(calcOrderTotalsWithVat(100_000, 20_000, undefined)).toEqual({
      vatAmount: 0,
      total: 80_000,
    });
  });

  it("rounds the VAT amount to the nearest Rial", () => {
    // ۹۹۹ × ۱۰٪ = ۹۹٫۹ → ۱۰۰
    expect(calcVatAmount(999, 10)).toBe(100);
    expect(calcOrderTotalsWithVat(999, 0, 10)).toEqual({
      vatAmount: 100,
      total: 1099,
    });
  });

  it("never charges VAT on a zero or negative base", () => {
    expect(calcVatAmount(0, 10)).toBe(0);
    expect(calcOrderTotalsWithVat(0, 0, 10)).toEqual({
      vatAmount: 0,
      total: 0,
    });
  });
});

describe("persisted organization VAT rate", () => {
  function mockReader() {
    const limit = vi.fn();
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    return { tx: { select } as unknown as VatTx, select, from, where, limit };
  }

  it.each([0, 10, 9.5, 100])("returns persisted numeric rate %s", async (rate) => {
    const { tx, select, from, where, limit } = mockReader();
    limit.mockResolvedValue([{ vatRate: rate }]);
    await expect(getOrgVatRate(tx, 42)).resolves.toBe(rate);
    expect(select).toHaveBeenCalledWith({ vatRate: organizationsTable.vatRate });
    expect(from).toHaveBeenCalledWith(organizationsTable);
    expect(where).toHaveBeenCalledWith(eq(organizationsTable.id, 42));
    expect(limit).toHaveBeenCalledWith(1);
  });

  it("rejects a missing organization", async () => {
    const { tx, limit } = mockReader();
    limit.mockResolvedValue([]);
    await expect(getOrgVatRate(tx, 42)).rejects.toThrow("Organization VAT rate is missing or invalid");
  });

  it.each([undefined, null, "10", "", false, true, [], {}, -1, 101, NaN, Infinity, -Infinity].map((rate) => ({ rate })))(
    "rejects invalid persisted rate $rate", async ({ rate }) => {
      const { tx, limit } = mockReader();
      limit.mockResolvedValue([{ vatRate: rate }]);
      await expect(getOrgVatRate(tx, 42)).rejects.toThrow("Organization VAT rate is missing or invalid");
    },
  );

  it("propagates a database read failure rather than inventing a zero rate", async () => {
    const { tx, limit } = mockReader();
    const error = new Error("synthetic read failure");
    limit.mockRejectedValue(error);
    await expect(getOrgVatRate(tx, 42)).rejects.toBe(error);
  });
});
