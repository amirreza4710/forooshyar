import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { Building2, Check, ChevronDown } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getListMyOrganizationsQueryKey, useListMyOrganizations, useSwitchOrganization } from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth-context";
import { authScope, getUser, saveAuth, getRefreshToken } from "@/lib/auth";
import { cn } from "@/lib/utils";

/**
 * سوئیچر سازمان (PR-1 multi-tenancy) — زیر هدر برند در سایدبار.
 * سازمان‌های تاییدشده کاربر را فهرست می‌کند؛ با انتخاب سازمان دیگر، توکن
 * تازه (با orgId جدید) صادر و کش React Query خالی می‌شود تا همه داده‌ها
 * از سازمان جدید خوانده شوند.
 */
export default function OrgSwitcher() {
  const { user, setAuth } = useAuth();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);

  const requestedScope = useRef<string | null>(null);
  const { data: orgs, isLoading, isError } = useListMyOrganizations({ query: { enabled: !!user, queryKey: [...getListMyOrganizationsQueryKey(), user?.id ?? null, user?.organization?.id ?? null] } });
  const switchMut = useSwitchOrganization({
    mutation: {
      onSuccess(res) {
        if (requestedScope.current !== authScope(getUser()) || res.user.id !== getUser()?.id) return;
        const updatedUser = { ...res.user, organization: res.organization };
        // refresh token چرخش‌یافته را هم ذخیره کن تا رکورد refresh سازمان جدید را دنبال کند.
        saveAuth(res.token, updatedUser, res.refreshToken ?? null);
        setAuth(updatedUser, res.token);
        queryClient.clear();
        setOpen(false);
        navigate("/");
      },
    },
  });

  // پیش از لود یا در صورت خطا (مثلاً حالت نمایشی بدون بک‌اند)، چیزی نشان نده؛
  // اگر سازمان فعال از login ذخیره شده باشد، همان را به‌صورت ثابت نشان بده.
  // my-orgs از این PR عضویت‌های در انتظار را هم برمی‌گرداند؛ سوئیچر فقط
  // تاییدشده‌ها را نشان می‌دهد (در انتظار، قابل ورود نیست).
  const approvedOrgs = (orgs ?? []).filter((o) => o.isApproved);
  if (isLoading) return null;
  if (isError || !orgs || approvedOrgs.length === 0) {
    if (!user?.organization) return null;
    return (
      <div className="px-4 py-2.5 border-b border-sidebar-border">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Building2 size={14} className="shrink-0" aria-hidden />
          <span className="truncate font-semibold">{user.organization.name}</span>
        </div>
      </div>
    );
  }

  const active = approvedOrgs.find((o) => o.isActive && o.id === user?.organization?.id);
  const hasMultiple = !active || approvedOrgs.length > 1;

  return (
    <div className="relative px-3 py-2.5 border-b border-sidebar-border">
      <button
        type="button"
        onClick={() => hasMultiple && setOpen((v) => !v)}
        disabled={switchMut.isPending}
        className={cn(
          "w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-sidebar-foreground transition-colors",
          hasMultiple ? "hover:bg-white/5" : "cursor-default",
        )}
        aria-haspopup={hasMultiple ? "listbox" : undefined}
        aria-expanded={hasMultiple ? open : undefined}
        aria-label="سازمان فعال"
      >
        <Building2 size={15} className="shrink-0 text-primary" aria-hidden />
        <span className="flex-1 min-w-0 text-right truncate font-bold">{active?.name ?? "انتخاب سازمان"}</span>
        {switchMut.isPending ? (
          <span className="text-[10px] text-muted-foreground shrink-0">در حال تغییر...</span>
        ) : hasMultiple ? (
          <ChevronDown size={14} className={cn("shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
        ) : null}
      </button>

      {hasMultiple && open && (
        <ul
          role="listbox"
          aria-label="سازمان‌های من"
          className="absolute right-3 left-3 top-full z-50 mt-1 rounded-xl border border-sidebar-border bg-card shadow-lg overflow-hidden"
        >
          {approvedOrgs.map((org) => (
            <li key={org.id}>
              <button
                type="button"
                role="option"
                aria-selected={org.id === active?.id}
                onClick={() => {
                  if (org.id === active?.id) {
                    setOpen(false);
                    return;
                  }
                  // refresh token را بفرست تا رکورد refresh سازمان جدید را دنبال کند.
                  requestedScope.current = authScope(user);
                  switchMut.mutate({ data: { organizationId: org.id, refreshToken: getRefreshToken() ?? undefined } });
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-xs text-right hover:bg-white/5 transition-colors"
              >
                <span className="flex-1 min-w-0 truncate font-semibold">{org.name}</span>
                <span className="text-[10px] text-muted-foreground shrink-0">
                  {org.role === "manager" ? "مدیر" : "نماینده"}
                </span>
                {org.id === active?.id && <Check size={14} className="shrink-0 text-primary" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}

      {switchMut.isError && (
        <p className="px-2.5 pt-1 text-[10px] text-destructive">تغییر سازمان ناموفق بود — دوباره تلاش کنید.</p>
      )}
    </div>
  );
}
