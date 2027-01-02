import { useEffect, useId, useState } from "react";
import { useLocation } from "wouter";
import {
  useListMyOrganizations,
  useLogin,
  useSwitchOrganization,
} from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth-context";
import { clearActiveOrganization, getRefreshToken, getUser, saveAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import OrgPickerDialog from "@/components/OrgPickerDialog";

/**
 * صفحه ورود + پاپ‌آپ انتخاب سازمان.
 *
 * جریان: نام کاربری و رمز عبور ← ورود موفق ← خواندن عضویت‌ها
 * (GET /auth/my-orgs) ← اگر بیش از یک سازمان تاییدشده: پاپ‌آپ انتخاب
 * سازمان؛ اگر دقیقاً یکی: مستقیم به داشبورد؛ اگر هیچ‌کدام: پیام صریح
 * «هنوز عضو هیچ سازمانی نیستید» به‌جای داشبوردی پر از 403.
 * بستن پاپ‌آپ (X / پس‌زمینه / Escape) یعنی ورود به سازمان پیش‌فرض
 * (قدیمی‌ترین عضویت تاییدشده — همان سازمانِ پاسخ login).
 * فقط در حالت نمایشی (VITE_DEMO_MODE=true) یک دکمه «ورود نمایشی»
 * (یک‌کلیک با کاربر امیررضا / رمز 1234 — همان‌هایی که موک نمایشی قبول
 * می‌کند) + راهنمای حساب‌های نمایشی زیر فرم نشان داده می‌شود؛ در حالت
 * واقعی هیچ‌کدام رندر نمی‌شوند.
 */
const DEMO_ACCOUNTS = [
  { username: "امیررضا", role: "مدیر عامل", password: "1234" },
  { username: "امیرمحمد", role: "ویزیتور", password: "1234" },
  { username: "حسام", role: "مدیر فروش", password: "1234" },
  { username: "رضا", role: "موزع / راننده", password: "1234" },
  { username: "admin", role: "مدیر عامل", password: "admin" },
];

export default function LoginPage() {
  const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true";
  const usernameId = useId();
  const passwordId = useId();
  const errorId = useId();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<
    "username" | "password" | "all" | null
  >(null);
  const { setAuth, logout } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  // بعد از ورود موفق، عضویت‌ها برای پاپ‌آپ خوانده می‌شوند.
  const [awaitingOrgChoice, setAwaitingOrgChoice] = useState(false);
  const [noOrg, setNoOrg] = useState(false);

  // retry: false — این یک گیت یک‌باره است؛ اگر my-orgs خطا داد (مثلاً حالت
  // نمایشی بدون بک‌اند) بلافاصله با سازمانِ پاسخ login به داشبورد می‌رویم.
  const orgsQuery = useListMyOrganizations({
    query: { enabled: awaitingOrgChoice, retry: false },
  });

  const switchMut = useSwitchOrganization({
    mutation: {
      onSuccess(res) {
        const updatedUser = { ...res.user, organization: res.organization ?? null };
        saveAuth(res.token, updatedUser, res.refreshToken ?? null);
        setAuth(updatedUser, res.token);
        navigate("/");
      },
      onError() {
        toast({
          title: "خطای ورود به سازمان",
          description: "ورود به سازمان انتخاب‌شده ناموفق بود — دوباره تلاش کنید.",
          variant: "destructive",
        });
      },
    },
  });

  const loginMut = useLogin({
    mutation: {
      onSuccess(data) {
        setFormError(null);
        setInvalidField(null);
        const userWithOrg = { ...data.user, organization: data.organization ?? null };
        // refresh token را ذخیره کن تا نشست بعد از ۱۵ دقیقه با /auth/refresh
        // زنده بماند و سازمانِ انتخاب‌شده حفظ شود.
        saveAuth(data.token, userWithOrg, data.refreshToken ?? null);
        setAuth(userWithOrg, data.token);
        setAwaitingOrgChoice(true);
      },
      onError() {
        setFormError("نام کاربری یا رمز عبور اشتباه است.");
        setInvalidField("all");
        toast({
          title: "خطای ورود",
          description: "نام کاربری یا رمز عبور اشتباه است.",
          variant: "destructive",
        });
      },
    },
  });

  useEffect(() => {
    if (!awaitingOrgChoice) return;
    // خطا در خواندن عضویت‌ها → با سازمانِ پاسخ login به داشبورد برو.
    if (orgsQuery.isError) {
      navigate("/");
      return;
    }
    const orgs = orgsQuery.data;
    if (!orgs) return;
    const approved = orgs.filter((o) => o.isApproved);
    if (approved.length === 0) {
      clearActiveOrganization();
      setNoOrg(true);
      return;
    }
    if (approved.length === 1) {
      // حالت عادی: همان سازمان تاییدشده در پاسخ ورود فعال است.
      if (getUser()?.organization?.id === approved[0]?.id) {
        navigate("/");
      } else {
        clearActiveOrganization();
        navigate("/profile");
      }
    }
    // بیش از یکی → پاپ‌آپ باز می‌شود (showPicker در رندر محاسبه می‌شود).
  }, [awaitingOrgChoice, orgsQuery.data, orgsQuery.isError, navigate]);

  const approvedOrgs = (orgsQuery.data ?? []).filter((o) => o.isApproved);
  const showPicker =
    awaitingOrgChoice && !noOrg && approvedOrgs.length > 1 && !orgsQuery.isError;
  const defaultOrgId = approvedOrgs[0]?.id ?? null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username || !password) {
      setFormError("لطفاً نام کاربری و رمز عبور را وارد کنید.");
      setInvalidField(!username && !password ? "all" : !username ? "username" : "password");
      return;
    }
    setFormError(null);
    setInvalidField(null);
    loginMut.mutate({ data: { username, password } });
  }

  // ورود نمایشی (فقط حالت نمایشی): فیلدها را پر می‌کند و با همان
  // loginMut سابمیت می‌کند — setState ناهمگام است، پس مقادیر را مستقیم
  // به mutate می‌دهیم تا به وضعیت فیلد وابسته نباشیم.
  function handleDemoLogin() {
    if (loginMut.isPending || awaitingOrgChoice) return;
    setFormError(null);
    setInvalidField(null);
    setUsername("امیررضا");
    setPassword("1234");
    loginMut.mutate({ data: { username: "امیررضا", password: "1234" } });
  }

  function handleLogout() {
    logout();
    setAwaitingOrgChoice(false);
    setNoOrg(false);
    setFormError(null);
    setInvalidField(null);
  }

  const usernameInvalid = invalidField === "username" || invalidField === "all";
  const passwordInvalid = invalidField === "password" || invalidField === "all";

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary mb-4">
            <span className="text-white text-2xl font-bold">ف+</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground">فروشیار پلاس</h1>
          <p className="text-sm text-muted-foreground mt-1">
            پلتفرم مدیریت پخش
          </p>
        </div>

        <div className="bg-card border border-card-border rounded-xl p-6 shadow-lg relative">
          {import.meta.env.VITE_DEMO_MODE === "true" && (
            <div className="absolute top-4 right-4 bg-primary text-primary-foreground text-xs font-bold px-2 py-1 rounded-md shadow">
              نسخه نمایشی
            </div>
          )}
          <h2 className="text-base font-semibold mb-5 text-center">
            ورود به سیستم
          </h2>

          {noOrg ? (
            <div className="space-y-4 text-center">
              <p className="text-sm leading-6 text-foreground">
                سازمان فعالی ندارید. حساب شخصی شما همچنان قابل استفاده است.
              </p>
              <button type="button" onClick={() => navigate("/profile")} className="w-full py-3 rounded-lg bg-primary text-primary-foreground font-semibold text-sm min-h-[48px]">ورود به حساب شخصی</button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-3 rounded-lg border border-border font-semibold text-sm hover:border-primary hover:text-primary transition min-h-[48px]"
              >
                خروج و ورود با کاربر دیگر
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {formError && (
                <div
                  id={errorId}
                  role="alert"
                  className="p-3 text-xs rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-right"
                >
                  {formError}
                </div>
              )}
              <div>
                <label htmlFor={usernameId} className="block text-sm font-medium mb-1.5">
                  نام کاربری
                </label>
                <input
                  id={usernameId}
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="نام کاربری را وارد کنید"
                  aria-invalid={usernameInvalid || undefined}
                  aria-describedby={formError && usernameInvalid ? errorId : undefined}
                  className="w-full px-3 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
                  dir="ltr"
                  autoComplete="username"
                />
              </div>
              <div>
                <label htmlFor={passwordId} className="block text-sm font-medium mb-1.5">
                  رمز عبور
                </label>
                <input
                  id={passwordId}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="رمز عبور را وارد کنید"
                  aria-invalid={passwordInvalid || undefined}
                  aria-describedby={formError && passwordInvalid ? errorId : undefined}
                  className="w-full px-3 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
                  dir="ltr"
                  autoComplete="current-password"
                />
              </div>
              <button
                type="submit"
                disabled={loginMut.isPending || awaitingOrgChoice}
                className="w-full py-3 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition disabled:opacity-60 shadow-sm min-h-[48px]"
              >
                {loginMut.isPending
                  ? "در حال ورود..."
                  : awaitingOrgChoice
                    ? "در حال بررسی سازمان‌ها..."
                    : "ورود"}
              </button>
            </form>
          )}

          {/* ورود نمایشی: فقط در حالت نمایشی؛ در حالت واقعی رندر نمی‌شود. */}
          {isDemoMode && !noOrg && (
            <div className="mt-5 border-t border-border pt-4">
              <button
                type="button"
                onClick={handleDemoLogin}
                disabled={loginMut.isPending || awaitingOrgChoice}
                className="w-full py-3 rounded-lg border border-primary/40 bg-primary/5 font-semibold text-sm text-primary hover:bg-primary/10 transition disabled:opacity-60 min-h-[48px]"
              >
                ورود نمایشی
              </button>
              <p className="mt-3 text-xs font-semibold text-muted-foreground text-center">
                کاربران نمایشی:
              </p>
              <ul className="mt-1 space-y-1">
                {DEMO_ACCOUNTS.map((account) => (
                  <li
                    key={account.username}
                    className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
                  >
                    <span>
                      <span className="text-foreground">{account.username}</span>
                      {" — "}
                      {account.role}
                    </span>
                    <span dir="ltr" className="font-mono">
                      {account.password}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <OrgPickerDialog
        open={showPicker}
        orgs={orgsQuery.data ?? []}
        defaultOrgId={defaultOrgId}
        isPending={switchMut.isPending}
        onSelect={(org) => {
          // refresh token را بفرست تا رکورد refresh سازمان جدید را دنبال کند.
          switchMut.mutate({
            data: { organizationId: org.id, refreshToken: getRefreshToken() ?? undefined },
          });
        }}
        onDismiss={() => navigate("/")}
      />
    </div>
  );
}
