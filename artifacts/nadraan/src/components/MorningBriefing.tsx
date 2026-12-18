import { useGetMorningBriefing, type MorningBriefing as MorningBriefingData } from "@workspace/api-client-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/Money";
import { displayCode, publicCode } from "@/lib/display-code";
import { formatFaNumber } from "@/lib/money";

function hasDisplayableData(data?: MorningBriefingData): data is MorningBriefingData {
  const overdue = data?.overdueCollections;
  const pacing = data?.targetsPacing;
  const visits = data?.visitCompliance;
  if (!overdue || !pacing || !visits || !Array.isArray(overdue.items)) return false;
  const amounts = [overdue.totalAmount, pacing.achievedAmount, pacing.totalTargetAmount, pacing.pacingPercent, pacing.expectedLinearPacingPercent, visits.complianceRatePercent];
  const counts = [overdue.count, visits.totalVisitsToday, visits.completedVisitsToday, visits.inProgressVisitsToday, visits.orderedVisitsToday];
  return amounts.every(value => typeof value === "number" && Number.isFinite(value) && value >= 0)
    && counts.every(value => Number.isSafeInteger(value) && value >= 0)
    && pacing.expectedLinearPacingPercent <= 100 && visits.complianceRatePercent <= 100 && typeof pacing.onTrack === "boolean"
    && overdue.items.every(item => item && Number.isSafeInteger(item.id) && item.id > 0 && Number.isSafeInteger(item.customerId) && item.customerId > 0
      && [item.code, item.customerName, item.method].every(value => typeof value === "string")
      && typeof item.amount === "number" && Number.isFinite(item.amount) && item.amount >= 0
      && (item.dueDate === null || (typeof item.dueDate === "string" && Number.isFinite(Date.parse(item.dueDate)))));
}
const card = "rounded-xl border bg-card p-3 sm:p-4 space-y-2 min-w-0";

export function MorningBriefing() {
  const query = useGetMorningBriefing();
  const data = query.data;
  return <section aria-label="گزارش صبحگاهی" dir="rtl" className="space-y-3">
    <h2 className="text-lg font-bold">گزارش صبحگاهی</h2>
    {query.isPending ? <p role="status">در حال دریافت گزارش صبحگاهی...</p> : query.isError || !hasDisplayableData(data) ? <p role="alert" className="rounded-xl border p-3 text-destructive">دریافت گزارش صبحگاهی ناموفق بود. <Button variant="link" disabled={query.isFetching} onClick={() => void query.refetch()}>تلاش مجدد</Button></p> : <>
      <div className="grid gap-3 md:grid-cols-3">
        <section aria-label="وصولی‌های سررسیدشده" className={`${card} border-amber-500/30`}>
          <h3 className="text-sm text-muted-foreground">وصولی‌های سررسیدشده</h3>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-400">{formatFaNumber(data.overdueCollections.count)} مورد</p>
          <p className="font-semibold"><Money value={data.overdueCollections.totalAmount} /></p>
        </section>
        <section aria-label="پیشرفت خطی تارگت‌ها" className={card}>
          <h3 className="text-sm text-muted-foreground">پیشرفت خطی تارگت‌ها</h3>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-2xl font-bold">{formatFaNumber(data.targetsPacing.pacingPercent)}٪</p>
            {data.targetsPacing.totalTargetAmount > 0 && <span className={`rounded-full px-2 py-1 text-xs ${data.targetsPacing.onTrack ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/10 text-amber-700 dark:text-amber-400"}`}>{data.targetsPacing.onTrack ? "مطابق برنامه" : "نیاز به پیگیری"}</span>}
          </div>
          <progress aria-label="پیشرفت تارگت‌ها" aria-valuetext={`${formatFaNumber(data.targetsPacing.pacingPercent)}٪`} max={100} value={Math.min(100, data.targetsPacing.pacingPercent)} className="h-2 w-full accent-primary" />
          <p className="text-xs text-muted-foreground">پیشرفت مورد انتظار: {formatFaNumber(data.targetsPacing.expectedLinearPacingPercent)}٪</p>
          {data.targetsPacing.totalTargetAmount === 0 ? <p className="text-sm">هدف مبلغی ثبت نشده است.</p> : <div className="flex flex-wrap justify-between gap-2 text-xs"><span>محقق‌شده: <Money value={data.targetsPacing.achievedAmount} /></span><span>هدف: <Money value={data.targetsPacing.totalTargetAmount} /></span></div>}
        </section>
        <section aria-label="انطباق ویزیت‌های امروز" className={card}>
          <h3 className="text-sm text-muted-foreground">انطباق ویزیت‌های امروز</h3>
          <p className="text-2xl font-bold">{formatFaNumber(data.visitCompliance.complianceRatePercent)}٪</p>
          <dl className="grid grid-cols-2 gap-2 text-xs">{[["کل ویزیت‌ها", data.visitCompliance.totalVisitsToday], ["تکمیل‌شده", data.visitCompliance.completedVisitsToday], ["در حال انجام", data.visitCompliance.inProgressVisitsToday], ["دارای سفارش", data.visitCompliance.orderedVisitsToday]].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold">{formatFaNumber(Number(value))}</dd></div>)}</dl>
          {data.visitCompliance.totalVisitsToday === 0 && <p className="text-sm">امروز هنوز ویزیتی ثبت نشده است.</p>}
        </section>
      </div>
      <section aria-label="پیگیری وصولی‌های سررسیدشده" className={card}>
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-sm">اولویت‌های پیگیری وصولی</h3><Link href="/collections" className="text-sm text-primary underline">همه وصولی‌ها</Link></div>
        {data.overdueCollections.items.length === 0 ? <p className="text-sm text-muted-foreground">{data.overdueCollections.count === 0 ? "وصولی سررسیدشده‌ای وجود ندارد." : "جزئیات وصولی‌های سررسیدشده دریافت نشده است."}</p> : <ul className="divide-y">{data.overdueCollections.items.slice(0, 5).map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
          <div className="min-w-0"><p className="font-medium break-words">{item.customerName}</p><p className="text-xs text-muted-foreground">{publicCode(item.code) ? <><bdi>{item.code}</bdi> · </> : null}{({ CASH: "نقدی", CARD: "کارت", CHEQUE: "چک" } as Record<string, string>)[item.method] ?? item.method}</p></div>
          <Money value={item.amount} />
          <span className="text-xs text-muted-foreground">سررسید: {item.dueDate ? <time dateTime={item.dueDate}>{new Date(item.dueDate).toLocaleDateString("fa-IR")}</time> : "ثبت نشده"}</span>
          <Link aria-label={`پیگیری وصولی ${displayCode(item.code, item.id)}`} href={`/collections?customerId=${item.customerId}`} className="inline-flex min-h-12 items-center rounded-lg border px-3 text-primary hover:bg-muted">پیگیری</Link>
        </li>)}</ul>}
      </section>
    </>}
  </section>;
}
