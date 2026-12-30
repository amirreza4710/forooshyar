import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ProductsPage from "./products";
vi.stubGlobal("React", React);
const state = vi.hoisted(() => {
  const initialProducts = [
    { id: 1, name: "بستنی", code: "P-1", category: "لبنیات", pack: "کارتن", price: 500, stock: 10 },
    { id: 2, name: "آبنبات", code: "P-2", category: "تنقلات", pack: "بسته", price: 200, stock: 80 },
  ];
  return { initialProducts, products: [...initialProducts], deleteMutate: vi.fn(),
    finishDelete: null as null | ((outcome: "success" | "error") => void) };
});
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { role: "مدیر فروش" } }) }));
vi.mock("@workspace/api-client-react", () => ({
  useListProducts: () => ({ data: state.products, isLoading: false }),
  useCreateProduct: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateProduct: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteProduct: ({ mutation }: { mutation: { onSuccess: () => void; onError: () => void } }) => {
    const [isPending, setPending] = React.useState(false);
    state.finishDelete = (outcome) => {
      setPending(false);
      if (outcome === "success") mutation.onSuccess();
      else mutation.onError();
    };
    return { isPending, mutate: (input: { id: number }) => {
      state.deleteMutate(input);
      setPending(true);
    } };
  },
  getListProductsQueryKey: () => ["products"],
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
beforeEach(() => {
  state.products = [...state.initialProducts];
  state.deleteMutate.mockClear();
  state.finishDelete = null;
});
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

function rowAction(name: string, action: "ویرایش" | "حذف") {
  return within(screen.getByRole("row", { name: new RegExp(name) })).getByRole("button", { name: action });
}

it("returns focus to the exact header create opener after Escape", async () => {
  render(<ProductsPage />);
  const opener = screen.getByRole("button", { name: /محصول جدید/ });
  opener.focus();
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog");
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it("returns focus to the second product edit opener on cancel", async () => {
  render(<ProductsPage />);
  const opener = rowAction("بستنی", "ویرایش");
  opener.focus();
  fireEvent.click(opener);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "انصراف" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it("returns focus to the distinct empty-catalog create opener on cancel", async () => {
  state.products = [];
  render(<ProductsPage />);
  const opener = screen.getByRole("button", { name: /اولین محصول را اضافه کنید/ });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "انصراف" }));
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it("returns focus to the exact delete opener after cancel and Escape", async () => {
  render(<ProductsPage />);
  const first = rowAction("آبنبات", "حذف");
  const second = rowAction("بستنی", "حذف");
  first.focus();
  fireEvent.click(first);
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "انصراف" }));
  await waitFor(() => expect(document.activeElement).toBe(first));
  second.focus();
  fireEvent.click(second);
  fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(second));
  expect(state.deleteMutate).not.toHaveBeenCalled();
});

it("keeps the delete dialog pending, prevents duplicate/cancel, surfaces error and retries same product", async () => {
  render(<ProductsPage />);
  const opener = rowAction("بستنی", "حذف");
  opener.focus();
  fireEvent.click(opener);
  const firstAction = within(screen.getByRole("alertdialog")).getByRole("button", { name: "حذف محصول" });
  firstAction.focus();
  fireEvent.click(firstAction);
  expect(state.deleteMutate).toHaveBeenCalledTimes(1);
  expect(state.deleteMutate).toHaveBeenLastCalledWith({ id: 1 });
  const pending = screen.getByRole("alertdialog");
  const pendingAction = within(pending).getByRole("button", { name: "در حال حذف..." });
  expect(pendingAction).toHaveProperty("disabled", true);
  expect(within(pending).getByRole("status").textContent).toContain("لطفاً منتظر بمانید");
  const cancel = within(pending).getByRole("button", { name: "انصراف" });
  expect(cancel.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(cancel);
  fireEvent.click(pendingAction);
  fireEvent.click(cancel);
  fireEvent.keyDown(pending, { key: "Escape" });
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  expect(state.deleteMutate).toHaveBeenCalledTimes(1);

  act(() => state.finishDelete!("error"));
  const failure = screen.getByRole("alertdialog");
  expect(within(failure).getByRole("alert").textContent).toContain("خطا در حذف");
  const retry = within(failure).getByRole("button", { name: "حذف محصول" });
  expect(retry).toHaveProperty("disabled", false);
  expect(within(failure).getByRole("button", { name: "انصراف" }).getAttribute("aria-disabled")).toBe("false");
  fireEvent.click(retry);
  expect(state.deleteMutate).toHaveBeenCalledTimes(2);
  expect(state.deleteMutate).toHaveBeenLastCalledWith({ id: 1 });
  act(() => {
    state.products = state.products.filter(p => p.id !== 1);
    state.finishDelete!("success");
  });
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.queryByRole("row", { name: /بستنی/ })).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByPlaceholderText("نام یا کد محصول...")));
});

it("focuses catalogue search on successful delete even before asynchronous list refresh removes the row", async () => {
  const view = render(<ProductsPage />);
  const opener = rowAction("آبنبات", "حذف");
  opener.focus();
  fireEvent.click(opener);
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "حذف محصول" }));
  act(() => state.finishDelete!("success"));
  const search = screen.getByPlaceholderText("نام یا کد محصول...");
  await waitFor(() => expect(document.activeElement).toBe(search));
  expect(opener.isConnected).toBe(true);
  state.products = state.products.filter(p => p.id !== 2);
  view.rerender(<ProductsPage />);
  expect(opener.isConnected).toBe(false);
  expect(document.activeElement).toBe(search);
});

it("allows cancel after a failed delete, restores that opener, and clears failure for a different product", async () => {
  render(<ProductsPage />);
  const opener = rowAction("بستنی", "حذف");
  opener.focus();
  fireEvent.click(opener);
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "حذف محصول" }));
  act(() => state.finishDelete!("error"));
  expect(within(screen.getByRole("alertdialog")).getByRole("alert")).toBeTruthy();
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "انصراف" }));
  await waitFor(() => expect(document.activeElement).toBe(opener));
  fireEvent.click(rowAction("آبنبات", "حذف"));
  const fresh = screen.getByRole("alertdialog");
  expect(within(fresh).queryByRole("alert")).toBeNull();
  fireEvent.click(within(fresh).getByRole("button", { name: "حذف محصول" }));
  expect(state.deleteMutate).toHaveBeenLastCalledWith({ id: 2 });
});
