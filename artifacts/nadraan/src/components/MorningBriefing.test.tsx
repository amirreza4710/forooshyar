import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MorningBriefing } from "./MorningBriefing";

vi.stubGlobal("React", React);
vi.mock("@/lib/auth", () => ({ getToken: () => "test-token" }));
const request = vi.fn();
let client: QueryClient;
const fixture = () => ({
  overdueCollections: { count: 9, totalAmount: 20000000, items: Array.from({ length: 6 }, (_, i) => ({ id: i + 1, code: `C${i + 1}`, customerId: i + 10, customerName: `مشتری ${i + 1}`, amount: 1000000, dueDate: "2026-11-20T00:00:00Z", method: "CHEQUE" })) },
  targetsPacing: { achievedAmount: 1700, totalTargetAmount: 10000, pacingPercent: 55, expectedLinearPacingPercent: 50, onTrack: true },
  visitCompliance: { totalVisitsToday: 8, completedVisitsToday: 3, inProgressVisitsToday: 2, orderedVisitsToday: 1, complianceRatePercent: 38 },
});
beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); request.mockReset(); vi.stubGlobal("fetch", request); });
afterEach(() => { cleanup(); client.clear(); vi.unstubAllGlobals(); vi.stubGlobal("React", React); });
function show() { return render(<QueryClientProvider client={client}><MorningBriefing /></QueryClientProvider>); }
it("حالت بارگذاری با صفر مالی جایگزین نمی‌شود", () => {
  request.mockReturnValue(new Promise(() => {})); show();
  expect(screen.getByRole("status").textContent).toContain("گزارش صبحگاهی");
  expect(screen.queryByText("۰ ریال")).toBeNull();
});
it("شاخص‌های سرور، پنج ردیف اول، مبلغ و پیگیری مشتری را نشان می‌دهد", async () => {
  request.mockResolvedValue(Response.json(fixture())); show();
  await screen.findByText("مطابق برنامه");
  expect(request).toHaveBeenCalledWith("/api/dashboard/morning-briefing", expect.objectContaining({ credentials: "include", headers: expect.objectContaining({ Authorization: "Bearer test-token" }), signal: expect.any(AbortSignal) }));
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
it("خطای درخواست قابل بازیابی است و شاخص جعلی ندارد", async () => {
  request.mockResolvedValueOnce(new Response("", { status: 500 })).mockResolvedValueOnce(Response.json(fixture())); show();
  expect((await screen.findByRole("alert")).textContent).toContain("ناموفق");
  expect(screen.queryByText("۰ ریال")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "تلاش مجدد" }));
  await screen.findByText("مطابق برنامه");
  expect(request).toHaveBeenCalledTimes(2);
});
it.each(["overdueCollections", "targetsPacing", "visitCompliance"] as const)("پاسخ ناقص %s خطا نشان می‌دهد", async key => {
  request.mockResolvedValue(Response.json({ ...fixture(), [key]: null })); show();
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("مطابق برنامه")).toBeNull();
});
it.each(["amount", "dueDate"] as const)("فیلد نامعتبر %s به فهرست مالی راه نمی‌یابد", async key => {
  const data = fixture();
  if (key === "amount") data.overdueCollections.items[0].amount = -1;
  else data.overdueCollections.items[0].dueDate = "invalid";
  request.mockResolvedValue(Response.json(data)); show(); expect(await screen.findByRole("alert")).toBeTruthy();
});
it("درخواست معلق با خروج از صفحه لغو می‌شود", () => {
  request.mockReturnValue(new Promise(() => {}));
  const { unmount } = show();
  const signal = request.mock.calls[0][1].signal as AbortSignal;
  unmount();
  expect(signal.aborted).toBe(true);
});
it("حالت خالی واقعی و هدف تعریف‌نشده روشن است", async () => {
  const data = fixture(); data.overdueCollections = { count: 0, totalAmount: 0, items: [] }; data.targetsPacing.totalTargetAmount = 0;
  data.visitCompliance = { totalVisitsToday: 0, completedVisitsToday: 0, inProgressVisitsToday: 0, orderedVisitsToday: 0, complianceRatePercent: 0 };
  request.mockResolvedValue(Response.json(data)); show();
  expect(await screen.findByText("وصولی سررسیدشده‌ای وجود ندارد.")).toBeTruthy();
  expect(screen.getByText("هدف مبلغی ثبت نشده است.")).toBeTruthy();
  expect(screen.getByText("امروز هنوز ویزیتی ثبت نشده است.")).toBeTruthy();
});
it("وضعیت عقب‌ماندگی از onTrack سرور و درصد بالای صد حفظ می‌شود", async () => {
  const data = fixture(); data.targetsPacing.onTrack = false; data.targetsPacing.pacingPercent = 120;
  request.mockResolvedValue(Response.json(data)); show();
  expect(await screen.findByText("نیاز به پیگیری")).toBeTruthy();
  expect(screen.getByText("۱۲۰٪")).toBeTruthy();
  expect(screen.getByRole("progressbar", { name: "پیشرفت تارگت‌ها" }).getAttribute("value")).toBe("100");
});
