import * as React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import AppLayout from "./AppLayout";
import { OrderDraftProvider, DRAFT_STORAGE_KEY } from "@/pages/new-order/OrderDraftContext";
vi.stubGlobal("React", React);
const m = vi.hoisted(() => ({ location: "/visits", navigate: vi.fn() }));
vi.mock("wouter", () => ({ useLocation: () => [m.location, m.navigate] }));
vi.mock("./Sidebar", () => ({ default: ({ onNavClick }: { onNavClick: () => void }) => <a href="/visits" onClick={onNavClick}>پیوند منو</a> }));
vi.mock("./MobileBottomNav", () => ({ default: () => <nav>ناوبری پایین</nav> }));
vi.mock("../NotificationBell", () => ({ default: () => null }));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  m.location = "/visits";
  m.navigate.mockClear();
});
function renderLayout(children: React.ReactNode) {
  return render(<OrderDraftProvider><AppLayout>{children}</AppLayout></OrderDraftProvider>);
}
it("اعلان اتصال موبایل با قطع و وصل شبکه تغییر می‌کند", () => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  renderLayout("محتوا");
  expect(screen.getByRole("status").textContent).toContain("آنلاین");
  online.mockReturnValue(false); fireEvent(window, new Event("offline"));
  expect(screen.getByRole("status").textContent).toContain("حالت محلی");
  online.mockReturnValue(true); fireEvent(window, new Event("online"));
  expect(screen.getByRole("status").textContent).toContain("متصل به سرور");
  online.mockRestore();
});
it("منوی بسته موبایل پیوند نامرئی ندارد و با گریز بسته و تمرکز برمی‌گردد", async () => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
  renderLayout(<button>محتوای صفحه</button>);
  expect(screen.queryByRole("link", { name: "پیوند منو" })).toBeNull();
  const toggle = screen.getByRole("button", { name: "باز کردن منوی اصلی" });
  toggle.focus(); fireEvent.click(toggle);
  expect(screen.getByRole("dialog", { name: "منوی اصلی" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "پیوند منو" })).toBeTruthy();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await vi.waitFor(() => expect(document.activeElement).toBe(toggle));
});
it("دکمه سبد خرید هدر به صفحه سبد می‌رود و بج تعداد زنده دارد", () => {
  sessionStorage.setItem(
    DRAFT_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      cart: [{ productId: 1, productName: "کالا", qty: 3, price: 50, image: "📦", stock: 10 }],
      customerId: null,
      discount: "0",
      paymentMethod: "CASH",
      notes: "",
      visitId: null,
    })
  );
  renderLayout("محتوا");
  expect(screen.getByText("۳")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "سبد خرید" }));
  expect(m.navigate).toHaveBeenCalledWith("/new-order/cart");
});
it("سایدبار موبایل با تغییر مسیر (تغییر مرحله سفارش) بسته می‌شود", async () => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
  const { rerender } = renderLayout(<button>محتوای صفحه</button>);
  const toggle = screen.getByRole("button", { name: "باز کردن منوی اصلی" });
  fireEvent.click(toggle);
  expect(screen.getByRole("dialog", { name: "منوی اصلی" })).toBeTruthy();
  m.location = "/new-order/cart";
  rerender(<OrderDraftProvider><AppLayout><button>محتوای صفحه</button></AppLayout></OrderDraftProvider>);
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
