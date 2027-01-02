import * as React from "react";
import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import Login from "./login";
import ProfilePage from "./profile";
import { clearAuth, getRefreshToken, getToken, getUser } from "@/lib/auth";

vi.stubGlobal("React", React);

const mocks = vi.hoisted(() => ({
  loginMutate: vi.fn(),
  switchMutate: vi.fn(),
  ordersQuery: vi.fn(),
  navigate: vi.fn(),
  setAuth: vi.fn(),
  logout: vi.fn(),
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
  useListOrders: (opts: unknown) => { mocks.ordersQuery(opts); return { data: [], isLoading: false }; },
  useChangePassword: () => ({ mutate: vi.fn(), isPending: false }),
  useSwitchOrganization: (_opts: any) => ({
    mutate: (vars: any) => mocks.switchMutate(vars),
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: getUser(), setAuth: mocks.setAuth, logout: mocks.logout }),
}));

vi.mock("@/components/OrgSwitcher", () => ({ default: () => null }));

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

vi.mock("wouter", () => ({
  useLocation: () => ["/login", mocks.navigate],
}));

afterEach(() => {
  cleanup();
  clearAuth();
  vi.unstubAllEnvs();
});

beforeEach(() => {
  vi.clearAllMocks();
  clearAuth();
  mocks.myOrgsData = undefined;
  mocks.myOrgsError = false;
  // ورود موفق پیش‌فرض: توکن + refreshToken + سازمان فعال.
  mocks.loginMutate.mockImplementation((_vars: any, opts: any) => {
    opts.mutation.onSuccess({
      token: "tok",
      refreshToken: "stored-refresh",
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

it("با هیچ سازمان تاییدشده‌ای، پیام حساب شخصی بدون سازمان فعال و انتخاب پروفایل را نشان می‌دهد", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.myOrgsData = [];
  submitLogin();

  expect(await screen.findByText(/سازمان فعالی ندارید/)).toBeTruthy();
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(screen.queryByText("وارد کدام شرکت می‌شوید؟")).toBeNull();
  expect(getUser()).toMatchObject({ id: 1, organization: null });
  expect(getToken()).toBe("tok");
  expect(getRefreshToken()).toBeNull();
  expect(screen.getByRole("button", { name: "خروج و ورود با کاربر دیگر" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "ورود به حساب شخصی" }));
  expect(mocks.navigate).toHaveBeenCalledWith("/profile");
  expect(mocks.switchMutate).not.toHaveBeenCalled();
});

it("ورود عادی حساب شخصی که از ابتدا سازمان فعال ندارد، نشست شخصی را نگه می‌دارد", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.myOrgsData = [];
  mocks.loginMutate.mockImplementation((_vars: any, opts: any) => {
    opts.mutation.onSuccess({
      token: "personal-fixture", refreshToken: "personal-refresh-fixture",
      user: { id: 1, username: "u", name: "U", role: "نماینده فروش" }, organization: null,
    });
  });
  submitLogin();
  expect(await screen.findByText(/سازمان فعالی ندارید/)).toBeTruthy();
  expect(getUser()).toMatchObject({ id: 1, organization: null });
  expect(getToken()).toBe("personal-fixture");
  expect(getRefreshToken()).toBe("personal-refresh-fixture");
  expect(mocks.navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "ورود به حساب شخصی" }));
  expect(mocks.navigate).toHaveBeenCalledWith("/profile");
});

it("با یک عضویت تاییدشده که در پاسخ ورود فعال نیست، انتخاب خودکار نمی‌کند", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.myOrgsData = [
    { id: 8, name: "شرکت دوم", role: "rep", isActive: false, logoUrl: null, invoicePrefix: "ORD-", isApproved: true },
  ];
  submitLogin();
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/profile"));
  expect(mocks.switchMutate).not.toHaveBeenCalled();
  expect(mocks.navigate).not.toHaveBeenCalledWith("/");
  expect(getUser()).toMatchObject({ id: 1, organization: null });
  expect(getToken()).toBe("tok");
  expect(getRefreshToken()).toBeNull();
  cleanup();
  render(<ProfilePage />);
  expect(mocks.ordersQuery).toHaveBeenCalledWith({ query: { enabled: false } });
  expect(screen.getByText("حساب شخصی، بدون سازمان فعال")).toBeTruthy();
  expect(screen.queryByText("آمار فروش من")).toBeNull();
  expect(mocks.switchMutate).not.toHaveBeenCalled();
});

it("اگر خواندن عضویت‌ها خطا داد، با سازمانِ پاسخ login به داشبورد می‌رود", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.myOrgsError = true;
  submitLogin();

  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/"));
});

it("فیلدهای نام کاربری و رمز عبور از طریق label دسترس‌پذیرند و خطای ورود با role=alert و aria-describedby متصل می‌شود", () => {
  vi.stubEnv("VITE_DEMO_MODE", "false");
  mocks.loginMutate.mockImplementation((_vars: any, opts: any) => {
    opts.mutation.onError(new Error("Unauthorized"));
  });

  render(<Login />);
  const usernameInput = screen.getByLabelText("نام کاربری") as HTMLInputElement;
  const passwordInput = screen.getByLabelText("رمز عبور") as HTMLInputElement;
  expect(usernameInput.id).toBeTruthy();
  expect(passwordInput.id).toBeTruthy();
  expect(usernameInput.id).not.toBe(passwordInput.id);

  // ارسال با فیلدهای خالی باید خطای role=alert نمایش دهد و ارسال نکند
  fireEvent.click(screen.getByRole("button", { name: "ورود" }));
  const emptyAlert = screen.getByRole("alert");
  expect(emptyAlert.textContent).toContain("نام کاربری و رمز عبور");
  expect(emptyAlert.id).toBeTruthy();
  expect(usernameInput.getAttribute("aria-invalid")).toBe("true");
  expect(usernameInput.getAttribute("aria-describedby")).toBe(emptyAlert.id);
  expect(passwordInput.getAttribute("aria-invalid")).toBe("true");
  expect(passwordInput.getAttribute("aria-describedby")).toBe(emptyAlert.id);
  expect(mocks.loginMutate).not.toHaveBeenCalled();

  // خطای احراز هویت از سرور باید role=alert و پیوند aria را روی هر دو فیلد تنظیم کند
  fireEvent.change(usernameInput, { target: { value: "wrong" } });
  fireEvent.change(passwordInput, { target: { value: "badpass" } });
  fireEvent.click(screen.getByRole("button", { name: "ورود" }));

  const authAlert = screen.getByRole("alert");
  expect(authAlert.textContent).toBe("نام کاربری یا رمز عبور اشتباه است.");
  expect(usernameInput.getAttribute("aria-invalid")).toBe("true");
  expect(usernameInput.getAttribute("aria-describedby")).toBe(authAlert.id);
  expect(passwordInput.getAttribute("aria-invalid")).toBe("true");
  expect(passwordInput.getAttribute("aria-describedby")).toBe(authAlert.id);
});

