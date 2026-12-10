// خطاهای سرور — مرورگر رویدادهای خطا (5xx).
// فقط رویدادهای خطای سرور؛ تب ممیزی (اقدامات مشتری) به دستور مهندس جان
// (۲۰۲۶-۱۲-۱۰: پنل فقط آمار و وضعیت سرور می‌بیند) حذف شد.
// صفحه‌بندی offset/limit سمت سرور است.
// هر ردیف یک جمله قابل‌اسکن دارد (روش و مسیر + پیام + زمان) و جزئیات
// با باز کردن ردیف دیده می‌شود.
import { Fragment, useState } from "react";
import { useListDevAdminErrors } from "@workspace/api-client-react";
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
} from "./shared";

const PAGE_SIZE = 50;

function statusBadge(status: number) {
  return status >= 500
    ? "bg-destructive/15 text-destructive"
    : "bg-amber-500/15 text-amber-600";
}

export default function DevAdminErrorsPage() {
  const [errorsOffset, setErrorsOffset] = useState(0);
  const [expandedError, setExpandedError] = useState<number | null>(null);

  const errors = useListDevAdminErrors({
    limit: PAGE_SIZE,
    offset: errorsOffset,
  });

  const forbidden = isForbiddenError(errors.error);

  return (
    <div className="space-y-6">
      <DevAdminHeader
        title="پنل دولوپر — خطاها"
        subtitle="رویدادهای خطای سرور؛ فقط‌خواندنی."
      />
      <DevAdminTabs />

      {forbidden ? (
        <DevAdminForbidden />
      ) : (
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
      )}
    </div>
  );
}
