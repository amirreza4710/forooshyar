import { useQuery } from "@tanstack/react-query";
import { ApiError } from "@workspace/api-client-react";
import { z } from "zod";
import { Link } from "wouter";
import { getToken } from "@/lib/auth";
import { Button } from "@/components/ui/button";

const amount = z.number().finite().nonnegative();
const count = amount.int();
const percent = amount.max(100);
// shortcut: قرارداد هنوز هوک تولیدشده ندارد؛ پس از تولید کلاینت، این مصرف‌کننده جایگزین شود.
const briefingSchema = z.object({
  overdueCollections: z.object({ count, totalAmount: amount, items: z.array(z.object({
    id: count.positive(), code: z.string(), customerId: count.positive(), customerName: z.string(),
    amount, dueDate: z.string().datetime({ offset: true }).nullable(), method: z.string(),
  })) }),
  targetsPacing: z.object({ achievedAmount: amount, totalTargetAmount: amount, pacingPercent: amount, expectedLinearPacingPercent: percent, onTrack: z.boolean() }),
  visitCompliance: z.object({ totalVisitsToday: count, completedVisitsToday: count, inProgressVisitsToday: count, orderedVisitsToday: count, complianceRatePercent: percent }),
});
const endpoint = "/api/dashboard/morning-briefing";
const n = (value: number) => value.toLocaleString("fa-IR");
function Money({ value }: { value: number }) {
  return <span className="inline-flex flex-col"><span>{n(value)} ریال</span><span className="text-xs font-normal text-muted-foreground">{(value / 10).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} تومان</span></span>;
}
const card = "rounded-xl border bg-card p-3 sm:p-4 space-y-2 min-w-0";

export function MorningBriefing() {
  const query = useQuery({
    queryKey: [endpoint],
    queryFn: async ({ signal }) => {
      const token = getToken();
      const response = await fetch(endpoint, { credentials: "include", signal, headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
      if (!response.ok) throw new ApiError(response, null, { method: "GET", url: endpoint });
      return briefingSchema.parse(await response.json());
    },
  });
  const data = query.data;
  return <section aria-label="گزارش صبحگاهی" dir="rtl" className="space-y-3">
    <h2 className="text-lg font-bold">گزارش صبحگاهی</h2>
    {query.isPending ? <p role="status">در حال دریافت گزارش صبحگاهی...</p> : query.isError || !data ? <p role="alert" className="rounded-xl border p-3 text-destructive">دریافت گزارش صبحگاهی ناموفق بود. <Button variant="link" disabled={query.isFetching} onClick={() => void query.refetch()}>تلاش مجدد</Button></p> : <>
      <div className="grid gap-3 md:grid-cols-3">
        <section aria-label="وصولی‌های سررسیدشده" className={`${card} border-amber-500/30`}>
          <h3 className="text-sm text-muted-foreground">وصولی‌های سررسیدشده</h3>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-400">{n(data.overdueCollections.count)} مورد</p>
          <p className="font-semibold"><Money value={data.overdueCollections.totalAmount} /></p>
        </section>
        <section aria-label="پیشرفت خطی تارگت‌ها" className={card}>
          <h3 className="text-sm text-muted-foreground">پیشرفت خطی تارگت‌ها</h3>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-2xl font-bold">{n(data.targetsPacing.pacingPercent)}٪</p>
            {data.targetsPacing.totalTargetAmount > 0 && <span className={`rounded-full px-2 py-1 text-xs ${data.targetsPacing.onTrack ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/10 text-amber-700 dark:text-amber-400"}`}>{data.targetsPacing.onTrack ? "مطابق برنامه" : "نیاز به پیگیری"}</span>}
          </div>
          <progress aria-label="پیشرفت تارگت‌ها" aria-valuetext={`${n(data.targetsPacing.pacingPercent)}٪`} max={100} value={Math.min(100, data.targetsPacing.pacingPercent)} className="h-2 w-full accent-primary" />
          <p className="text-xs text-muted-foreground">پیشرفت مورد انتظار: {n(data.targetsPacing.expectedLinearPacingPercent)}٪</p>
          {data.targetsPacing.totalTargetAmount === 0 ? <p className="text-sm">هدف مبلغی ثبت نشده است.</p> : <div className="flex flex-wrap justify-between gap-2 text-xs"><span>محقق‌شده: <Money value={data.targetsPacing.achievedAmount} /></span><span>هدف: <Money value={data.targetsPacing.totalTargetAmount} /></span></div>}
        </section>
        <section aria-label="انطباق ویزیت‌های امروز" className={card}>
          <h3 className="text-sm text-muted-foreground">انطباق ویزیت‌های امروز</h3>
          <p className="text-2xl font-bold">{n(data.visitCompliance.complianceRatePercent)}٪</p>
          <dl className="grid grid-cols-2 gap-2 text-xs">{[["کل ویزیت‌ها", data.visitCompliance.totalVisitsToday], ["تکمیل‌شده", data.visitCompliance.completedVisitsToday], ["در حال انجام", data.visitCompliance.inProgressVisitsToday], ["دارای سفارش", data.visitCompliance.orderedVisitsToday]].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold">{n(Number(value))}</dd></div>)}</dl>
          {data.visitCompliance.totalVisitsToday === 0 && <p className="text-sm">امروز هنوز ویزیتی ثبت نشده است.</p>}
        </section>
      </div>
      <section aria-label="پیگیری وصولی‌های سررسیدشده" className={card}>
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-sm">اولویت‌های پیگیری وصولی</h3><Link href="/collections" className="text-sm text-primary underline">همه وصولی‌ها</Link></div>
        {data.overdueCollections.items.length === 0 ? <p className="text-sm text-muted-foreground">{data.overdueCollections.count === 0 ? "وصولی سررسیدشده‌ای وجود ندارد." : "جزئیات وصولی‌های سررسیدشده دریافت نشده است."}</p> : <ul className="divide-y">{data.overdueCollections.items.slice(0, 5).map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
          <div className="min-w-0"><p className="font-medium break-words">{item.customerName}</p><p className="text-xs text-muted-foreground"><bdi>{item.code}</bdi> · {({ CASH: "نقدی", CARD: "کارت", CHEQUE: "چک" } as Record<string, string>)[item.method] ?? item.method}</p></div>
          <Money value={item.amount} />
          <span className="text-xs text-muted-foreground">سررسید: {item.dueDate ? <time dateTime={item.dueDate}>{new Date(item.dueDate).toLocaleDateString("fa-IR")}</time> : "ثبت نشده"}</span>
          <Link aria-label={`پیگیری وصولی ${item.code}`} href={`/collections?customerId=${item.customerId}`} className="inline-flex min-h-12 items-center rounded-lg border px-3 text-primary hover:bg-muted">پیگیری</Link>
        </li>)}</ul>}
      </section>
    </>}
  </section>;
}
