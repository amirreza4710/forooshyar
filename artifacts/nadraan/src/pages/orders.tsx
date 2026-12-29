import { OrderDetail } from "@/components/OrderDetail";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useState, useMemo, useCallback } from "react";
import { Link } from "wouter";
import { useAuth } from "@/lib/auth-context";
import { canAccessRoute, canManageAnyOrder, isSalesRepRole } from "@/lib/permissions";
import {
  useListOrders,
  useUpdateOrder,
  getListOrdersQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  Search,
  ChevronUp,
  ChevronDown,
  ClipboardList,
  Download,
  Calendar,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { exportCSV, todayStr } from "@/lib/csv";
import { Money } from "@/components/Money";
import { JalaliDateInput } from "@/components/JalaliDateInput";
import { displayCode } from "@/lib/display-code";
import type { Order, OrderUpdateStatus } from "@workspace/api-client-react";

function n(v: number) {
  return v.toLocaleString("fa-IR");
}
function formatDate(d: string) {
  try {
    return new Date(d).toLocaleDateString("fa-IR");
  } catch {
    return d;
  }
}

const STATUSES = ["در انتظار", "تایید شده", "تکمیل شده", "لغو شده"];
const PAGE_SIZE = 25;

const STATUS_STYLE: Record<string, string> = {
  "در انتظار": "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
  "تایید شده": "bg-blue-500/10  text-blue-400  border-blue-500/20",
  "تکمیل شده": "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  "لغو شده": "bg-red-500/10   text-red-400   border-red-500/20",
};

type SortKey = "createdAt" | "total" | "status" | "customerName";
type SortDir = "asc" | "desc";

function SortIcon({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (sortKey !== col) return <ChevronUp size={12} className="opacity-20" aria-hidden="true" />;
  return sortDir === "asc" ? <ChevronUp size={12} className="text-primary" aria-hidden="true" /> : <ChevronDown size={12} className="text-primary" aria-hidden="true" />;
}

function Th({ label, col, sortKey, sortDir, onSort, className = "" }: { label: string; col?: SortKey; sortKey?: SortKey; sortDir?: SortDir; onSort?: (key: SortKey) => void; className?: string }) {
  return (
    <th
      aria-sort={col ? (sortKey === col ? (sortDir === "asc" ? "ascending" : "descending") : "none") : undefined}
      className={`text-right px-3 sm:px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap select-none ${className}`}
    >
      {col && onSort && sortKey && sortDir ? (
        <button type="button" onClick={() => onSort(col)} className="inline-flex items-center gap-1 cursor-pointer hover:text-foreground rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          {label}
          <SortIcon col={col} sortKey={sortKey} sortDir={sortDir} />
        </button>
      ) : (
        <span className="inline-flex items-center gap-1">{label}</span>
      )}
    </th>
  );
}

function Skeleton({ className }: { className: string }) {
  return (
    <div className={`animate-pulse bg-muted/50 rounded-lg ${className}`} />
  );
}

export default function OrdersPage() {
  const { user } = useAuth();
  const canBulkManage = canManageAnyOrder(user?.role);
  const isRep = isSalesRepRole(user?.role);
  const { data: ordersRaw, isLoading } = useListOrders();
  const [detailId, setDetailId] = useState<number | null>(() => { const raw = new URLSearchParams(window.location.search).get("orderId"); const id = Number(raw); return raw && /^[1-9][0-9]*$/.test(raw) && Number.isSafeInteger(id) ? id : null; });
  const qc = useQueryClient();
  const { toast } = useToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("همه");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkStatus, setBulkStatus] = useState(STATUSES[0]);

  const orders: Order[] = useMemo(
    () => (Array.isArray(ordersRaw) ? ordersRaw : []),
    [ordersRaw],
  );

  const updateOrder = useUpdateOrder({
    mutation: {
      onSuccess() {
        toast({ title: "✅ وضعیت بروز شد" });
        qc.invalidateQueries({ queryKey: getListOrdersQueryKey() });
      },
      onError() {
        toast({ title: "خطا در بروزرسانی", variant: "destructive" });
      },
    },
  });

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== "همه" && o.status !== statusFilter) return false;
      const q = search.toLowerCase();
      if (
        q &&
        !(
          (o.code ?? "").toLowerCase().includes(q) ||
          (o.customerName ?? "").toLowerCase().includes(q) ||
          (o.repName ?? "").toLowerCase().includes(q)
        )
      )
        return false;
      if (dateFrom) {
        const od = new Date(o.createdAt ?? "");
        if (isNaN(od.getTime())) return false;
        if (od < new Date(dateFrom)) return false;
      }
      if (dateTo) {
        const od = new Date(o.createdAt ?? "");
        if (isNaN(od.getTime())) return false;
        const to = new Date(dateTo);
        to.setHours(23, 59, 59, 999);
        if (od > to) return false;
      }
      return true;
    });
  }, [orders, search, statusFilter, dateFrom, dateTo]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "createdAt")
        cmp =
          new Date(a.createdAt ?? "").getTime() -
          new Date(b.createdAt ?? "").getTime();
      else if (sortKey === "total") cmp = (a.total ?? 0) - (b.total ?? 0);
      else if (sortKey === "status")
        cmp = (a.status ?? "").localeCompare(b.status ?? "", "fa");
      else if (sortKey === "customerName")
        cmp = (a.customerName ?? "").localeCompare(b.customerName ?? "", "fa");
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const paginated = useMemo(
    () => sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [sorted, page],
  );

  const resetPage = () => setPage(1);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("desc");
    }
    resetPage();
  }

  const allPageSelected =
    paginated.length > 0 && paginated.every((o) => selected.has(o.id));
  const somePageSelected =
    paginated.some((o) => selected.has(o.id)) && !allPageSelected;
  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) paginated.forEach((o) => next.delete(o.id));
      else paginated.forEach((o) => next.add(o.id));
      return next;
    });
  }
  function toggleOne(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  const applyBulkStatus = useCallback(async () => {
    const ids = Array.from(selected);
    await Promise.all(ids.map(id => updateOrder.mutateAsync({ id, data: { status: bulkStatus as OrderUpdateStatus } })));
    toast({ title: `✅ وضعیت ${n(ids.length)} سفارش تغییر کرد` });
    setSelected(new Set());
  }, [selected, bulkStatus, updateOrder, toast]);

  function handleExport() {
    const headers = [
      "کد سفارش",
      "مشتری",
      "نماینده",
      "مبلغ (ریال)",
      "تاریخ",
      "وضعیت",
    ];
    const rows = sorted.map((o) => [
      [
        o.code ?? "",
        o.customerName ?? "",
        o.repName ?? "",
        String(o.total ?? 0),
        formatDate(o.createdAt ?? ""),
        o.status ?? "",
      ],
    ]);
    exportCSV(`سفارشات-${todayStr()}.csv`, headers, rows);
    toast({ title: "✅ فایل CSV دانلود شد" });
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("همه");
    setDateFrom("");
    setDateTo("");
    resetPage();
    setSelected(new Set());
  }

  const hasActiveFilter =
    search || statusFilter !== "همه" || dateFrom || dateTo;

  return (
    <div className="p-4 sm:p-6 pb-[calc(12rem+env(safe-area-inset-bottom))] lg:pb-6 max-lg:[&_button]:min-h-12 max-lg:[&_button]:min-w-12 max-lg:[&_input]:min-h-12 max-lg:[&_select]:min-h-12">
      {canAccessRoute(user?.role, "/new-order") && <div className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 border-y bg-background/95 backdrop-blur-sm p-2 lg:hidden print:hidden">
        <Link href="/new-order" className="flex min-h-12 min-w-12 items-center justify-center rounded-lg bg-primary px-4 font-semibold text-primary-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">ثبت سفارش جدید</Link>
      </div>}
      <Dialog open={detailId !== null} onOpenChange={open => { if (!open) setDetailId(null); }}><DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>جزئیات سفارش</DialogTitle><DialogDescription>اطلاعات دریافت‌شده از سفارش ثبت‌شده</DialogDescription></DialogHeader>{detailId !== null && <OrderDetail id={detailId} />}</DialogContent></Dialog>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-base sm:text-lg font-bold">لیست سفارشات</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {`${n(sorted.length)} سفارش`}
          </p>
        </div>
        <button
          onClick={handleExport}
          className="flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-lg border border-border text-sm text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-muted/20 transition-all min-h-[40px]"
        >
          <Download size={14} aria-hidden />
          <span className="hidden sm:inline">خروجی CSV</span>
        </button>
      </div>

      {/* ── Filters ── */}
      <div className="space-y-2.5 mb-4">
        {/* Row 1: Search + Status */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative w-full sm:max-w-xs">
            <Search
              size={14}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            />
            <input
              type="search"
              placeholder="کد، مشتری یا نماینده..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                resetPage();
              }}
              className="w-full pr-8 pl-3 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
            />
          </div>
          <div
            className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none"
            role="group"
            aria-label="فیلتر وضعیت"
          >
            {["همه", ...STATUSES].map((s) => (
              <button
                key={s}
                onClick={() => {
                  setStatusFilter(s);
                  resetPage();
                }}
                className={[
                  "px-3 py-2 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-all min-h-[38px]",
                  statusFilter === s
                    ? "bg-primary text-white border-primary shadow-sm"
                    : "border-border text-muted-foreground hover:border-primary/40",
                ].join(" ")}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Date range */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 p-2.5 rounded-lg border border-border bg-background text-xs text-muted-foreground focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary transition">
            <Calendar size={13} className="shrink-0" aria-hidden="true" />
            <span>از:</span>
            <JalaliDateInput
              aria-label="از تاریخ"
              value={dateFrom}
              onChange={(iso) => {
                setDateFrom(iso);
                resetPage();
              }}
              className="bg-transparent focus:outline-none text-foreground cursor-pointer"
            />
          </div>
          <span className="text-muted-foreground text-xs">تا:</span>
          <div className="flex items-center gap-2 p-2.5 rounded-lg border border-border bg-background text-xs text-muted-foreground focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary transition">
            <JalaliDateInput
              aria-label="تا تاریخ"
              value={dateTo}
              onChange={(iso) => {
                setDateTo(iso);
                resetPage();
              }}
              className="bg-transparent focus:outline-none text-foreground cursor-pointer"
            />
          </div>
          {hasActiveFilter && (
            <button
              onClick={clearFilters}
              className="text-xs text-destructive hover:underline px-2 py-1"
            >
              پاک کردن فیلترها
            </button>
          )}
        </div>
      </div>

      {/* ── Bulk Action Bar ── */}
      {canBulkManage && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 mb-3 p-3 rounded-xl border border-primary/30 bg-primary/5">
          <span className="text-sm font-medium text-primary">
            {`${n(selected.size)} سفارش انتخاب شد`}
          </span>
          <div className="flex items-center gap-2 mr-auto">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30 min-h-[34px]"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              onClick={applyBulkStatus}
              disabled={updateOrder.isPending}
              className="px-3 py-1.5 text-xs rounded-lg bg-primary text-white hover:opacity-90 disabled:opacity-60 transition font-medium min-h-[34px]"
            >
              {updateOrder.isPending ? "در حال اعمال..." : "اعمال"}
            </button>
            <button
              onClick={() => setSelected(new Set())}
              className="text-xs text-muted-foreground hover:text-foreground px-2 min-h-[34px]"
            >
              انصراف
            </button>
          </div>
        </div>
      )}

      {/* ── Table ── */}
      <div className="bg-card border border-card-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[680px]">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-border bg-muted/50 backdrop-blur-sm">
                {canBulkManage && (
                  <th className="pr-4 pl-2 py-3 w-10">
                    <div className="flex items-center justify-center">
                      <Checkbox
                        checked={
                          allPageSelected
                            ? true
                            : somePageSelected
                              ? "indeterminate"
                              : false
                        }
                        onCheckedChange={toggleAll}
                        aria-label="انتخاب همه"
                      />
                    </div>
                  </th>
                )}
                <Th label="کد سفارش" />
                <Th label="مشتری" col="customerName" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <Th label="نماینده" />
                <Th label="مبلغ (ریال)" col="total" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <Th label="تاریخ" col="createdAt" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <Th label="وضعیت" col="status" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={canBulkManage ? 7 : 6} className="p-4">
                    <div className="space-y-2">
                      {Array.from({ length: 8 }).map((_, i) => (
                        <Skeleton key={i} className="h-11" />
                      ))}
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((o) => {
                  const canRepCancelOwnPending =
                    isRep && o.userId === user?.id && (o.status ?? "در انتظار") === "در انتظار";
                  const rowStatusOptions = canBulkManage
                    ? STATUSES
                    : ["در انتظار", "لغو شده"];
                  return (
                    <tr
                      key={o.id}
                      className={`border-b border-border/50 hover:bg-muted/20 transition-colors ${selected.has(o.id) ? "bg-primary/5" : ""}`}
                    >
                      {canBulkManage && (
                        <td className="pr-4 pl-2 py-3">
                          <Checkbox
                            checked={selected.has(o.id)}
                            onCheckedChange={() => toggleOne(o.id)}
                            aria-label={`انتخاب سفارش ${o.code}`}
                          />
                        </td>
                      )}
                      <td className="px-3 sm:px-4 py-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                        <button className="text-primary underline" onClick={() => setDetailId(o.id)} aria-label={`جزئیات سفارش ${displayCode(o.code, o.id)}`}>{displayCode(o.code, o.id)}</button>
                      </td>
                      <td className="px-3 sm:px-4 py-3 font-medium text-sm whitespace-nowrap">
                        {o.customerName}
                      </td>
                      <td className="px-3 sm:px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {o.repName}
                      </td>
                      <td className="px-3 sm:px-4 py-3 font-bold text-sm whitespace-nowrap tabular-nums">
                        <Money value={o.total ?? 0} />
                      </td>
                      <td className="px-3 sm:px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(o.createdAt ?? "")}
                      </td>
                      <td className="px-3 sm:px-4 py-3 whitespace-nowrap">
                        {canBulkManage || canRepCancelOwnPending ? (
                          <select
                            value={o.status ?? "در انتظار"}
                            onChange={(e) =>
                              updateOrder.mutate({
                                id: o.id,
                                data: {
                                  status: e.target.value as OrderUpdateStatus,
                                },
                              })
                            }
                            className={`text-xs px-2.5 py-1.5 rounded-full border font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 cursor-pointer transition-colors min-h-[32px] ${STATUS_STYLE[o.status ?? "در انتظار"] ?? "bg-muted text-muted-foreground border-border"}`}
                            aria-label={`وضعیت سفارش ${o.code}`}
                          >
                            {rowStatusOptions.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`inline-block text-xs px-2.5 py-1 rounded-full border font-medium ${STATUS_STYLE[o.status ?? "در انتظار"] ?? "bg-muted text-muted-foreground border-border"}`}
                          >
                            {o.status ?? "در انتظار"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer: summary + pagination */}
        {!isLoading && sorted.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border bg-muted/20">
            <div className="text-xs text-muted-foreground">
              <span className="font-bold tabular-nums text-foreground">
                <Money value={sorted.reduce((s, o) => s + (o.total ?? 0), 0)} />
              </span>
              <span>{` · ${n(sorted.length)} سفارش`}</span>
            </div>
            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted/30 disabled:opacity-40 transition min-w-[30px] min-h-[30px] flex items-center justify-center"
                  aria-label="صفحه قبل"
                >
                  <ChevronRight size={14} />
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const p =
                    totalPages <= 5
                      ? i + 1
                      : page <= 3
                        ? i + 1
                        : page >= totalPages - 2
                          ? totalPages - 4 + i
                          : page - 2 + i;
                  return (
                    <button
                      key={p}
                      onClick={() => setPage(p)}
                      className={`text-xs min-w-[30px] min-h-[30px] rounded-lg border transition ${p === page ? "bg-primary text-white border-primary" : "border-border text-muted-foreground hover:bg-muted/30"}`}
                    >
                      {n(p)}
                    </button>
                  );
                })}
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted/30 disabled:opacity-40 transition min-w-[30px] min-h-[30px] flex items-center justify-center"
                  aria-label="صفحه بعد"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="text-xs text-muted-foreground mr-1">
                  {n(page)} / {n(totalPages)}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
