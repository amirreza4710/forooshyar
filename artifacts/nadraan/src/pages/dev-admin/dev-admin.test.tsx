import * as React from "react";
import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
vi.stubGlobal("React", React);

vi.mock("wouter", () => ({
  Link: ({ href, children, ...rest }: Record<string, unknown>) => (
    // eslint-disable-next-line jsx-a11y/anchor-has-content
    <a href={href as string} {...rest}>
      {children as React.ReactNode}
    </a>
  ),
  useLocation: () => ["/dev-admin", vi.fn()],
}));

import DevAdminOverviewPage from "./overview";
import DevAdminErrorsPage from "./errors";
import { formatUptime } from "./shared";

const state = vi.hoisted(() => ({
  overview: undefined as unknown,
  overviewError: undefined as unknown,
  overviewLoading: false,
  version: { gitSha: "abc1234", buildTime: "2026-12-10T00:00:00Z" },
  versionError: undefined as unknown,
  errors: undefined as unknown,
  errorsError: undefined as unknown,
}));

vi.mock("@workspace/api-client-react", () => ({
  useGetDevAdminOverview: () => ({
    data: state.overview,
    error: state.overviewError,
    isLoading: state.overviewLoading,
    isError: !!state.overviewError,
    refetch: vi.fn(),
  }),
  useGetDevAdminVersion: () => ({
    data: state.version,
    error: state.versionError,
    isLoading: false,
    isError: !!state.versionError,
    refetch: vi.fn(),
  }),
  useListDevAdminErrors: () => ({
    data: state.errors,
    error: state.errorsError,
    isLoading: false,
    isError: !!state.errorsError,
    refetch: vi.fn(),
  }),
}));

const OVERVIEW = {
  dbOk: true,
  uptimeSeconds: 9000,
  version: { gitSha: "abc1234", buildTime: "2026-12-10T00:00:00Z" },
  counts: {
    organizations: 2,
    users: 7,
    activeSessions24h: 3,
    ordersToday: 5,
    gmvToday: 1234567,
    collectionsToday: 4,
    collectionsAmountToday: 890000,
    failedLogins24h: 1,
    errorEvents24h: 2,
  },
};

beforeEach(() => {
  state.overview = OVERVIEW;
  state.overviewError = undefined;
  state.overviewLoading = false;
  state.version = { gitSha: "abc1234", buildTime: "2026-12-10T00:00:00Z" };
  state.versionError = undefined;
  state.errors = [
    { id: 1, method: "POST", path: "/api/orders", status: 500, message: "خطای داخلی", requestId: "req-1", userId: 1, ipAddress: "127.0.0.1", createdAt: "2026-12-10T03:00:00Z" },
  ];
  state.errorsError = undefined;
});
afterEach(cleanup);

it("نمای کلی: شاخص‌ها و مبلغ GMV را نشان می‌دهد، نه صفر ساختگی", () => {
  render(<DevAdminOverviewPage />);
  expect(screen.getByText("API و دیتابیس سالم")).toBeTruthy();
  expect(screen.getByText(/۲ ساعت و ۳۰ دقیقه/)).toBeTruthy();
  expect(screen.getByText("abc1234")).toBeTruthy();
  expect(screen.getByText("۱٬۲۳۴٬۵۶۷ ریال")).toBeTruthy();
  expect(screen.getByText("۸۹۰٬۰۰۰ ریال")).toBeTruthy();
  expect(screen.queryByText("۰ ریال")).toBeNull();
});

it("نمای کلی: وقتی نسخه «نامشخص» است، راهنمای ست‌کردن env را نشان می‌دهد", () => {
  state.version = { gitSha: "نامشخص", buildTime: "نامشخص" };
  render(<DevAdminOverviewPage />);
  expect(screen.getAllByText("نامشخص")).toHaveLength(2);
  expect(screen.getByText(/GIT_SHA\/BUILD_TIME/)).toBeTruthy();
});

it("نمای کلی: خطای 403 کارت دسترسی غیرمجاز می‌دهد، نه داشبورد خالی", () => {
  state.overviewError = { status: 403 };
  render(<DevAdminOverviewPage />);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.getByText(/فقط برای دولوپر/)).toBeTruthy();
  expect(screen.queryByText("۱٬۲۳۴٬۵۶۷ ریال")).toBeNull();
});

it("نمای کلی: خطای غیر 403 پیام خطا و تلاش مجدد می‌دهد، نه صفر ساختگی", () => {
  state.overviewError = { status: 500 };
  render(<DevAdminOverviewPage />);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.getByText("تلاش مجدد")).toBeTruthy();
  expect(screen.queryByText("۰ ریال")).toBeNull();
});

it("تب‌ها: فقط نمای کلی و خطاها — بدون سازمان‌ها/کاربران/ممیزی", () => {
  render(<DevAdminOverviewPage />);
  const nav = screen.getByRole("navigation", {
    name: "بخش‌های پنل دولوپر",
  });
  expect(within(nav).getByText("نمای کلی")).toBeTruthy();
  expect(within(nav).getByText("خطاها")).toBeTruthy();
  expect(within(nav).queryByText("سازمان‌ها")).toBeNull();
  expect(within(nav).queryByText("کاربران")).toBeNull();
  expect(within(nav).queryByText("ممیزی")).toBeNull();
});

it("خطاها: ردیف خطا و باز کردن جزئیات را نشان می‌دهد", () => {
  render(<DevAdminErrorsPage />);
  expect(screen.getByText("۵۰۰")).toBeTruthy();
  expect(screen.getByText("خطای داخلی")).toBeTruthy();
  fireEvent.click(screen.getByText("دیدن"));
  expect(screen.getByText(/req-1/)).toBeTruthy();
});

it("خطاها: خطای 403 کارت دسترسی غیرمجاز می‌دهد", () => {
  state.errorsError = { status: 403 };
  render(<DevAdminErrorsPage />);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.getByText(/فقط برای دولوپر/)).toBeTruthy();
});

it("formatUptime: روز/ساعت/دقیقه را فارسی می‌کند", () => {
  expect(formatUptime(9000)).toBe("۲ ساعت و ۳۰ دقیقه");
  expect(formatUptime(90000)).toBe("۱ روز و ۱ ساعت");
  expect(formatUptime(45)).toBe("کمتر از یک دقیقه");
});
