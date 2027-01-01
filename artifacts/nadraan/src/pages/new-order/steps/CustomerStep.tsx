// قدم ۳ — صفحه انتخاب مشتری یا تعریف مشتری جدید.
// اگر سبد خالی باشد، این قدم معنا ندارد و به کاتالوگ برمی‌گردیم.
// در حالت قفل ویزیت، مشتری قابل تغییر نیست و فقط کارت قفل‌شده دیده می‌شود.
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Search, User, Phone, MapPin, UserPlus, X, Check } from "lucide-react";
import { Money } from "@/components/Money";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useListCustomers, useCreateCustomer, getListCustomersQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useOrderDraft, useOrderVisit } from "../OrderDraftContext";
import { StickyOrderCTA } from "../StickyOrderCTA";
import { orderStepHref } from "../OrderStepper";
import { StepShell } from "./shared";
import { cn } from "@/lib/utils";

export default function CustomerStep() {
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { cart, customerId, setCustomerId, visitId } = useOrderDraft();
  const { visitRequested, connectedVisit, visit } = useOrderVisit();

  const { data: customersRaw, isLoading: customersLoading, isError: customersError, refetch: retryCustomers } = useListCustomers();

  const invalidCustomers =
    customersError ||
    (customersRaw !== undefined &&
      (!Array.isArray(customersRaw) ||
        customersRaw.some(
          (c) =>
            !c ||
            !Number.isSafeInteger(c.id) ||
            c.id <= 0 ||
            typeof c.name !== "string" ||
            [c.phone, c.code].some((value) => value != null && typeof value !== "string") ||
            [c.creditLimit, c.balance].some(
              (value) => value != null && (typeof value !== "number" || !Number.isFinite(value))
            )
        )));
  const customers = !invalidCustomers && Array.isArray(customersRaw) ? customersRaw : [];

  const [customerSearch, setCustomerSearch] = useState("");
  const [newCustModal, setNewCustModal] = useState(false);
  const [newCustForm, setNewCustForm] = useState({ name: "", phone: "", address: "" });
  const [newCustError, setNewCustError] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const newCustOpenerRef = useRef<HTMLButtonElement | null>(null);

  function openNewCustomerModal(opener: HTMLButtonElement | null) {
    newCustOpenerRef.current = opener;
    setNewCustForm({ name: "", phone: "", address: "" });
    setNewCustError("");
    setNewCustModal(true);
  }

  function closeNewCustomerModal() {
    if (createCustomer.isPending) return;
    setNewCustModal(false);
    setNewCustError("");
  }

  function restoreFocus(opener: HTMLButtonElement | null) {
    if (opener?.isConnected && !opener.disabled) {
      opener.focus();
      if (document.activeElement === opener) return;
    }
    searchInputRef.current?.focus();
  }

  // سبد خالی → این قدم معنا ندارد.
  useEffect(() => {
    if (cart.length === 0) navigate(orderStepHref(1, visitId), { replace: true });
  }, [cart.length, navigate, visitId]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) || null,
    [customers, customerId]
  );

  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return customers;
    const q = customerSearch.toLowerCase();
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.includes(q)) ||
        (c.code && c.code.toLowerCase().includes(q))
    );
  }, [customers, customerSearch]);

  const createCustomer = useCreateCustomer({
    mutation: {
      onSuccess(data: any) {
        toast({ title: "✅ مشتری جدید با موفقیت ثبت شد" });
        qc.invalidateQueries({ queryKey: getListCustomersQueryKey() });
        setCustomerId(data.id);
        setNewCustModal(false);
        setNewCustForm({ name: "", phone: "", address: "" });
        setNewCustError("");
      },
      onError(err: any) {
        const msg = err?.response?.data?.error || err?.message || "خطا در ثبت مشتری";
        setNewCustError(msg);
        toast({ title: "خطا در ثبت مشتری", description: msg, variant: "destructive" });
      },
    },
  });

  function submitQuickCustomer() {
    if (!newCustForm.name.trim()) {
      setNewCustError("نام مشتری الزامی است");
      return;
    }
    if (!newCustForm.phone.trim()) {
      setNewCustError("شماره تماس الزامی است");
      return;
    }
    setNewCustError("");
    createCustomer.mutate({
      data: {
        name: newCustForm.name.trim(),
        phone: newCustForm.phone.trim(),
        address: newCustForm.address.trim() || undefined,
      },
    });
  }

  const locked = visitRequested && connectedVisit !== undefined;
  const goToReview = () => navigate(orderStepHref(3, visitId));

  return (
    <StepShell
      step={2}
      visitId={visitId}
      title="انتخاب مشتری"
      subtitle="مشتری سفارش را انتخاب کنید یا مشتری جدید تعریف کنید"
    >
      {visitRequested && (
        <div className="mb-4 rounded-xl border border-border bg-card p-3 text-sm">
          {visit.isLoading ? (
            "در حال بررسی ویزیت..."
          ) : connectedVisit ? (
            `متصل به ویزیت ${visit.data?.code}`
          ) : (
            <p role="alert">
              ویزیت نامعتبر، بسته، دارای سفارش یا متعلق به مشتری دیگری است.{" "}
              {visit.isError && <button onClick={() => visit.refetch()}>تلاش مجدد</button>}
            </p>
          )}
        </div>
      )}
      {invalidCustomers && (
        <p role="alert" className="mb-4 text-destructive">
          دریافت مشتریان ناموفق بود. <button onClick={() => retryCustomers()}>تلاش مجدد</button>
        </p>
      )}

      {selectedCustomer && (
        <div
          className={cn(
            "mb-4 rounded-2xl border p-4",
            locked ? "border-primary/30 bg-primary/5" : "border-primary/30 bg-primary/5"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm text-foreground truncate">{selectedCustomer.name}</span>
                {selectedCustomer.code && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                    {selectedCustomer.code}
                  </span>
                )}
                {locked && (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                    متصل به ویزیت {visit.data?.code}
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground" dir="ltr">
                <Phone size={11} />
                <span>{selectedCustomer.phone}</span>
              </div>
              {selectedCustomer.address && (
                <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                  <MapPin size={11} className="shrink-0" />
                  <span className="truncate">{selectedCustomer.address}</span>
                </div>
              )}
              <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                <p>
                  سقف اعتبار:{" "}
                  {selectedCustomer.creditLimit === undefined
                    ? "دریافت نشده"
                    : <Money value={selectedCustomer.creditLimit} />}
                </p>
                <p>
                  مانده بدهی:{" "}
                  {selectedCustomer.balance === undefined
                    ? "دریافت نشده"
                    : <Money value={selectedCustomer.balance} />}
                </p>
                <p>پذیرش نهایی اعتبار توسط سرور انجام می‌شود.</p>
              </div>
            </div>
            {!locked && (
              <button
                onClick={() => setCustomerId(null)}
                className="flex min-h-12 min-w-12 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                title="تغییر مشتری"
                aria-label="تغییر مشتری"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>
      )}

      {!locked && (
        <>
          <div className="mb-3 flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <User size={13} className="text-primary" />
              <span>{selectedCustomer ? "تغییر مشتری" : "انتخاب مشتری"}</span>
            </label>
            <button
              type="button"
              onClick={(e) => openNewCustomerModal(e.currentTarget)}
              className="flex min-h-12 items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <UserPlus size={13} />
              <span>+ مشتری جدید</span>
            </button>
          </div>

          <div className="relative mb-3">
            <Search
              size={14}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={
                customersLoading ? "در حال بارگذاری مشتریان..." : "جستجوی نام، تلفن یا کد مشتری..."
              }
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              aria-label="جستجوی مشتری"
              className="w-full min-h-12 rounded-xl border border-input bg-background py-2 pr-8 pl-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {customersLoading ? (
            <div className="py-12 text-center text-xs text-muted-foreground" role="status">
              در حال بارگذاری مشتریان...
            </div>
          ) : filteredCustomers.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              مشتری یافت نشد.
              <button
                type="button"
                onClick={(e) => openNewCustomerModal(e.currentTarget)}
                className="mx-auto mt-1 block min-h-12 font-medium text-primary hover:underline"
              >
                افزودن این مشتری ←
              </button>
            </div>
          ) : (
            <ul className="scroll-fade-b space-y-2">
              {filteredCustomers.map((c) => {
                const selected = c.id === customerId;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setCustomerId(c.id)}
                      aria-pressed={selected}
                      className={cn(
                        "flex w-full min-h-12 items-center justify-between gap-2 rounded-2xl border p-3 text-right transition-colors",
                        selected
                          ? "border-primary bg-primary/[0.03] ring-1 ring-primary"
                          : "border-border bg-card hover:border-primary/40"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-foreground">{c.name}</div>
                        <div className="mt-0.5 truncate text-xs text-muted-foreground" dir="ltr">
                          {c.phone}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          سقف اعتبار:{" "}
                          {c.creditLimit === undefined ? "—" : <Money value={c.creditLimit} />} · مانده:{" "}
                          {c.balance === undefined ? "—" : <Money value={c.balance} />}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {c.code && (
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {c.code}
                          </span>
                        )}
                        {selected && (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check size={13} strokeWidth={3} />
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <StickyOrderCTA
        label="ادامه به تایید سفارش"
        disabled={!customerId}
        disabledReason={
          visitRequested && !connectedVisit
            ? "ویزیت معتبر و باز برای همین مشتری لازم است"
            : "اول مشتری را انتخاب کنید"
        }
        onClick={goToReview}
      />

      {/* ── مودال مشتری جدید ── */}
      <Dialog
        open={newCustModal}
        onOpenChange={(open) => {
          if (!open) closeNewCustomerModal();
        }}
      >
        <DialogContent
          dir="rtl"
          className="sm:max-w-sm rounded-2xl"
          onEscapeKeyDown={(event) => {
            if (createCustomer.isPending) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus(newCustOpenerRef.current);
            newCustOpenerRef.current = null;
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
              <UserPlus size={16} className="text-primary" aria-hidden="true" />
              <span>افزودن مشتری جدید</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              مشخصات مشتری جدید را برای ثبت و انتخاب در سفارش وارد کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                نام مشتری / فروشگاه *
              </label>
              <input
                type="text"
                value={newCustForm.name}
                onChange={(e) => {
                  setNewCustForm((f) => ({ ...f, name: e.target.value }));
                  setNewCustError("");
                }}
                placeholder="مثال: سوپرمارکت بهار"
                className="w-full min-h-12 rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                شماره تماس / موبایل *
              </label>
              <input
                type="text"
                dir="ltr"
                value={newCustForm.phone}
                onChange={(e) => {
                  setNewCustForm((f) => ({ ...f, phone: e.target.value }));
                  setNewCustError("");
                }}
                placeholder="09123456789"
                className="w-full min-h-12 rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                آدرس (اختیاری)
              </label>
              <textarea
                rows={2}
                value={newCustForm.address}
                onChange={(e) => setNewCustForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="تهران، خیابان ولیعصر..."
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            {newCustError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/20 bg-destructive/10 p-2.5 text-xs text-destructive"
              >
                {newCustError}
              </div>
            )}
            <div className="flex gap-2 pt-2 justify-end">
              <button
                type="button"
                onClick={closeNewCustomerModal}
                disabled={createCustomer.isPending}
                className="min-h-12 rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground hover:bg-muted/20 disabled:opacity-50"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={submitQuickCustomer}
                disabled={createCustomer.isPending}
                className="min-h-12 rounded-lg bg-primary px-4 py-2 text-sm text-white hover:opacity-90 disabled:opacity-60"
              >
                {createCustomer.isPending ? "در حال ثبت..." : "ثبت و انتخاب مشتری"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </StepShell>
  );
}
