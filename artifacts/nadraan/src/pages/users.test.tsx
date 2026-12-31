import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import UsersPage from "./users";

vi.stubGlobal("React", React);

const state = vi.hoisted(() => {
  const initialUsers = [
    { id: 1, name: "مدیر ارشد", role: "مدیر عامل", assignedZone: "مرکز" },
    { id: 2, name: "علی رضایی", role: "ویزیتور / نماینده فروش", assignedZone: "شمال" },
    { id: 3, name: "سارا محمدی", role: "ویزیتور / نماینده فروش", assignedZone: "جنوب" },
  ];
  return {
    initialUsers,
    users: [...initialUsers],
    deleteMutate: vi.fn(),
    finishDelete: null as null | ((outcome: "success" | "error") => void),
  };
});

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: 1, name: "مدیر ارشد", role: "مدیر عامل", organization: { id: 10, name: "سازمان نمونه" } },
  }),
}));

vi.mock("@workspace/api-client-react", () => ({
  useListUsers: () => ({ data: state.users, isLoading: false }),
  useCreateUser: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateUser: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteUser: ({ mutation }: { mutation: { onSuccess: () => void; onError: (err: Error) => void } }) => {
    const [isPending, setPending] = React.useState(false);
    state.finishDelete = (outcome) => {
      setPending(false);
      if (outcome === "success") mutation.onSuccess();
      else mutation.onError(new Error("خطای سرور در قطع عضویت"));
    };
    return {
      isPending,
      mutate: (input: { id: number }) => {
        state.deleteMutate(input);
        setPending(true);
      },
    };
  },
  getListUsersQueryKey: () => ["users"],
  useGetSettings: () => ({ data: {}, isLoading: false }),
  useUpdateSettings: () => ({ mutate: vi.fn(), isPending: false }),
  getGetSettingsQueryKey: () => ["settings"],
  useListAuditLogs: () => ({ data: [], isLoading: false }),
  useListMyOrganizations: () => ({
    data: [{ id: 10, role: "manager", isActive: true, isApproved: true }],
    isLoading: false,
    isError: false,
    isFetching: false,
  }),
  getListMyOrganizationsQueryKey: () => ["my-orgs"],
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

beforeEach(() => {
  state.users = [...state.initialUsers];
  state.deleteMutate.mockClear();
  state.finishDelete = null;
});

afterEach(() => cleanup());

function cardAction(name: string, action: "ویرایش" | "قطع عضویت سازمانی") {
  const card = screen.getByText(name).closest("div.bg-card") as HTMLElement;
  return within(card).getByRole("button", { name: action });
}

it("renders Create and Edit user modals with Radix Dialog semantics, password toggle a11y, and Escape dismissal", async () => {
  render(<UsersPage />);

  const createOpener = screen.getByRole("button", { name: /تعریف عضو جدید/ });
  createOpener.focus();
  fireEvent.click(createOpener);

  const createDialog = screen.getByRole("dialog", { name: /تعریف عضو جدید در ساختار سازمانی/ });
  expect(createDialog.getAttribute("aria-labelledby")).toBeTruthy();
  expect(createDialog.getAttribute("dir")).toBe("rtl");
  expect(within(createDialog).getByRole("button", { name: "بستن" })).toBeTruthy();

  const toggleBtn = within(createDialog).getByRole("button", { name: "نمایش رمز عبور" });
  const passwordInput = within(createDialog).getByPlaceholderText(/حداقل ۸ کاراکتر/) as HTMLInputElement;
  expect(toggleBtn.getAttribute("aria-pressed")).toBe("false");
  expect(passwordInput.type).toBe("password");

  fireEvent.click(toggleBtn);
  const hideBtn = within(createDialog).getByRole("button", { name: "مخفی کردن رمز عبور" });
  expect(hideBtn.getAttribute("aria-pressed")).toBe("true");
  expect(passwordInput.type).toBe("text");

  fireEvent.keyDown(createDialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(createOpener));

  const editOpener = cardAction("علی رضایی", "ویرایش");
  editOpener.focus();
  fireEvent.click(editOpener);

  const editDialog = screen.getByRole("dialog", { name: /ویرایش مشخصات: علی رضایی/ });
  expect(editDialog.getAttribute("aria-labelledby")).toBeTruthy();
  expect(editDialog.getAttribute("dir")).toBe("rtl");
  expect(within(editDialog).getByRole("button", { name: "بستن" })).toBeTruthy();

  fireEvent.keyDown(editDialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(editOpener));
});

it("renders Delete Confirm as AlertDialog and restores focus to exact opener on cancel and Escape", async () => {
  render(<UsersPage />);

  const first = cardAction("علی رضایی", "قطع عضویت سازمانی");
  const second = cardAction("سارا محمدی", "قطع عضویت سازمانی");

  first.focus();
  fireEvent.click(first);
  const alertDialog = screen.getByRole("alertdialog", { name: /آیا عضویت این کاربر در سازمان فعال قطع شود؟/ });
  expect(alertDialog.getAttribute("aria-labelledby")).toBeTruthy();
  expect(alertDialog.getAttribute("aria-describedby")).toBeTruthy();
  expect(alertDialog.getAttribute("dir")).toBe("rtl");

  fireEvent.click(within(alertDialog).getByRole("button", { name: "انصراف" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(first));

  second.focus();
  fireEvent.click(second);
  fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(second));
  expect(state.deleteMutate).not.toHaveBeenCalled();
});

it("locks delete dialog while pending, surfaces error, retries same user, and focuses search on success", async () => {
  render(<UsersPage />);

  const opener = cardAction("علی رضایی", "قطع عضویت سازمانی");
  opener.focus();
  fireEvent.click(opener);

  const action = within(screen.getByRole("alertdialog")).getByRole("button", { name: "قطع عضویت" });
  fireEvent.click(action);
  expect(state.deleteMutate).toHaveBeenCalledTimes(1);
  expect(state.deleteMutate).toHaveBeenLastCalledWith({ id: 2 });

  const pending = screen.getByRole("alertdialog");
  const pendingAction = within(pending).getByRole("button", { name: "در حال قطع عضویت..." });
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
  expect(within(failure).getByRole("alert").textContent).toContain("خطای سرور در قطع عضویت");
  const retry = within(failure).getByRole("button", { name: "قطع عضویت" });
  expect(retry).toHaveProperty("disabled", false);
  expect(within(failure).getByRole("button", { name: "انصراف" }).getAttribute("aria-disabled")).toBe("false");

  fireEvent.click(retry);
  expect(state.deleteMutate).toHaveBeenCalledTimes(2);
  expect(state.deleteMutate).toHaveBeenLastCalledWith({ id: 2 });

  act(() => {
    state.users = state.users.filter(u => u.id !== 2);
    state.finishDelete!("success");
  });
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByPlaceholderText("جستجو در نام کاری...")));
});

it("allows cancel after failed delete, restores opener, and clears error for another user", async () => {
  render(<UsersPage />);

  const opener = cardAction("علی رضایی", "قطع عضویت سازمانی");
  opener.focus();
  fireEvent.click(opener);
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "قطع عضویت" }));
  act(() => state.finishDelete!("error"));
  expect(within(screen.getByRole("alertdialog")).getByRole("alert")).toBeTruthy();

  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "انصراف" }));
  await waitFor(() => expect(document.activeElement).toBe(opener));

  fireEvent.click(cardAction("سارا محمدی", "قطع عضویت سازمانی"));
  const fresh = screen.getByRole("alertdialog");
  expect(within(fresh).queryByRole("alert")).toBeNull();
  fireEvent.click(within(fresh).getByRole("button", { name: "قطع عضویت" }));
  expect(state.deleteMutate).toHaveBeenLastCalledWith({ id: 3 });
});
