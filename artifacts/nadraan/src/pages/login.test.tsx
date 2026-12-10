import * as React from "react";
import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import Login from "./login";

vi.stubGlobal("React", React);

const mocks = vi.hoisted(() => ({
  loginMutate: vi.fn(),
  switchMutate: vi.fn(),
  navigate: vi.fn(),
  setAuth: vi.fn(),
  logout: vi.fn(),
  saveAuth: vi.fn(),
  myOrgsData: undefined as
    | Array<{
        id: number;
        name: string;
        role: "manager" | "rep";
        isActive: boolean;
        logoUrl: string | null;
        invoicePrefix: string | null;
        isApproved: boolean;
      }>
    | undefined,
  myOrgsError: false,
}));

vi.mock("@workspace/api-client-react", () => ({
  useLogin: (opts: any) => ({
    mutate: (vars: any) => mocks.loginMutate(vars, opts),
    isPending: false,
  }),
  useListMyOrganizations: () => ({
    data: mocks.myOrgsData,
    isLoading: false,
    isError: mocks.myOrgsError,
  }),
  useSwitchOrganization: (_opts: any) => ({
    mutate: (vars: any) => mocks.switchMutate(vars),
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ setAuth: mocks.setAuth, logout: mocks.logout }),
}));

vi.mock("@/lib/auth", () => ({
  saveAuth: mocks.saveAuth,
  getRefreshToken: () => "stored-refresh",
}));

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

vi.mock("wouter", () => ({
  useLocation: () => ["/login", mocks.navigate],
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.myOrgsData = undefined;
  mocks.myOrgsError = false;
  // ورود موفق پیش‌فرض: توکن + refreshToken + سازمان فعال.
  mocks.loginMutate.mockImplementation((_vars: any, opts: any) => {
    opts.mutation.onSuccess({
      token: "tok",
      refreshToken: "ref",
      user: { id: 1, username: "u", name: "U", role: "نماینده فروش" },
      organization: { id: 7, name: "شرکت اول", logoUrl: null },
    });
  });
});

function submitLogin() {
  render(<Login />);
  fireEvent.change(screen.getByPlaceholderText("نام کاربری را وارد کنید"), {
    target: { value: "u" },
  });
  fireEvent.change(screen.getByPlaceholderText("رمز عبور را وارد کنید"), {
    target: { value: "p" },
  });
  fireEvent.click(screen.getByRole("button", { name: "ورود" }));
}

it("ورود واقعی راهنمای رمز نمایشی ندارد", () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  render(<Login />);
  expect(screen.queryByText("کاربران نمایشی:")).toBeNull();
  expect(screen.queryByRole("button", { name: "ورود نمایشی" })).toBeNull();
  expect(screen.queryByText("نسخه نمایشی")).toBeNull();
});

it("ورود نمایشی: دکمه «ورود نمایشی» و راهنمای حساب‌ها نشان داده می‌شود", () => {
  vi.stubEnv("VITE_DEMO_MODE", "true");
  render(<Login />);
  expect(screen.getByText("نسخه نمایشی")).toBeTruthy();
  expect(screen.getByRole("button", { name: "ورود نمایشی" })).toBeTruthy();
  expect(screen.getByText("کاربران نمایشی:")).toBeTruthy();
  expect(screen.getByText("امیررضا")).toBeTruthy();
  expect(screen.getByText("امیرمحمد")).toBeTruthy();
  expect(screen.getByText("حسام")).toBeTruthy();
  expect(screen.getByText("رضا")).toBeTruthy();
  // نام‌کاربری admin و رمزش admin — دو المان با همین متن.
  expect(screen.getAllByText("admin")).toHaveLength(2);
});

it("کلیک «ورود نمایشی» فیلدها را پر می‌کند و با امیررضا / 1234 سابمیت می‌کند", () => {
  vi.stubEnv("VITE_DEMO_MODE", "true");
  render(<Login />);
  fireEvent.click(screen.getByRole("button", { name: "ورود نمایشی" }));

  expect(
    (screen.getByPlaceholderText("نام کاربری را وارد کنید") as HTMLInputElement)
      .value,
  ).toBe("امیررضا");
  expect(
    (screen.getByPlaceholderText("رمز عبور را وارد کنید") as HTMLInputElement)
      .value,
  ).toBe("1234");
  expect(mocks.loginMutate).toHaveBeenCalledWith(
    { data: { username: "امیررضا", password: "1234" } },
    expect.anything(),
  );
});

it("در حالت غیرنمایشی دکمه و راهنمای ورود نمایشی نیستند", () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  render(<Login />);
  expect(screen.queryByRole("button", { name: "ورود نمایشی" })).toBeNull();
  expect(screen.queryByText("کاربران نمایشی:")).toBeNull();
  expect(screen.queryByText("امیررضا")).toBeNull();
  expect(screen.queryByText("admin")).toBeNull();
});

it("با بیش از یک سازمان، پاپ‌آپ انتخاب سازمان باز می‌شود و عضویت در انتظار خاکستری و غیرقابل‌کلیک است", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.myOrgsData = [
    { id: 7, name: "شرکت اول", role: "manager", isActive: true, logoUrl: null, invoicePrefix: "ORD-", isApproved: true },
    { id: 8, name: "شرکت دوم", role: "rep", isActive: false, logoUrl: "https://cdn.example.com/b.png", invoicePrefix: "ORD2-", isApproved: true },
    { id: 9, name: "شرکت سوم", role: "rep", isActive: false, logoUrl: null, invoicePrefix: null, isApproved: false },
  ];
  submitLogin();

  expect(await screen.findByText("وارد کدام شرکت می‌شوید؟")).toBeTruthy();
  expect(screen.getByText("شرکت اول")).toBeTruthy();
  expect(screen.getByText("شرکت دوم")).toBeTruthy();
  expect(screen.getByText("شرکت سوم")).toBeTruthy();
  expect(screen.getByText("در انتظار تایید مدیرعامل")).toBeTruthy();

  const pendingCard = screen.getByRole("option", { name: /شرکت سوم/ });
  expect((pendingCard as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(pendingCard);
  expect(mocks.switchMutate).not.toHaveBeenCalled();

  const secondCard = screen.getByRole("option", { name: /شرکت دوم/ });
  fireEvent.click(secondCard);
  expect(mocks.switchMutate).toHaveBeenCalledWith({
    data: { organizationId: 8, refreshToken: "stored-refresh" },
  });
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it("با دقیقاً یک سازمان، مستقیم به داشبورد می‌رود و پاپ‌آپ باز نمی‌شود", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.myOrgsData = [
    { id: 7, name: "شرکت اول", role: "manager", isActive: true, logoUrl: null, invoicePrefix: "ORD-", isApproved: true },
  ];
  submitLogin();

  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/"));
  expect(screen.queryByText("وارد کدام شرکت می‌شوید؟")).toBeNull();
});

it("با هیچ سازمان تاییدشده‌ای، پیام صریح «هنوز عضو هیچ سازمانی نیستید» نشان می‌دهد", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.myOrgsData = [];
  submitLogin();

  expect(await screen.findByText(/هنوز عضو هیچ سازمانی نیستید/)).toBeTruthy();
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it("اگر خواندن عضویت‌ها خطا داد، با سازمانِ پاسخ login به داشبورد می‌رود", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.myOrgsError = true;
  submitLogin();

  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/"));
});
