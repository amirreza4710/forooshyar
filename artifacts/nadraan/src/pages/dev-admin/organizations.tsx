// سازمان‌ها — جدول سراسری پنل دولوپر (فقط‌خواندنی).
// بک‌اند GMV به‌ازای هر سازمان برنمی‌گرداند — ستون‌ها دقیقاً همان‌هایی‌اند که
// API می‌دهد (کاربران/مشتریان/سفارش‌ها)؛ GMV سراسری امروز در نمای کلی است.
import { useMemo, useState } from "react";
import { useListDevAdminOrganizations } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DevAdminError,
  DevAdminForbidden,
  DevAdminHeader,
  DevAdminSkeleton,
  DevAdminTabs,
  formatDateTime,
  isForbiddenError,
  useDebouncedValue,
} from "./shared";

export default function DevAdminOrganizationsPage() {
  const orgs = useListDevAdminOrganizations();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim());

  const rows = useMemo(() => {
    const list = Array.isArray(orgs.data) ? orgs.data : [];
    if (!debouncedSearch) return list;
    return list.filter((o) => o.name.includes(debouncedSearch));
  }, [orgs.data, debouncedSearch]);

  return (
    <div className="space-y-6">
      <DevAdminHeader
        title="پنل دولوپر — سازمان‌ها"
        subtitle="همه سازمان‌ها با شمارنده‌هایشان؛ فقط‌خواندنی."
      />
      <DevAdminTabs />

      {isForbiddenError(orgs.error) ? (
        <DevAdminForbidden />
      ) : orgs.isError ? (
        <DevAdminError
          text="دریافت سازمان‌ها ناموفق بود."
          retry={() => void orgs.refetch()}
        />
      ) : orgs.isLoading || !orgs.data ? (
        <DevAdminSkeleton className="h-64" />
      ) : (
        <section aria-label="جدول سازمان‌ها" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در نام سازمان…"
              aria-label="جستجو در نام سازمان"
              className="max-w-xs"
            />
            {debouncedSearch && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSearch("")}
              >
                پاک‌کردن فیلتر
              </Button>
            )}
            <p className="text-sm text-muted-foreground me-auto">
              {rows.length.toLocaleString("fa-IR")} سازمان
            </p>
          </div>

          {rows.length === 0 ? (
            <p role="status" className="rounded-xl border bg-card p-6 text-center text-muted-foreground">
              {debouncedSearch
                ? "سازمانی با این جستجو پیدا نشد."
                : "هنوز سازمانی ثبت نشده است."}
            </p>
          ) : (
            <div className="rounded-xl border bg-card overflow-x-auto">
              <table className="w-full text-sm text-right min-w-[640px]">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="p-3 font-medium">نام سازمان</th>
                    <th className="p-3 font-medium">نوع</th>
                    <th className="p-3 font-medium text-end">کاربران</th>
                    <th className="p-3 font-medium text-end">مشتریان</th>
                    <th className="p-3 font-medium text-end">سفارش‌ها</th>
                    <th className="p-3 font-medium">ایجاد</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o.id} className="border-t">
                      <td className="p-3 font-semibold">{o.name}</td>
                      <td className="p-3">
                        {o.isDemo === true ? (
                          <span className="rounded-full bg-amber-500/15 text-amber-600 px-2 py-1 text-xs font-semibold">
                            نمایشی
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-3 text-end tabular-nums">
                        {o.userCount.toLocaleString("fa-IR")}
                      </td>
                      <td className="p-3 text-end tabular-nums">
                        {o.customerCount.toLocaleString("fa-IR")}
                      </td>
                      <td className="p-3 text-end tabular-nums">
                        {o.orderCount.toLocaleString("fa-IR")}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {formatDateTime(o.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
