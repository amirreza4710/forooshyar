// نمای کلی پنل دولوپر — وضعیت سامانه + شاخص‌های امروز و سیستم.
// الگوی داشبورد نمایشی (presentation): وضعیت اول، بعد شاخص‌ها به ترتیب اهمیت؛
// هر کارت = برچسب + عدد بزرگ + خط زمینه. نرخ خطا نداریم (بک‌اند مخرج ندارد) —
// فقط تعداد رویدادهای خطا نشان داده می‌شود.
// نسخه/SHA از روت جداگانه GET /api/dev-admin/version می‌آید.
import {
  useGetDevAdminOverview,
  useGetDevAdminVersion,
} from "@workspace/api-client-react";
import { Money } from "@/components/Money";
import {
  DevAdminError,
  DevAdminForbidden,
  DevAdminHeader,
  DevAdminSkeleton,
  DevAdminTabs,
  formatUptime,
  isForbiddenError,
} from "./shared";

function Kpi({
  label,
  children,
  context,
}: {
  label: string;
  children: React.ReactNode;
  context: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4 space-y-1">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-3xl font-bold leading-tight">{children}</p>
      <p className="text-xs text-muted-foreground">{context}</p>
    </div>
  );
}

function fa(n: number): string {
  return n.toLocaleString("fa-IR");
}

export default function DevAdminOverviewPage() {
  const overview = useGetDevAdminOverview();
  const version = useGetDevAdminVersion();

  const forbidden =
    isForbiddenError(overview.error) || isForbiddenError(version.error);
  const failed = overview.isError || version.isError;

  return (
    <div className="space-y-6">
      <DevAdminHeader
        title="پنل دولوپر — نمای کلی"
        subtitle="وضعیت سامانه و شاخص‌های امروز؛ فقط‌خواندنی. گیت دسترسی سمت سرور است."
      />
      <DevAdminTabs />

      {forbidden ? (
        <DevAdminForbidden />
      ) : failed ? (
        <DevAdminError
          text="دریافت نمای کلی ناموفق بود."
          retry={() => {
            void overview.refetch();
            void version.refetch();
          }}
        />
      ) : overview.isLoading || version.isLoading || !overview.data ? (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          aria-label="در حال بارگذاری"
        >
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <DevAdminSkeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <>
          {/* وضعیت سامانه — اول، چون اولین سوالی است که این صفحه جواب می‌دهد. */}
          <section
            aria-label="وضعیت سامانه"
            className="rounded-xl border bg-card p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${
                  overview.data.dbOk
                    ? "bg-emerald-500/15 text-emerald-600"
                    : "bg-destructive/15 text-destructive"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    overview.data.dbOk ? "bg-emerald-500" : "bg-destructive"
                  }`}
                  aria-hidden
                />
                {overview.data.dbOk ? "API و دیتابیس سالم" : "دیتابیس قطع است"}
              </span>
              <span className="text-sm text-muted-foreground">
                آپتایم پردازش: {formatUptime(overview.data.uptimeSeconds)}
              </span>
            </div>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div className="flex justify-between gap-2 border-t pt-2">
                <dt className="text-muted-foreground">نسخه (GIT_SHA)</dt>
                <dd dir="ltr" className="font-mono truncate max-w-[60%]">
                  {version.data?.gitSha ?? "نامشخص"}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-t pt-2">
                <dt className="text-muted-foreground">زمان بیلد</dt>
                <dd dir="ltr" className="font-mono truncate max-w-[60%]">
                  {version.data?.buildTime ?? "نامشخص"}
                </dd>
              </div>
            </dl>
            {version.data?.gitSha === "نامشخص" && (
              <p className="text-xs text-muted-foreground">
                نسخه و زمان بیلد «نامشخص» است چون GIT_SHA/BUILD_TIME در محیط
                اجرا ست نشده‌اند — برای نمایش واقعی، آن‌ها را در پنل Gerdoo ست
                کنید.
              </p>
            )}
          </section>

          {/* امروز — مرز «امروز» ساعت سرور (DB) است، نه Asia/Tehran. */}
          <section aria-label="شاخص‌های امروز">
            <h2 className="text-sm font-semibold text-muted-foreground mb-2">
              امروز (ساعت سرور)
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Kpi label="سفارش‌های امروز" context="بدون سفارش‌های لغوشده">
                {fa(overview.data.counts.ordersToday)}
              </Kpi>
              <Kpi label="فروش امروز (GMV)" context="جمع سفارش‌های امروز">
                <Money value={overview.data.counts.gmvToday} />
              </Kpi>
              <Kpi
                label="وصولی امروز"
                context={`${fa(overview.data.counts.collectionsToday)} وصولی`}
              >
                <Money value={overview.data.counts.collectionsAmountToday} />
              </Kpi>
            </div>
          </section>

          <section aria-label="شاخص‌های سیستم">
            <h2 className="text-sm font-semibold text-muted-foreground mb-2">
              سیستم
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Kpi label="سازمان‌ها" context="همه سازمان‌های ثبت‌شده">
                {fa(overview.data.counts.organizations)}
              </Kpi>
              <Kpi label="کاربران" context="بدون کاربران حذف‌شده">
                {fa(overview.data.counts.users)}
              </Kpi>
              <Kpi label="نشست فعال ۲۴ ساعت" context="توکن‌های تازه و لغونشده">
                {fa(overview.data.counts.activeSessions24h)}
              </Kpi>
              <Kpi
                label="ورود ناموفق ۲۴ ساعت"
                context="رکورد LOGIN_FAILURE در ممیزی"
              >
                {fa(overview.data.counts.failedLogins24h)}
              </Kpi>
              <Kpi
                label="رویداد خطا ۲۴ ساعت"
                context="تعداد رویدادها — نرخ خطا نداریم (مخرج ذخیره نمی‌شود)"
              >
                {fa(overview.data.counts.errorEvents24h)}
              </Kpi>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
