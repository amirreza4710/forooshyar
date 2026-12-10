// کاربران — جدول سراسری پنل دولوپر (فقط‌خواندنی).
// API فقط کاربران حذف‌نشده را برمی‌گرداند، پس همه ردیف‌ها «فعال»‌اند؛
// ستون آخرین ورود در API فاز ۱ نیست (فاز ۲: از LOGIN_SUCCESS ساخته می‌شود) —
// به‌جای عدد ساختگی، زیر جدول صریح گفته شده است.
import { useMemo, useState } from "react";
import { useListDevAdminUsers } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { getRoleBadgeClass } from "@/lib/permissions";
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

export default function DevAdminUsersPage() {
  const users = useListDevAdminUsers();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const debouncedSearch = useDebouncedValue(search.trim());

  const roles = useMemo(() => {
    const list = Array.isArray(users.data) ? users.data : [];
    return [...new Set(list.map((u) => u.role))];
  }, [users.data]);

  const rows = useMemo(() => {
    const list = Array.isArray(users.data) ? users.data : [];
    return list.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!debouncedSearch) return true;
      return (
        u.username.includes(debouncedSearch) ||
        u.name.includes(debouncedSearch)
      );
    });
  }, [users.data, debouncedSearch, roleFilter]);

  return (
    <div className="space-y-6">
      <DevAdminHeader
        title="پنل دولوپر — کاربران"
        subtitle="همه کاربران همه سازمان‌ها؛ فقط‌خواندنی. رمز عبور هرگز برگردانده نمی‌شود."
      />
      <DevAdminTabs />

      {isForbiddenError(users.error) ? (
        <DevAdminForbidden />
      ) : users.isError ? (
        <DevAdminError
          text="دریافت کاربران ناموفق بود."
          retry={() => void users.refetch()}
        />
      ) : users.isLoading || !users.data ? (
        <DevAdminSkeleton className="h-64" />
      ) : (
        <section aria-label="جدول کاربران" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در نام کاربری یا نام…"
              aria-label="جستجو در نام کاربری یا نام"
              className="max-w-xs"
            />
            <div
              className="flex flex-wrap gap-1"
              role="group"
              aria-label="فیلتر بر اساس نقش"
            >
              <Button
                type="button"
                size="sm"
                variant={roleFilter === "all" ? "default" : "outline"}
                onClick={() => setRoleFilter("all")}
              >
                همه نقش‌ها
              </Button>
              {roles.map((role) => (
                <Button
                  key={role}
                  type="button"
                  size="sm"
                  variant={roleFilter === role ? "default" : "outline"}
                  onClick={() => setRoleFilter(role)}
                >
                  {role}
                </Button>
              ))}
            </div>
            {(debouncedSearch || roleFilter !== "all") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setRoleFilter("all");
                }}
              >
                پاک‌کردن فیلترها
              </Button>
            )}
            <p className="text-sm text-muted-foreground me-auto">
              {rows.length.toLocaleString("fa-IR")} کاربر
            </p>
          </div>

          {rows.length === 0 ? (
            <p role="status" className="rounded-xl border bg-card p-6 text-center text-muted-foreground">
              کاربری با این فیلترها پیدا نشد.
            </p>
          ) : (
            <div className="rounded-xl border bg-card overflow-x-auto">
              <table className="w-full text-sm text-right min-w-[720px]">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="p-3 font-medium">نام کاربری</th>
                    <th className="p-3 font-medium">نام</th>
                    <th className="p-3 font-medium">نقش</th>
                    <th className="p-3 font-medium">سازمان</th>
                    <th className="p-3 font-medium">وضعیت</th>
                    <th className="p-3 font-medium">ایجاد</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => (
                    <tr key={u.id} className="border-t">
                      <td className="p-3 font-mono" dir="ltr">
                        {u.username}
                      </td>
                      <td className="p-3">{u.name}</td>
                      <td className="p-3">
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-semibold border ${getRoleBadgeClass(u.role)}`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="p-3">{u.organizationName ?? "—"}</td>
                      <td className="p-3">
                        <span className="rounded-full bg-emerald-500/15 text-emerald-600 px-2 py-1 text-xs font-semibold">
                          فعال
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {formatDateTime(u.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            ستون «آخرین ورود» در API فاز ۱ نیست؛ در فاز ۲ از رکورد ورود موفق
            (LOGIN_SUCCESS) ساخته می‌شود. فقط کاربران فعال (حذف‌نشده) در این
            جدول‌اند.
          </p>
        </section>
      )}
    </div>
  );
}
