import * as React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ProductsPage from "./products";
vi.stubGlobal("React", React);
const state = vi.hoisted(() => ({
  products: [
    { id: 1, name: "بستنی", code: "P-1", category: "لبنیات", pack: "کارتن", price: 500, stock: 10 },
    { id: 2, name: "آبنبات", code: "P-2", category: "تنقلات", pack: "بسته", price: 200, stock: 80 },
  ],
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { role: "مدیر فروش" } }) }));
vi.mock("@workspace/api-client-react", () => ({
  useListProducts: () => ({ data: state.products, isLoading: false }),
  useCreateProduct: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateProduct: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteProduct: () => ({ mutate: vi.fn(), isPending: false }),
  getListProductsQueryKey: () => ["products"],
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
afterEach(() => cleanup());

it("سرستون‌های مرتب‌سازی محصولات دکمه کیبورد و aria-sort دارند", () => {
  render(<ProductsPage />);
  for (const label of ["محصول", "قیمت (ریال)", "موجودی"]) {
    const btn = screen.getByRole("button", { name: label });
    expect(btn.getAttribute("type")).toBe("button");
    expect(btn.className).toContain("focus-visible:ring-2");
    expect(btn.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  }
  const nameTh = screen.getByRole("button", { name: "محصول" }).closest("th");
  const priceBtn = screen.getByRole("button", { name: "قیمت (ریال)" });
  const priceTh = priceBtn.closest("th");
  expect(nameTh?.getAttribute("aria-sort")).toBe("ascending");
  expect(priceTh?.getAttribute("aria-sort")).toBe("none");
  fireEvent.click(priceBtn);
  expect(priceTh?.getAttribute("aria-sort")).toBe("ascending");
  expect(nameTh?.getAttribute("aria-sort")).toBe("none");
  fireEvent.click(priceBtn);
  expect(priceTh?.getAttribute("aria-sort")).toBe("descending");
});

it("مودال ایجاد و ویرایش محصول با Radix Dialog، عنوان دسترس‌پذیر و بستن با Escape کار می‌کند", () => {
  render(<ProductsPage />);
  fireEvent.click(screen.getByRole("button", { name: /محصول جدید/ }));
  const createDialog = screen.getByRole("dialog", { name: "محصول جدید" });
  expect(createDialog.getAttribute("aria-labelledby")).toBeTruthy();
  fireEvent.keyDown(createDialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();

  const editButtons = screen.getAllByRole("button", { name: "ویرایش" });
  fireEvent.click(editButtons[0]);
  const editDialog = screen.getByRole("dialog", { name: "ویرایش محصول" });
  expect(editDialog.getAttribute("aria-labelledby")).toBeTruthy();
  fireEvent.keyDown(editDialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("مودال حذف محصول با Radix AlertDialog، عنوان و توضیح دسترس‌پذیر باز می‌شود", () => {
  render(<ProductsPage />);
  const deleteButtons = screen.getAllByRole("button", { name: "حذف" });
  fireEvent.click(deleteButtons[0]);
  const alertDialog = screen.getByRole("alertdialog", { name: "حذف محصول" });
  expect(alertDialog.getAttribute("aria-labelledby")).toBeTruthy();
  expect(alertDialog.getAttribute("aria-describedby")).toBeTruthy();
  expect(screen.getByText("این محصول از کاتالوگ حذف می‌شود. این عمل غیرقابل بازگشت است.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "انصراف" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
});
