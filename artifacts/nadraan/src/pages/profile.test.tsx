import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ProfilePage from "./profile";

vi.stubGlobal("React", React);

const mocks = vi.hoisted(() => ({
  changePasswordMutate: vi.fn(),
  navigate: vi.fn(),
  logout: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@workspace/api-client-react", () => ({
  useListOrders: () => ({ data: [], isLoading: false }),
  useChangePassword: (opts: any) => ({
    mutate: (vars: any) => mocks.changePasswordMutate(vars, opts),
    isPending: false,
  }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: 1,
      username: "admin",
      name: "امیررضا",
      role: "مدیر عامل",
      organization: { id: 1, name: "شرکت اول", logoUrl: null },
    },
    logout: mocks.logout,
  }),
}));

vi.mock("@/components/OrgSwitcher", () => ({ default: () => null }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("wouter", () => ({ useLocation: () => ["/profile", mocks.navigate] }));

afterEach(() => cleanup());
beforeEach(() => vi.clearAllMocks());

function openPasswordDialog() {
  render(<ProfilePage />);
  fireEvent.click(screen.getAllByRole("button", { name: "تغییر رمز عبور" })[0]);
}

it("فیلدهای فرم تغییر رمز عبور به برچسب‌های خود متصل‌اند و خطای اعتبارسنجی با role=alert و aria-describedby اعلام می‌شود", () => {
  openPasswordDialog();

  const currentInput = screen.getByLabelText("رمز عبور فعلی") as HTMLInputElement;
  const newInput = screen.getByLabelText("رمز عبور جدید") as HTMLInputElement;
  const confirmInput = screen.getByLabelText("تکرار رمز عبور جدید") as HTMLInputElement;

  expect(currentInput.id).toBeTruthy();
  expect(newInput.id).toBeTruthy();
  expect(confirmInput.id).toBeTruthy();
  expect(new Set([currentInput.id, newInput.id, confirmInput.id]).size).toBe(3);

  fireEvent.change(currentInput, { target: { value: "oldpass" } });
  fireEvent.change(newInput, { target: { value: "123" } });
  fireEvent.change(confirmInput, { target: { value: "123" } });
  fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));

  const shortAlert = screen.getByRole("alert");
  expect(shortAlert.textContent).toBe("رمز عبور جدید باید حداقل ۶ کاراکتر باشد");
  expect(shortAlert.id).toBeTruthy();
  expect(newInput.getAttribute("aria-invalid")).toBe("true");
  expect(newInput.getAttribute("aria-describedby")).toBe(shortAlert.id);
  expect(currentInput.getAttribute("aria-invalid")).toBeNull();

  fireEvent.change(newInput, { target: { value: "newpass123" } });
  fireEvent.change(confirmInput, { target: { value: "different123" } });
  fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));

  const mismatchAlert = screen.getByRole("alert");
  expect(mismatchAlert.textContent).toBe("رمز عبور جدید و تکرار آن یکسان نیستند");
  expect(confirmInput.getAttribute("aria-invalid")).toBe("true");
  expect(confirmInput.getAttribute("aria-describedby")).toBe(mismatchAlert.id);
  expect(mocks.changePasswordMutate).not.toHaveBeenCalled();
});

it("خطای سرور در تغییر رمز عبور درون role=alert نمایش داده و به فیلدها متصل می‌شود", () => {
  mocks.changePasswordMutate.mockImplementation((_vars: any, opts: any) => {
    opts.mutation.onError({ data: { error: "رمز عبور فعلی نادرست است" } });
  });

  openPasswordDialog();

  const currentInput = screen.getByLabelText("رمز عبور فعلی");
  const newInput = screen.getByLabelText("رمز عبور جدید");
  const confirmInput = screen.getByLabelText("تکرار رمز عبور جدید");

  fireEvent.change(currentInput, { target: { value: "wrongpass" } });
  fireEvent.change(newInput, { target: { value: "newpass123" } });
  fireEvent.change(confirmInput, { target: { value: "newpass123" } });
  fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));

  const alert = screen.getByRole("alert");
  expect(alert.textContent).toBe("رمز عبور فعلی نادرست است");
  expect(currentInput.getAttribute("aria-invalid")).toBe("true");
  expect(currentInput.getAttribute("aria-describedby")).toBe(alert.id);
  expect(newInput.getAttribute("aria-invalid")).toBe("true");
  expect(confirmInput.getAttribute("aria-invalid")).toBe("true");
});
