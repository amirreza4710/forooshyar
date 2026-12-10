// خطاها و ممیزی — مرورگر رویدادهای خطا (5xx) و لاگ ممیزی سراسری.
// صفحه‌بندی offset/limit سمت سرور است؛ فیلتر متنی ممیزی فقط روی همین صفحه
// اعمال می‌شود (API پارامتر فیلتر ندارد) و همین‌جا صریح گفته شده است.
// هر ردیف یک جمله قابل‌اسکن دارد (کنشگر + کنش + موجودیت + زمان) و جزئیات
// با باز کردن ردیف دیده می‌شود.
import { Fragment, useMemo, useState } from "react";
import {
  useListDevAdminAuditLogs,
  useListDevAdminErrors,
} from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DevAdminError,
  DevAdminForbidden,
  DevAdminHeader,
  DevAdminPager,
  DevAdminSkeleton,
  DevAdminTabs,
  formatDateTime,
  isForbiddenError,
  useDebouncedValue,
} from "./shared";

const PAGE_SIZE = 50;

type Tab = "errors" | "audit";

function statusBadge(status: number) {
  return status >= 500
    ? "bg-destructive/15 text-destructive"
    : "bg-amber-500/15 text-amber-600";
}

export default function DevAdminErrorsPage() {
  const [tab, setTab] = useState<Tab>("errors");
  const [errorsOffset, setErrorsOffset] = useState(0);
  const [auditOffset, setAuditOffset] = useState(0);
  const [expandedError, setExpandedError] = useState<number | null>(null);
  const [expandedAudit, setExpandedAudit] = useState<number | null>(null);
  const [auditSearch, setAuditSearch] = useState("");
  const debouncedAuditSearch = useDebouncedValue(auditSearch.trim());

  const errors = useListDevAdminErrors(
    { limit: PAGE_SIZE, offset: errorsOffset },
    { query: { enabled: tab === "errors" } },
  );
  const audit = useListDevAdminAuditLogs(
    { limit: PAGE_SIZE, offset: auditOffset },
    { query: { enabled: tab === "audit" } },
  );

  const auditRows = useMemo(() => {
    const list = Array.isArray(audit.data) ? audit.data : [];
    if (!debouncedAuditSearch) return list;
    return list.filter((r) =>
      [r.actorName ?? "", r.action, r.entity, r.entityId ?? ""].some((f) =>
        f.includes(debouncedAuditSearch),
      ),
    );
  }, [audit.data, debouncedAuditSearch]);

  const forbidden =
    isForbiddenError(errors.error) || isForbiddenError(audit.error);

  return (
    <div className="space-y-6">
      <DevAdminHeader
        title="پنل دولوپر — خطاها و ممیزی"
        subtitle="رویدادهای خطای سرور و لاگ ممیزی سراسری؛ فقط‌خواندنی."
      />
      <DevAdminTabs />

      {forbidden ? (
        <DevAdminForbidden />
      ) : (
        <>
          <div className="flex gap-2" role="tablist" aria-label="خطاها یا ممیزی">
            {(
              [
                { id: "errors", label: "خطاها" },
                { id: "audit", label: "ممیزی" },
              ] as const
            ).map((t) => (
              <Button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                variant={tab === t.id ? "default" : "outline"}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </Button>
            ))}
          </div>

          {tab === "errors" ? (
            <section aria-label="جدول رویدادهای خطا" className="space-y-3">
              {errors.isError ? (
                <DevAdminError
                  text="دریافت خطاها ناموفق بود."
                  retry={() => void errors.refetch()}
                />
              ) : errors.isLoading || !errors.data ? (
                <DevAdminSkeleton className="h-64" />
              ) : errors.data.length === 0 ? (
                <p role="status" className="rounded-xl border bg-card p-6 text-center text-muted-foreground">
                  رویداد خطایی ثبت نشده است.
                </p>
              ) : (
                <>
                  <div className="rounded-xl border bg-card overflow-x-auto">
                    <table className="w-full text-sm text-right min-w-[720px]">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="p-3 font-medium">وضعیت</th>
                          <th className="p-3 font-medium">روش و مسیر</th>
                          <th className="p-3 font-medium">پیام</th>
                          <th className="p-3 font-medium">زمان</th>
                          <th className="p-3 font-medium">جزئیات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {errors.data.map((e) => (
                          <Fragment key={e.id}>
                            <tr key={e.id} className="border-t">
                              <td className="p-3">
                                <span
                                  className={`rounded-full px-2 py-1 text-xs font-bold tabular-nums ${statusBadge(e.status)}`}
                                >
                                  {e.status.toLocaleString("fa-IR")}
                                </span>
                              </td>
                              <td className="p-3 font-mono text-xs" dir="ltr">
                                {e.method} {e.path}
                              </td>
                              <td className="p-3 max-w-[320px] truncate" title={e.message ?? ""}>
                                {e.message ?? "—"}
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                {formatDateTime(e.createdAt)}
                              </td>
                              <td className="p-3">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-expanded={expandedError === e.id}
                                  onClick={() =>
                                    setExpandedError(
                                      expandedError === e.id ? null : e.id,
                                    )
                                  }
                                >
                                  {expandedError === e.id ? "بستن" : "دیدن"}
                                </Button>
                              </td>
                            </tr>
                            {expandedError === e.id && (
                              <tr key={`${e.id}-details`} className="border-t bg-muted/30">
                                <td colSpan={5} className="p-3 text-xs space-y-1">
                                  <p className="whitespace-pre-wrap break-words">
                                    {e.message ?? "بدون پیام"}
                                  </p>
                                  <p className="text-muted-foreground" dir="ltr">
                                    request: {e.requestId ?? "—"} · user:{" "}
                                    {e.userId ?? "—"} · ip: {e.ipAddress ?? "—"}
                                  </p>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <DevAdminPager
                    offset={errorsOffset}
                    limit={PAGE_SIZE}
                    loaded={errors.data.length}
                    onPrev={() =>
                      setErrorsOffset((o) => Math.max(0, o - PAGE_SIZE))
                    }
                    onNext={() => setErrorsOffset((o) => o + PAGE_SIZE)}
                  />
                </>
              )}
            </section>
          ) : (
            <section aria-label="مرورگر لاگ ممیزی" className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="جستجو در کنشگر، کنش یا موجودیت…"
                  aria-label="جستجو در لاگ ممیزی"
                  className="max-w-xs"
                />
                {debouncedAuditSearch && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAuditSearch("")}
                  >
                    پاک‌کردن فیلتر
                  </Button>
                )}
                <p className="text-sm text-muted-foreground">
                  فیلتر فقط روی همین صفحه اعمال می‌شود.
                </p>
              </div>
              {audit.isError ? (
                <DevAdminError
                  text="دریافت لاگ ممیزی ناموفق بود."
                  retry={() => void audit.refetch()}
                />
              ) : audit.isLoading || !audit.data ? (
                <DevAdminSkeleton className="h-64" />
              ) : auditRows.length === 0 ? (
                <p role="status" className="rounded-xl border bg-card p-6 text-center text-muted-foreground">
                  {debouncedAuditSearch
                    ? "ردیفی با این فیلتر پیدا نشد."
                    : "هنوز رویدادی در ممیزی ثبت نشده است."}
                </p>
              ) : (
                <>
                  <div className="rounded-xl border bg-card overflow-x-auto">
                    <table className="w-full text-sm text-right min-w-[720px]">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="p-3 font-medium">کنشگر</th>
                          <th className="p-3 font-medium">کنش</th>
                          <th className="p-3 font-medium">موجودیت</th>
                          <th className="p-3 font-medium">زمان</th>
                          <th className="p-3 font-medium">جزئیات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditRows.map((r) => (
                          <Fragment key={r.id}>
                            <tr key={r.id} className="border-t">
                              <td className="p-3">{r.actorName ?? "—"}</td>
                              <td className="p-3 font-mono text-xs" dir="ltr">
                                {r.action}
                              </td>
                              <td className="p-3">
                                {r.entity}
                                {r.entityId ? (
                                  <span className="text-muted-foreground">
                                    {" "}
                                    #{r.entityId}
                                  </span>
                                ) : null}
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                {formatDateTime(r.createdAt)}
                              </td>
                              <td className="p-3">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-expanded={expandedAudit === r.id}
                                  onClick={() =>
                                    setExpandedAudit(
                                      expandedAudit === r.id ? null : r.id,
                                    )
                                  }
                                >
                                  {expandedAudit === r.id ? "بستن" : "دیدن"}
                                </Button>
                              </td>
                            </tr>
                            {expandedAudit === r.id && (
                              <tr key={`${r.id}-details`} className="border-t bg-muted/30">
                                <td colSpan={5} className="p-3 text-xs space-y-1">
                                  <p className="whitespace-pre-wrap break-words">
                                    {r.details ?? "بدون جزئیات"}
                                  </p>
                                  <p className="text-muted-foreground" dir="ltr">
                                    user: {r.userId ?? "—"} · ip:{" "}
                                    {r.ipAddress ?? "—"}
                                  </p>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <DevAdminPager
                    offset={auditOffset}
                    limit={PAGE_SIZE}
                    loaded={audit.data.length}
                    onPrev={() =>
                      setAuditOffset((o) => Math.max(0, o - PAGE_SIZE))
                    }
                    onNext={() => setAuditOffset((o) => o + PAGE_SIZE)}
                  />
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
