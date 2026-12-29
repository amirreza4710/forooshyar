import * as React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import OrdersPage from "./orders";
vi.stubGlobal("React", React);
const state = vi.hoisted(() => ({ role: "ویزیتور / نماینده فروش", orders: [] as unknown[] }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { role: state.role } }) }));
vi.mock("@/components/OrderDetail", () => ({ OrderDetail: () => null }));
vi.mock("@workspace/api-client-react", () => ({ useListOrders: () => ({ data: state.orders }), useUpdateOrder: () => ({ mutate: vi.fn() }), getListOrdersQueryKey: () => ["orders"] }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
afterEach(() => { cleanup(); state.role = "ویزیتور / نماینده فروش"; state.orders = []; });
it("نماینده از اقدام موبایل به فرم سفارش می‌رود", () => {
  render(<OrdersPage />);
  expect(screen.getByRole("link", { name: "ثبت سفارش جدید" }).getAttribute("href")).toBe("/new-order");
});
it("نقش بدون مجوز ثبت سفارش اقدام ایجاد ندارد", () => {
  state.role = "موزع / راننده";
  render(<OrdersPage />);
  expect(screen.queryByRole("link", { name: "ثبت سفارش جدید" })).toBeNull();
});
it("سرستون‌های مرتب‌سازی سفارشات دکمه کیبورد و aria-sort معتبر دارند", () => {
  state.orders = [
    { id: 1, code: "ORD-1", customerName: "ب", repName: "نماینده", total: 100, createdAt: "2026-01-01T00:00:00Z", status: "در انتظار" },
    { id: 2, code: "ORD-2", customerName: "آ", repName: "نماینده", total: 500, createdAt: "2026-01-02T00:00:00Z", status: "تایید شده" },
  ];
  render(<OrdersPage />);
  for (const label of ["مشتری", "مبلغ (ریال)", "تاریخ", "وضعیت"]) {
    const btn = screen.getByRole("button", { name: label });
    expect(btn.getAttribute("type")).toBe("button");
    expect(btn.className).toContain("focus-visible:ring-2");
    expect(btn.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  }
  const dateTh = screen.getByRole("button", { name: "تاریخ" }).closest("th");
  const totalBtn = screen.getByRole("button", { name: "مبلغ (ریال)" });
  const totalTh = totalBtn.closest("th");
  expect(dateTh?.getAttribute("aria-sort")).toBe("descending");
  expect(totalTh?.getAttribute("aria-sort")).toBe("none");
  fireEvent.click(totalBtn);
  expect(totalTh?.getAttribute("aria-sort")).toBe("descending");
  expect(dateTh?.getAttribute("aria-sort")).toBe("none");
  fireEvent.click(totalBtn);
  expect(totalTh?.getAttribute("aria-sort")).toBe("ascending");
});
it("چک‌باکس‌های انتخاب سفارش و کلاس‌های تمرکز فیلتر و وضعیت درست کار می‌کنند", () => {
  state.role = "مدیر فروش";
  state.orders = [
    { id: 1, code: "ORD-1", customerName: "الف", repName: "نماینده", total: 100, createdAt: "2026-01-01T00:00:00Z", status: "در انتظار" },
    { id: 2, code: "ORD-2", customerName: "ب", repName: "نماینده", total: 200, createdAt: "2026-01-02T00:00:00Z", status: "تایید شده" },
  ];
  render(<OrdersPage />);
  const selectAll = screen.getByRole("checkbox", { name: "انتخاب همه" });
  const row1 = screen.getByRole("checkbox", { name: "انتخاب سفارش ORD-1" });
  expect(selectAll.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(row1);
  expect(row1.getAttribute("aria-checked")).toBe("true");
  expect(selectAll.getAttribute("aria-checked")).toBe("mixed");
  fireEvent.click(selectAll);
  expect(selectAll.getAttribute("aria-checked")).toBe("true");
  for (const label of ["از تاریخ", "تا تاریخ"]) {
    const wrapper = screen.getByLabelText(label).closest("div");
    expect(wrapper?.className).toContain("focus-within:ring-2");
    expect(wrapper?.className).toContain("focus-within:border-primary");
  }
  const statusSelect = screen.getByLabelText("وضعیت سفارش ORD-1");
  expect(statusSelect.className).toContain("focus-visible:ring-2");
  expect(statusSelect.className).not.toContain("focus:outline-none");
});
