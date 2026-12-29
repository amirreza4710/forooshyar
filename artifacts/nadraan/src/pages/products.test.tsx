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
