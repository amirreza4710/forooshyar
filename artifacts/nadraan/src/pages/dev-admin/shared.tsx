// اجزای مشترک صفحات پنل دولوپر (/dev-admin) — فاز ۱، فقط‌خواندنی.
// گیت واقعی دسترسی سمت سرور است (requireDevAdmin)؛ این فایل فقط UX است:
// خطای 403 سرور به‌صورت کارت «دسترسی غیرمجاز» نشان داده می‌شود، نه داشبورد خالی.
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatJalaliDate } from "@/lib/jalali";

/** خطای 403 سرور (ApiError با status) را تشخیص می‌دهد. */
export function isForbiddenError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === 403
  );
}

export function DevAdminForbidden() {
  return (
    <div
      role="alert"
      className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-center space-y-2"
    >
      <ShieldAlert className="mx-auto h-8 w-8 text-destructive" aria-hidden />
      <p className="font-bold">دسترسی غیرمجاز — این بخش فقط برای دولوپر است</p>
      <p className="text-sm text-muted-foreground">
        اگر دولوپر هستی، با حساب administrator وارد شو؛ دسترسی از allowlist سمت
        سرور کنترل می‌شود.
      </p>
    </div>
  );
}

export function DevAdminError({
  text,
  retry,
}: {
  text: string;
  retry: () => unknown;
}) {
  return (
    <p role="alert" className="text-destructive">
      {text}{" "}
      <Button variant="link" type="button" onClick={() => retry()}>
        تلاش مجدد
      </Button>
    </p>
  );
}

export function DevAdminSkeleton({ className }: { className: string }) {
  return (
    <div
      role="status"
      aria-label="در حال بارگذاری"
      className={`animate-pulse bg-muted/50 rounded-xl ${className}`}
    />
  );
}

const TABS = [
  { href: "/dev-admin", label: "نمای کلی" },
  { href: "/dev-admin/organizations", label: "سازمان‌ها" },
  { href: "/dev-admin/users", label: "کاربران" },
  { href: "/dev-admin/errors", label: "خطاها و ممیزی" },
] as const;

export function DevAdminTabs() {
  const [location] = useLocation();
  return (
    <nav aria-label="بخش‌های پنل دولوپر" className="flex flex-wrap gap-2">
      {TABS.map((tab) => {
        const active =
          tab.href === "/dev-admin"
            ? location === "/dev-admin" || location === "/dev-admin/"
            : location.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-4 py-2 text-sm font-semibold border transition min-h-[40px] inline-flex items-center ${
              active
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card border-border hover:border-primary hover:text-primary"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function DevAdminHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <header className="space-y-1">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="text-sm text-muted-foreground">{subtitle}</p>
    </header>
  );
}

/** «۱۲۳۴۵ ثانیه» → «۳ ساعت و ۲۵ دقیقه»؛ زیر یک دقیقه «کمتر از یک دقیقه». */
export function formatUptime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "—";
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const fa = (n: number) => n.toLocaleString("fa-IR");
  if (days > 0) return `${fa(days)} روز و ${fa(hours)} ساعت`;
  if (hours > 0) return `${fa(hours)} ساعت و ${fa(minutes)} دقیقه`;
  if (minutes > 0) return `${fa(minutes)} دقیقه`;
  return "کمتر از یک دقیقه";
}

/** تاریخ جلالی + ساعت: «۱۸ آذر ۱۴۰۵ — ۱۴:۳۰». */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${formatJalaliDate(date)} — ${date.toLocaleTimeString("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

/** جستجوی زنده با debounce (۱۵۰–۲۵۰ms) تا هر کلید یک رندر تازه نسازد. */
export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** صفحه‌بندی offset/limit سرور: «نمایش ۱ تا ۵۰» + قبلی/بعدی. */
export function DevAdminPager({
  offset,
  limit,
  loaded,
  onPrev,
  onNext,
}: {
  offset: number;
  limit: number;
  /** تعداد ردیف‌های همین صفحه؛ اگر برابر limit باشد شاید صفحه بعد هم هست. */
  loaded: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const from = loaded === 0 ? 0 : offset + 1;
  const to = offset + loaded;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
      <p className="text-sm text-muted-foreground">
        {loaded === 0
          ? "ردیفی نیست."
          : `نمایش ${from.toLocaleString("fa-IR")} تا ${to.toLocaleString("fa-IR")}`}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={offset === 0}
          onClick={onPrev}
        >
          قبلی
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loaded < limit}
          onClick={onNext}
        >
          بعدی
        </Button>
      </div>
    </div>
  );
}
