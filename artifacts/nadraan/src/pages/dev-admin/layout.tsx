// لی‌اوت مینیمال پنل دولوپر — جدا از شل اپ.
// دستور مهندس جان (۲۰۲۶-۱۲-۱۰): «پنل از شل جدا بشه» — بدون سایدبار و ناوبری
// مشتری؛ فقط آمار و وضعیت سرور. لاگین اپ فعلی کافی است (صفحه لاگین جدا ندارد).
// گیت واقعی دسترسی سمت سرور است (requireDevAdmin)؛ این لی‌اوت فقط UX است:
// بخش‌های غیرمجاز از ناوبری حذف شده‌اند، نه اینکه فقط پنهان شده باشند.
import type { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";

export default function DevAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { logout } = useAuth();

  return (
    <div dir="rtl" className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 px-4">
          <span className="text-base font-bold">پنل دولوپر</span>
          <span className="flex-1" aria-hidden />
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
          >
            {/* در RTL جهت «بازگشت» به راست است. */}
            <ArrowRight size={16} aria-hidden />
            بازگشت به اپ
          </Link>
          <Button type="button" variant="outline" size="sm" onClick={logout}>
            <LogOut size={16} aria-hidden />
            خروج
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
