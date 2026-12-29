import { Link } from "wouter";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetOrder, getGetVisitQueryKey, useListVisits, useGetVisitsSummary, useListCustomers, useCreateVisit, useUpdateVisit, getListVisitsQueryKey, getGetVisitsSummaryQueryKey } from "@workspace/api-client-react";
import type { Visit, VisitUpdateResult } from "@workspace/api-client-react";
import { MapPin, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { displayCode } from "@/lib/display-code";
import { useOfflineVisitDraft } from "@/hooks/use-offline-visit-draft";
import { canDiscard, canStartOnline } from "@/lib/offline-visit-draft";

const statuses: Record<string, { label: string; color: string }> = {
  IN_PROGRESS: { label: "در حال انجام", color: "bg-blue-500/15 text-blue-400" },
  COMPLETED: { label: "تکمیل شده", color: "bg-emerald-500/15 text-emerald-400" },
  CANCELLED: { label: "لغو شده", color: "bg-rose-500/15 text-rose-400" },
};
const results: Record<string, string> = { ORDERED: "سفارش ثبت شد", NO_ORDER: "عدم سفارش", FOLLOW_UP: "نیاز به پیگیری", CLOSED: "مغازه بسته بود" };
const control = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

function VisitOrderLink({ id }: { id: number }) {
  const order = useGetOrder(id);
  return <span className="inline-flex flex-wrap items-center gap-1 mx-2"><Link className="text-primary underline" href={`/orders?orderId=${id}`}>سفارش {id} — {order.isLoading ? "در حال دریافت وضعیت" : order.isError || !order.data ? "وضعیت دریافت نشد" : order.data.status}</Link>{order.isError && <button type="button" className="underline" onClick={() => order.refetch()}>تلاش مجدد</button>}</span>;
}

export default function VisitsPage() {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Visit | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [notes, setNotes] = useState("");
  const [location, setLocation] = useState<{ latitude: string; longitude: string } | null>(null);
  const [locating, setLocating] = useState(false);
  const locationRequest = useRef(0);
  const [result, setResult] = useState<VisitUpdateResult>(null);
  const [outNotes, setOutNotes] = useState("");
  const visits = useListVisits(status ? { status } : undefined);
  const summary = useGetVisitsSummary();
  const customers = useListCustomers();
  const create = useCreateVisit({ mutation: { networkMode: "always", retry: false } });
  const onlineSubmitting = useRef(false);
  const update = useUpdateVisit();
  const qc = useQueryClient();
  const { toast } = useToast();
  const refresh = () => { void qc.invalidateQueries({ queryKey: getListVisitsQueryKey() }); void qc.invalidateQueries({ queryKey: getGetVisitsSummaryQueryKey() }); };
  const offlineDraft = useOfflineVisitDraft(refresh);
  const invalidVisits = visits.data !== undefined && (!Array.isArray(visits.data) || !visits.data.every(v => v && Number.isSafeInteger(v.id) && typeof v.customerName === "string" && typeof v.code === "string" && typeof v.checkIn === "string"));
  const filtered = (Array.isArray(visits.data) && !invalidVisits ? visits.data : []).filter(v => `${v.customerName} ${v.code}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const invalidCustomers = customers.data !== undefined && (!Array.isArray(customers.data) || !customers.data.every(c => c && Number.isSafeInteger(c.id) && typeof c.name === "string"));
  const invalidSummary = summary.data !== undefined && ![summary.data?.totalVisits, summary.data?.completedVisits, summary.data?.orderedVisits, summary.data?.conversionRate].every(v => typeof v === "number" && Number.isFinite(v));
  const metrics = [["کل ویزیت‌ها", summary.data?.totalVisits], ["تکمیل شده", summary.data?.completedVisits], ["سفارش ثبت شده", summary.data?.orderedVisits], ["نرخ تبدیل", summary.data && !invalidSummary ? `${summary.data.conversionRate.toLocaleString("fa-IR")}٪` : undefined]] as const;
  function closeStartDialog() {
    locationRequest.current++;
    setOpen(false); setCustomerId(""); setNotes(""); setLocation(null); setLocating(false);
  }
  function getLocation() {
    if (!navigator.geolocation) { toast({ title: "موقعیت‌یابی در دسترس نیست", description: "می‌توانید بدون موقعیت ویزیت را ثبت کنید.", variant: "destructive" }); return; }
    setLocating(true);
    const request = ++locationRequest.current;
    navigator.geolocation.getCurrentPosition(p => { if (request !== locationRequest.current) return; setLocation({ latitude: String(p.coords.latitude), longitude: String(p.coords.longitude) }); setLocating(false); }, () => { if (request !== locationRequest.current) return; setLocation(null); setLocating(false); toast({ title: "دریافت موقعیت ناموفق بود", description: "دسترسی مرورگر را بررسی کنید یا بدون موقعیت ادامه دهید.", variant: "destructive" }); }, { timeout: 10000 });
  }
  async function start(e: React.FormEvent) {
    e.preventDefault();
    const cid=Number(customerId);
    if (onlineSubmitting.current || create.isPending || offlineDraft.busy || customers.isError || customers.isLoading || invalidCustomers ||
        !Array.isArray(customers.data) || !customers.data.some(c=>c.id===cid) ||
        !canStartOnline(navigator.onLine && offlineDraft.online,offlineDraft.onlineReady,offlineDraft.draft,cid)) return;
    onlineSubmitting.current=true;
    let dispatched=false;
    try {
      await offlineDraft.authorizeOnlineStart(cid, () => {
        if (!navigator.onLine) return;
        dispatched=true;
        create.mutate({ data: { customerId: cid, ...location, notes: notes.trim() || null } }, {
          onSuccess: () => { refresh(); closeStartDialog(); toast({ title: "ویزیت شروع شد" }); },
          onError: () => toast({ title: "تأیید ثبت ویزیت دریافت نشد؛ پیش از تلاش دوباره فهرست را بررسی کنید.", variant: "destructive" }),
          onSettled: () => { onlineSubmitting.current=false; },
        });
      });
    } finally { if (!dispatched) onlineSubmitting.current=false; }
  }
  function finish(e: React.FormEvent) {
    e.preventDefault(); if (!selected || !result) return;
    const combinedNotes = [selected.notes?.trim(), outNotes.trim()].filter(Boolean).join("\n\n");
    update.mutate({ id: selected.id, data: { status: "COMPLETED", result, notes: combinedNotes || null } }, { onSuccess: () => { void qc.invalidateQueries({ queryKey: getGetVisitQueryKey(selected.id) }); refresh(); setSelected(null); toast({ title: "نتیجه و خروج ثبت شد" }); }, onError: () => toast({ title: "ثبت نتیجه ناموفق بود", variant: "destructive" }) });
  }
  return <div dir="rtl" className="p-4 sm:p-6 lg:p-8 pb-[calc(12rem+env(safe-area-inset-bottom))] lg:pb-8 max-lg:[&_button]:min-h-12 max-lg:[&_button]:min-w-12 max-lg:[&_input]:min-h-12 max-lg:[&_select]:min-h-12 max-w-7xl mx-auto space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-2xl font-bold">ویزیت‌های میدانی</h1><p className="text-sm text-muted-foreground mt-1">مدیریت حضور و نتیجه مذاکرات میدانی</p></div><Button className="hidden lg:inline-flex min-h-12" onClick={() => setOpen(true)}><Plus className="ml-2 h-4 w-4" />شروع ویزیت جدید</Button></div>
    <div className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 border-y bg-background/95 backdrop-blur-sm p-2 lg:hidden print:hidden"><Button className="w-full min-h-12 min-w-12" onClick={() => setOpen(true)}>ثبت ویزیت جدید</Button></div>
    {(offlineDraft.draft || offlineDraft.error) && <section aria-label="پیش‌نویس محلی ویزیت" className="rounded-xl border bg-card p-4 space-y-3">
      <h2 className="font-bold">پیش‌نویس محلی ویزیت</h2>
      {offlineDraft.draft && <>
        <p>شناسه مشتری: {offlineDraft.draft.customerId}</p>
        <p>زمان ساخت پیش‌نویس: {new Date(offlineDraft.draft.capturedAt).toLocaleString("fa-IR")}</p>
        <p role="status">{offlineDraft.draft.state === "sent" ? `ثبت قطعی: ${offlineDraft.draft.receipt?.code}${offlineDraft.draft.receipt?.deleted ? " (رکورد حذف شده)" : ""}` :
          offlineDraft.draft.state === "failed" ? "سرور این پیش‌نویس را قطعاً نپذیرفت" : offlineDraft.draft.attempted ? "نامشخص؛ در انتظار تأیید سرور (فقط تلاش مجدد همان اقدام)" : "فقط روی این مرورگر ذخیره شده؛ هنوز ویزیت ثبت نشده است"}</p>
        <p className="text-xs text-muted-foreground">فقط در همان حساب و سازمان قابل بازیابی است. خروج، پیش‌نویس را ارسال یا حذف نمی‌کند. زمان رسمی ویزیت هنگام ثبت در سرور است. باز کردن برنامه از ابتدا در حالت آفلاین پشتیبانی نمی‌شود.</p>
        {offlineDraft.draft.state !== "sent" && <Button type="button" disabled={!offlineDraft.usable || !offlineDraft.online || offlineDraft.busy} onClick={() => void offlineDraft.send()}>{offlineDraft.draft.attempted ? "تلاش مجدد همین پیش‌نویس" : "ارسال این پیش‌نویس به سرور"}</Button>}
        {canDiscard(offlineDraft.draft) && <Button variant="outline" type="button" disabled={!offlineDraft.usable || offlineDraft.busy} onClick={() => {
          if (offlineDraft.draft?.state === "failed" && !window.confirm("سرور این اقدام را نپذیرفته است. پیش‌نویس محلی حذف شود؟")) return;
          void offlineDraft.remove();
        }}>{offlineDraft.draft.state === "sent" ? "بستن رسید ثبت" : offlineDraft.draft.state === "failed" ? "حذف پیش‌نویس ردشده" : "حذف پیش‌نویس ارسال‌نشده"}</Button>}
        {offlineDraft.draft.attempted && !canDiscard(offlineDraft.draft) && <p className="text-xs">اگر تأیید دریافت نمی‌شود، فهرست ویزیت‌ها را بررسی و برای تعیین تکلیف با مسئول سازمان هماهنگ کنید؛ اقدام جدیدی برای همین مشتری نسازید.</p>}
      </>}
      {offlineDraft.error && <p role="alert" className="text-destructive">{offlineDraft.error}</p>}
    </section>}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{metrics.map(([label, value]) => <div key={label} className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-bold mt-2">{summary.isError || invalidSummary ? "خطا" : value === undefined ? "…" : typeof value === "number" ? value.toLocaleString("fa-IR") : value}</p></div>)}</div>
    {(summary.isError || invalidSummary) && <p role="alert">دریافت آمار ناموفق بود. <Button variant="link" onClick={() => summary.refetch()}>تلاش مجدد</Button></p>}
    <div className="rounded-xl border bg-card p-4 space-y-4"><div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="جستجوی ویزیت" className="pr-9" placeholder="جستجو بر اساس مشتری یا کد ویزیت" value={search} onChange={e => setSearch(e.target.value)} /></div><div className="flex flex-wrap gap-2">{[["", "همه"], ...Object.entries(statuses).map(([key, value]) => [key, value.label])].map(([key, label]) => <button key={key} type="button" aria-pressed={status === key} onClick={() => setStatus(key)} className={`rounded-full px-3 py-1.5 text-xs font-medium border ${status === key ? "border-primary bg-primary text-primary-foreground" : `${statuses[key]?.color ?? "bg-muted"} border-transparent`}`}>{label}</button>)}</div></div>
    {!visits.isLoading && !visits.isError && !invalidVisits && filtered.length > 0 && <div className="grid gap-3 md:hidden">{filtered.map(v => <div key={v.id} className="rounded-xl border bg-card p-4 space-y-2 text-sm"><div className="flex justify-between gap-2"><strong>{v.customerName}</strong><span dir="ltr">{displayCode(v.code, v.id)}</span></div><p className="text-muted-foreground">ویزیتور: {v.repName}</p><p className="text-muted-foreground">ورود: {new Date(v.checkIn).toLocaleString("fa-IR")}</p><p>وضعیت: <span className={`rounded-full px-2 py-1 text-xs ${statuses[v.status]?.color ?? "bg-muted"}`}>{statuses[v.status]?.label ?? v.status}</span></p><p>نتیجه: {v.result ? results[v.result] ?? v.result : "—"}</p>{v.orderId && <VisitOrderLink id={v.orderId} />}{v.status === "IN_PROGRESS" && !v.orderId && <Link className="text-primary underline mx-2" href={`/new-order?visitId=${v.id}`}>ثبت سفارش</Link>}{v.status === "IN_PROGRESS" && <Button size="sm" variant="outline" onClick={() => { setSelected(v); setResult(null); setOutNotes(""); }}>ثبت نتیجه و خروج</Button>}</div>)}</div>}
    {visits.isLoading ? <p role="status" className="p-6">در حال دریافت ویزیت‌ها...</p> : visits.isError || invalidVisits ? <p role="alert" className="p-6 text-destructive">دریافت ویزیت‌ها ناموفق بود. <Button variant="link" onClick={() => visits.refetch()}>تلاش مجدد</Button></p> : filtered.length === 0 ? <p className="p-6">ویزیتی یافت نشد.</p> : null}
    <div className={`rounded-xl border bg-card overflow-x-auto ${visits.isLoading || visits.isError || invalidVisits || filtered.length === 0 ? "hidden" : "hidden md:block"}`}><table className="w-full text-sm text-right min-w-[750px]"><thead className="bg-muted/50 text-muted-foreground"><tr>{["کد ویزیت", "مشتری", "ویزیتور", "زمان ورود", "وضعیت", "نتیجه", "عملیات"].map(x => <th key={x} className="p-3 font-medium">{x}</th>)}</tr></thead><tbody>{filtered.map(v => <tr key={v.id} className="border-t"><td className="p-3" dir="ltr">{displayCode(v.code, v.id)}</td><td className="p-3">{v.customerName}</td><td className="p-3">{v.repName}</td><td className="p-3 whitespace-nowrap">{new Date(v.checkIn).toLocaleString("fa-IR")}</td><td className="p-3"><span className={`rounded-full px-2 py-1 text-xs ${statuses[v.status]?.color ?? "bg-muted"}`}>{statuses[v.status]?.label ?? v.status}</span></td><td className="p-3">{v.result ? results[v.result] ?? v.result : "—"}</td><td className="p-3">{v.orderId && <VisitOrderLink id={v.orderId} />}{v.status === "IN_PROGRESS" && !v.orderId && <Link className="text-primary underline mx-2" href={`/new-order?visitId=${v.id}`}>ثبت سفارش</Link>}{v.status === "IN_PROGRESS" && <Button size="sm" variant="outline" onClick={() => { setSelected(v); setResult(null); setOutNotes(""); }}>ثبت نتیجه و خروج</Button>}</td></tr>)}</tbody></table></div>
    <Dialog open={open} onOpenChange={value => { if (value) setOpen(true); else closeStartDialog(); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>شروع ویزیت جدید</DialogTitle><DialogDescription>مشتری و اطلاعات اولیه ویزیت را ثبت کنید.</DialogDescription></DialogHeader><form onSubmit={start} className="space-y-4"><label className="block space-y-2 text-sm">مشتری<select className={control} value={customerId} onChange={e => setCustomerId(e.target.value)} required><option value="">انتخاب مشتری</option>{(Array.isArray(customers.data) && !invalidCustomers ? customers.data : []).map(c => <option value={c.id} key={c.id}>{c.name} — {c.code}</option>)}</select></label>{customers.isLoading && <p role="status">در حال دریافت مشتریان...</p>}{!customers.isLoading && !customers.isError && Array.isArray(customers.data) && customers.data.length === 0 && <p>مشتری برای انتخاب موجود نیست.</p>}{(customers.isError || invalidCustomers) && <p className="text-destructive text-sm">دریافت مشتریان ناموفق بود. <button type="button" className="underline" onClick={() => customers.refetch()}>تلاش مجدد</button></p>}<Button type="button" variant="outline" onClick={getLocation} disabled={locating}><MapPin className="ml-2 h-4 w-4" />{locating ? "در حال دریافت موقعیت..." : "دریافت موقعیت فعلی مرورگر"}</Button>{location && <p className="text-xs text-emerald-400">موقعیت دریافت شد.</p>}<label className="block space-y-2 text-sm">یادداشت اولیه<Textarea value={notes} onChange={e => setNotes(e.target.value)} /></label>{!offlineDraft.online && <><p className="text-xs">بدون اتصال فقط شناسه مشتری را به‌صورت پیش‌نویس ذخیره کنید؛ یادداشت و GPS ذخیره نمی‌شوند.</p><Button type="button" disabled={!customerId || customers.isError || invalidCustomers || customers.isLoading || !offlineDraft.usable || !!offlineDraft.draft || offlineDraft.busy || !!notes.trim() || !!location || locating} onClick={async () => { if (await offlineDraft.save(Number(customerId))) closeStartDialog(); }}>ذخیره پیش‌نویس محلی</Button>{offlineDraft.error && <p role="alert" className="text-destructive">{offlineDraft.error}</p>}</>}
    {offlineDraft.online && !offlineDraft.onlineReady && <p className="text-xs">تا بررسی وضعیت پیش‌نویس محفوظ این حساب، ثبت آنلاین غیرفعال است.</p>}
    <Button type="submit" disabled={!canStartOnline(offlineDraft.online,offlineDraft.onlineReady,offlineDraft.draft,Number(customerId)) || customers.isError || invalidCustomers || customers.isLoading || create.isPending || offlineDraft.busy}>{create.isPending ? "در حال ثبت..." : "ثبت شروع ویزیت"}</Button></form></DialogContent></Dialog>
    <Dialog open={selected !== null} onOpenChange={value => { if (!value) setSelected(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>ثبت نتیجه و خروج</DialogTitle><DialogDescription>نتیجه ویزیت {selected?.customerName} را ثبت کنید.</DialogDescription></DialogHeader><form onSubmit={finish} className="space-y-4"><label className="block space-y-2 text-sm">نتیجه<select className={control} value={result ?? ""} onChange={e => setResult(e.target.value as VisitUpdateResult)} required><option value="">انتخاب نتیجه</option>{Object.entries(results).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="block space-y-2 text-sm">یادداشت مذاکره<Textarea value={outNotes} onChange={e => setOutNotes(e.target.value)} /></label><Button type="submit" disabled={!result || update.isPending}>{update.isPending ? "در حال ثبت..." : "ثبت نتیجه و خروج"}</Button></form></DialogContent></Dialog>
  </div>;
}
