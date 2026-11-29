import * as React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import OrdersPage from "./orders";
vi.stubGlobal("React", React);
const state = vi.hoisted(() => ({ role: "ویزیتور / نماینده فروش" }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { role: state.role } }) }));
vi.mock("@/components/OrderDetail", () => ({ OrderDetail: () => null }));
vi.mock("@workspace/api-client-react", () => ({ useListOrders: () => ({ data: [] }), useUpdateOrder: () => ({ mutate: vi.fn() }), getListOrdersQueryKey: () => ["orders"] }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
afterEach(() => { cleanup(); state.role = "ویزیتور / نماینده فروش"; });
it("نماینده از اقدام موبایل به فرم سفارش می‌رود", () => {
  render(<OrdersPage />);
  expect(screen.getByRole("link", { name: "ثبت سفارش جدید" }).getAttribute("href")).toBe("/new-order");
});
it("نقش بدون مجوز ثبت سفارش اقدام ایجاد ندارد", () => {
  state.role = "موزع / راننده";
  render(<OrdersPage />);
  expect(screen.queryByRole("link", { name: "ثبت سفارش جدید" })).toBeNull();
});
