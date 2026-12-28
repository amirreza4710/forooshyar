import * as React from "react";
import { it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import Targets from "./targets";
vi.stubGlobal("React", React);
const m = vi.hoisted(() => ({ role: "ویزیتور / نماینده فروش", list: { data: [] as unknown, isLoading: false, isError: false, refetch: vi.fn() }, create: vi.fn() }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { role: m.role } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@workspace/api-client-react", () => ({ useListTargets: () => m.list, useListUsers: () => ({ data: [{ id: 1, name: "نماینده" }] }), useCreateTarget: () => ({ mutate: m.create }), useUpdateTarget: () => ({ mutate: vi.fn() }), getListTargetsQueryKey: () => ["targets"], getGetTargetsSummaryQueryKey: () => ["summary"] }));
afterEach(() => { cleanup(); m.role = "ویزیتور / نماینده فروش"; m.list.data = []; vi.clearAllMocks(); });
it("نماینده هدف خالی را می‌بیند و امکان ایجاد ندارد", () => { render(<Targets />); expect(screen.getByText("هدفی یافت نشد.")).toBeTruthy(); expect(screen.queryByRole("button", { name: "ایجاد هدف" })).toBeNull(); });
it("مدیر هدف ریالی معتبر را ارسال می‌کند", () => { m.role = "مدیر فروش"; render(<Targets />); fireEvent.click(screen.getByRole("button", { name: "ایجاد هدف" })); for (const [name, value] of [["عنوان", "هدف ماه"], ["ویزیتور", "1"], ["شروع دوره", "۱۴۰۵/۰۸/۱۰"], ["پایان دوره", "۱۴۰۵/۰۹/۰۹"], ["مبلغ هدف", "۱۲۳۴۵"]]) fireEvent.change(screen.getByLabelText(name), { target: { value } }); fireEvent.blur(screen.getByLabelText("شروع دوره")); fireEvent.blur(screen.getByLabelText("پایان دوره")); fireEvent.click(screen.getByRole("button", { name: "ذخیره هدف" })); expect(m.create.mock.calls[0][0].data).toMatchObject({ userId: 1, targetAmount: 12345, targetType: "AMOUNT" }); });

const calendarTarget = {
  id: 1, code: "TAR-0001", userId: 1, repName: "نماینده", title: "هدف تقویمی",
  targetType: "AMOUNT", targetAmount: 1000, targetQuantity: 0,
  achievedAmount: 0, achievedQuantity: 0, status: "IN_PROGRESS",
  achievementRate: 0, quantityAchievementRate: 0, notes: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};
function expectPeriod(startDate: unknown, endDate: unknown, startLabel: string, endLabel: string) {
  m.list.data = [{ ...calendarTarget, startDate, endDate }];
  render(<Targets />);
  expect(screen.getByText(`${startLabel} تا ${endLabel}`)).toBeTruthy();
}
function legacyDateLabel(value: string | Date | null): string {
  const date = value instanceof Date ? value : value === null ? new Date(0) : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("fa-IR", { dateStyle: "long" });
}
// Force only the implicit local timezone during this synchronous render assertion.
function withLocalTimeZone(timeZone: string, run: () => void) {
  const original = Date.prototype.toLocaleDateString;
  const spy = vi.spyOn(Date.prototype, "toLocaleDateString").mockImplementation(
    function (this: Date, locales, options) {
      return original.call(this, locales, options?.timeZone === undefined ? { ...options, timeZone } : options);
    },
  );
  try {
    run();
  } finally {
    spy.mockRestore();
  }
}
it("بازهٔ هدف از ISO کامل UTC API در مرز نوروز مستقل از منطقهٔ زمانی نمایش داده می‌شود", () => {
  withLocalTimeZone("America/New_York", () => {
    expectPeriod("2026-03-21T00:00:00.000Z", "2026-03-22T00:00:00.000Z", "۱ فروردین ۱۴۰۵", "۲ فروردین ۱۴۰۵");
  });
});
it("تاریخ تقویمی UTC هدف برای مهر زمان غیر نیمه‌شب نیز با فرم ویرایش هماهنگ است", () => {
  withLocalTimeZone("Pacific/Auckland", () => {
    expectPeriod("2026-03-21T23:30:00.000Z", "2026-03-22T23:30:00.000Z", "۱ فروردین ۱۴۰۵", "۲ فروردین ۱۴۰۵");
  });
});
it("تاریخ day-only در مرز سال کبیسهٔ جلالی ثابت می‌ماند", () => {
  expectPeriod("2025-03-20", "2025-03-21", "۳۰ اسفند ۱۴۰۳", "۱ فروردین ۱۴۰۴");
});
it("تاریخ کبیسهٔ میلادی در ISO کامل API به روز قبل جابه‌جا نمی‌شود", () => {
  expectPeriod("2024-02-29T00:00:00.000Z", "2024-03-01T00:00:00.000Z", "۱۰ اسفند ۱۴۰۲", "۱۱ اسفند ۱۴۰۲");
});
it("ورودی نامعتبر و null همان مسیر نمایش قبلی را حفظ می‌کنند", () => {
  expectPeriod("نامعتبر", null, "نامعتبر", legacyDateLabel(null));
});
it("مهر زمان سرریز یا offset غیرکاننیکال به مسیر تاریخ تقویمی API وارد نمی‌شود", () => {
  const overflow = "2026-02-30T00:00:00.000Z";
  const offset = "2026-03-21T00:00:00.000+03:30";
  expectPeriod(overflow, offset, legacyDateLabel(overflow), legacyDateLabel(offset));
});
it("شیء Date همچنان مسیر محلی پیشین را طی می‌کند", () => {
  const start = new Date("2026-03-21T00:00:00.000Z");
  const end = new Date("2026-03-21T23:30:00.000Z");
  expectPeriod(start, end, legacyDateLabel(start), legacyDateLabel(end));
});
