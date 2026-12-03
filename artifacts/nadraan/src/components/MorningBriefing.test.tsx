import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useGetMorningBriefing, type MorningBriefing as MorningBriefingData } from "@workspace/api-client-react";
import { MorningBriefing } from "./MorningBriefing";

vi.stubGlobal("React", React);
const query = vi.hoisted(() => ({ data: undefined as unknown, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }));
vi.mock("@workspace/api-client-react", () => ({ useGetMorningBriefing: vi.fn(() => query) }));
const fixture = (): MorningBriefingData => ({
  generatedAt: "2026-11-29T08:00:00Z",
  overdueCollections: { count: 9, totalAmount: 20000000, items: Array.from({ length: 6 }, (_, i) => ({ id: i + 1, code: `C${i + 1}`, customerId: i + 10, customerName: `مشتری ${i + 1}`, amount: 1000000, dueDate: "2026-11-20T00:00:00Z", method: "CHEQUE" })) },
  targetsPacing: { achievedAmount: 1700, totalTargetAmount: 10000, pacingPercent: 55, expectedLinearPacingPercent: 50, onTrack: true },
  visitCompliance: { totalVisitsToday: 8, completedVisitsToday: 3, inProgressVisitsToday: 2, orderedVisitsToday: 1, complianceRatePercent: 38 },
});
beforeEach(() => { vi.clearAllMocks(); query.data = fixture(); query.isPending = false; query.isError = false; query.isFetching = false; });
afterEach(cleanup);
it("حالت بارگذاری هوک رسمی با صفر مالی جایگزین نمی‌شود", () => {
  query.data = undefined; query.isPending = true; render(<MorningBriefing />);
  expect(useGetMorningBriefing).toHaveBeenCalledOnce();
  expect(screen.getByRole("status").textContent).toContain("گزارش صبحگاهی");
  expect(screen.queryByText("۰ ریال")).toBeNull();
});
it("شاخص‌های سرور، پنج ردیف اول، مبلغ و پیگیری مشتری را نشان می‌دهد", () => {
  render(<MorningBriefing />);
  expect(useGetMorningBriefing).toHaveBeenCalledOnce();
  expect(screen.getByText("مطابق برنامه")).toBeTruthy();
  const overdue = screen.getByRole("region", { name: "وصولی‌های سررسیدشده" });
  expect(within(overdue).getByText("۹ مورد")).toBeTruthy();
  expect(within(overdue).getByText("۲۰٬۰۰۰٬۰۰۰ ریال")).toBeTruthy();
  expect(within(overdue).getByText("۲٬۰۰۰٬۰۰۰ تومان")).toBeTruthy();
  expect(screen.getByText("۵۵٪")).toBeTruthy();
  expect(screen.getByText(/پیشرفت مورد انتظار: ۵۰٪/)).toBeTruthy();
  expect(screen.getByText("۳۸٪")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  expect(screen.queryByText("مشتری 6")).toBeNull();
  expect(screen.getByRole("link", { name: "پیگیری وصولی C1" }).getAttribute("href")).toBe("/collections?customerId=10");
  expect(screen.getAllByText(new Date("2026-11-20T00:00:00Z").toLocaleDateString("fa-IR"))).toHaveLength(5);
});
it("خطا به تلاش مجدد هوک رسمی متصل است و پس از بازیابی داده نمایش دارد", () => {
  query.isError = true;
  const { rerender } = render(<MorningBriefing />);
  expect(screen.getByRole("alert").textContent).toContain("ناموفق");
  expect(screen.queryByText("مطابق برنامه")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "تلاش مجدد" }));
  expect(query.refetch).toHaveBeenCalledOnce();
  query.isError = false; rerender(<MorningBriefing />);
  expect(screen.getByText("مطابق برنامه")).toBeTruthy();
});
it("هنگام بازیابی، تلاش مجدد تکراری غیرفعال است", () => {
  query.isError = true; query.isFetching = true; render(<MorningBriefing />);
  const retry = screen.getByRole("button", { name: "تلاش مجدد" }) as HTMLButtonElement;
  expect(retry.disabled).toBe(true); fireEvent.click(retry); expect(query.refetch).not.toHaveBeenCalled();
});
it.each(["overdueCollections", "targetsPacing", "visitCompliance"] as const)("پاسخ ناقص %s خطا نشان می‌دهد", key => {
  query.data = { ...fixture(), [key]: null }; render(<MorningBriefing />);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByText("مطابق برنامه")).toBeNull();
});
it.each(["amount", "dueDate"] as const)("فیلد نامعتبر %s به فهرست مالی راه نمی‌یابد", key => {
  const data = fixture();
  if (key === "amount") data.overdueCollections.items[0].amount = -1;
  else data.overdueCollections.items[0].dueDate = "invalid";
  query.data = data; render(<MorningBriefing />); expect(screen.getByRole("alert")).toBeTruthy();
});
it("حالت خالی واقعی و هدف تعریف‌نشده روشن است", () => {
  const data = fixture(); data.overdueCollections = { count: 0, totalAmount: 0, items: [] }; data.targetsPacing.totalTargetAmount = 0;
  data.visitCompliance = { totalVisitsToday: 0, completedVisitsToday: 0, inProgressVisitsToday: 0, orderedVisitsToday: 0, complianceRatePercent: 0 };
  query.data = data; render(<MorningBriefing />);
  expect(screen.getByText("وصولی سررسیدشده‌ای وجود ندارد.")).toBeTruthy();
  expect(screen.getByText("هدف مبلغی ثبت نشده است.")).toBeTruthy();
  expect(screen.getByText("امروز هنوز ویزیتی ثبت نشده است.")).toBeTruthy();
});
it("سررسید ناموجود با تاریخ نامعتبر جایگزین نمی‌شود", () => {
  const data = fixture(); data.overdueCollections.items = [{ ...data.overdueCollections.items[0], dueDate: null }];
  query.data = data; render(<MorningBriefing />);
  expect(screen.getByText(/سررسید: ثبت نشده/)).toBeTruthy();
});
it("وضعیت عقب‌ماندگی از onTrack سرور و درصد بالای صد حفظ می‌شود", () => {
  const data = fixture(); data.targetsPacing.onTrack = false; data.targetsPacing.pacingPercent = 120;
  query.data = data; render(<MorningBriefing />);
  expect(screen.getByText("نیاز به پیگیری")).toBeTruthy();
  expect(screen.getByText("۱۲۰٪")).toBeTruthy();
  expect(screen.getByRole("progressbar", { name: "پیشرفت تارگت‌ها" }).getAttribute("value")).toBe("100");
});
