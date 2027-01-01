// قدم ۴ — تایید و ثبت نهایی سفارش.
// خلاصه حقایق شناخته‌شده است (Baymard: در قدم بازبینی هزینه یا فیلد تازه
// معرفی نمی‌شود)؛ خطای سرور inline نشان داده می‌شود و ردیف خاطی در سبد
// هایلایت می‌شود، نه فقط توست.
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import {
  CheckCircle,
  FileText,
  Printer,
  ChevronDown,
  ChevronUp,
  Pencil,
} from "lucide-react";
import { Money } from "@/components/Money";
import { CurrencyInput } from "@/components/CurrencyInput";
import { CustomerCreditWarning } from "@/components/CustomerCreditWarning";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useListCustomers,
  useCreateOrder,
  useGetActiveOrganization,
  getListTargetsQueryKey,
  getGetTargetsSummaryQueryKey,
  getListVisitsQueryKey,
  getGetVisitsSummaryQueryKey,
  getListOrdersQueryKey,
  getListProductsQueryKey,
  getListCustomersQueryKey,
  getGetVisitQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  useOrderDraft,
  useOrderTotals,
  useOrderVisit,
  parseStockErrorProductId,
} from "../OrderDraftContext";
import { StickyOrderCTA } from "../StickyOrderCTA";
import { orderStepHref } from "../OrderStepper";
import { StepShell, n } from "./shared";
import { vatRowLabel } from "@/lib/vat";
import { cn } from "@/lib/utils";

const PAYMENT_METHODS = [
  { value: "CASH", label: "نقدی" },
  { value: "CARD", label: "کارت" },
  { value: "CREDIT", label: "اعتباری" },
  { value: "CHEQUE", label: "چک" },
] as const;

export default function ReviewStep() {
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const draft = useOrderDraft();
  const {
    cart,
    customerId,
    discount,
    setDiscount,
    paymentMethod,
    setPaymentMethod,
    notes,
    setNotes,
    visitId,
    clearDraft,
    setSubmitError,
  } = draft;
  const { subtotal, discountAmount, invalidDiscount, vatAmount, total, totalItemsCount, orgVatRate } =
    useOrderTotals();
  const { visitRequested, connectedVisit } = useOrderVisit();
  const { data: activeOrg } = useGetActiveOrganization();

  const { data: customersRaw } = useListCustomers();
  const customers = Array.isArray(customersRaw) ? customersRaw : [];
  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) || null,
    [customers, customerId]
  );

  const [itemsOpen, setItemsOpen] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<{
    id: number;
    code?: string;
    total: number;
    customerName: string;
    vatRate?: number;
    vatAmount?: number;
  } | null>(null);
  const orderDialogOpenerRef = useRef<HTMLButtonElement | null>(null);
  const fallbackFocusRef = useRef<HTMLButtonElement>(null);

  function restoreFocus(opener: HTMLButtonElement | null) {
    if (opener?.isConnected && !opener.disabled) {
      opener.focus();
      if (document.activeElement === opener) return;
    }
    fallbackFocusRef.current?.focus();
  }

  // نگهبان‌ها: سبد خالی → کاتالوگ؛ بدون مشتری → انتخاب مشتری.
  // وقتی مودال موفقیت باز است نگهبان‌ها اجرا نمی‌شوند تا مودال دیده شود.
  useEffect(() => {
    if (!completedOrder && cart.length === 0) navigate(orderStepHref(1, visitId), { replace: true });
  }, [cart.length, completedOrder, navigate, visitId]);
  useEffect(() => {
    if (!completedOrder && cart.length > 0 && !customerId)
      navigate(orderStepHref(2, visitId), { replace: true });
  }, [cart.length, completedOrder, customerId, navigate, visitId]);

  const createOrder = useCreateOrder({
    mutation: {
      onSuccess(data: any) {
        setCompletedOrder({
          id: data.id,
          code: data.code,
          total: data.total || total,
          customerName: selectedCustomer?.name || "مشتری",
          vatRate: typeof data.vatRate === "number" ? data.vatRate : undefined,
          vatAmount: typeof data.vatAmount === "number" ? data.vatAmount : undefined,
        });
        clearDraft();
        if (visitId !== null) qc.invalidateQueries({ queryKey: getGetVisitQueryKey(visitId) });
        qc.invalidateQueries({ queryKey: getListTargetsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetTargetsSummaryQueryKey() });
        qc.invalidateQueries({ queryKey: getListVisitsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetVisitsSummaryQueryKey() });
        qc.invalidateQueries({ queryKey: getListCustomersQueryKey() });
        qc.invalidateQueries({ queryKey: getListOrdersQueryKey() });
        qc.invalidateQueries({ queryKey: getListProductsQueryKey() });
      },
      onError(err: any) {
        const msg =
          err?.response?.data?.error ||
          err?.message ||
          "لطفاً موجودی محصولات و اطلاعات را بررسی کنید.";
        // خطای موجودی: ردیف خاطی را برای هایلایت در قدم سبد نگه می‌داریم.
        setSubmitError({ message: msg, productId: parseStockErrorProductId(msg) ?? undefined });
        toast({
          title: "خطا در ثبت سفارش",
          description: msg,
          variant: "destructive",
        });
      },
    },
  });

  const submitDisabledReason = invalidDiscount
    ? "تخفیف نمی‌تواند بیشتر از جمع سفارش باشد"
    : !customerId
      ? "اول مشتری را انتخاب کنید"
      : cart.length === 0
        ? "سبد خرید خالی است"
        : visitRequested && !connectedVisit
          ? "ویزیت معتبر و باز برای همین مشتری لازم است"
          : undefined;

  function submitOrder() {
    if (submitDisabledReason) {
      toast({ title: submitDisabledReason, variant: "destructive" });
      return;
    }
    orderDialogOpenerRef.current =
      document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    createOrder.mutate({
      data: {
        customerId: customerId!,
        discount: discountAmount ?? 0,
        paymentMethod,
        notes: notes.trim() || null,
        ...(connectedVisit ? { visitId: connectedVisit } : {}),
        items: cart.map((c) => ({
          productId: c.productId,
          productName: c.productName,
          qty: c.qty,
          price: c.isBonus ? 0 : c.price,
          isBonus: c.isBonus ?? false,
        })),
      },
    });
  }

  return (
    <StepShell
      step={3}
      visitId={visitId}
      title="تایید و ثبت سفارش نهایی"
      subtitle="همه‌چیز را یک بار دیگر بررسی کنید — پس از ثبت، سفارش در لیست فاکتورها دیده می‌شود"
    >
      {/* مشتری */}
      <section className="mb-4 rounded-2xl border border-border bg-card p-4" aria-label="مشتری سفارش">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-muted-foreground">مشتری</h2>
            <p className="mt-1 truncate text-sm font-bold text-foreground">
              {selectedCustomer?.name ?? "—"}
            </p>
            {selectedCustomer?.phone && (
              <p className="mt-0.5 text-xs text-muted-foreground" dir="ltr">
                {selectedCustomer.phone}
              </p>
            )}
          </div>
          <button
            ref={fallbackFocusRef}
            type="button"
            onClick={() => navigate(orderStepHref(2, visitId))}
            className="flex min-h-12 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-medium text-primary hover:bg-primary/10"
          >
            <Pencil size={13} />
            تغییر مشتری
          </button>
        </div>
      </section>

      {/* خلاصه اقلام جمع‌شونده */}
      <section className="mb-4 rounded-2xl border border-border bg-card" aria-label="اقلام سفارش">
        <button
          type="button"
          onClick={() => setItemsOpen((o) => !o)}
          aria-expanded={itemsOpen}
          className="flex min-h-12 w-full items-center justify-between p-4 text-sm font-semibold text-foreground"
        >
          <span>
            اقلام سفارش ({n(totalItemsCount)} قلم) · <Money value={subtotal} />
          </span>
          {itemsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        {itemsOpen && (
          <ul className="space-y-2 border-t border-border/50 p-4 pt-3">
            {cart.map((c) => (
              <li key={c.productId} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate text-foreground">
                  {c.productName}
                  <span className="text-muted-foreground"> × {n(c.qty)}</span>
                  {c.isBonus && (
                    <span className="mr-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600">
                      اشانتیون
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-semibold">
                  <Money value={c.isBonus ? 0 : c.price * c.qty} />
                </span>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => navigate(orderStepHref(1, visitId))}
                className="mt-1 flex min-h-12 items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                ویرایش اقلام در کاتالوگ
              </button>
            </li>
          </ul>
        )}
      </section>

      {/* تخفیف + روش پرداخت + یادداشت */}
      <section className="mb-4 space-y-4 rounded-2xl border border-border bg-card p-4" aria-label="جزئیات پرداخت">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground">
            تخفیف سفارش
            <CurrencyInput aria-label="تخفیف سفارش" value={discount} onChange={setDiscount} />
          </label>
          {discountAmount !== null && discountAmount > subtotal && (
            <p role="alert" className="mt-1.5 text-sm text-destructive">
              تخفیف نمی‌تواند بیشتر از جمع سفارش باشد.
            </p>
          )}
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-foreground" id="payment-method-label">
            روش پرداخت سفارش
          </span>
          <div
            role="radiogroup"
            aria-labelledby="payment-method-label"
            className="grid grid-cols-4 gap-2"
          >
            {PAYMENT_METHODS.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={paymentMethod === m.value}
                onClick={() => setPaymentMethod(m.value)}
                className={cn(
                  "min-h-12 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors",
                  paymentMethod === m.value
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-muted-foreground hover:text-foreground hover:border-primary/40"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground">
            یادداشت سفارش
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              aria-label="یادداشت سفارش"
              className="mt-1.5 w-full min-h-12 rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </label>
        </div>

        {(paymentMethod === "CREDIT" || paymentMethod === "CHEQUE") && (
          <CustomerCreditWarning
            customer={selectedCustomer}
            amount={invalidDiscount ? null : total}
            label="مبلغ سفارش"
          />
        )}
      </section>

      {/* بلوک مبالغ */}
      <section className="mb-4 space-y-1.5 rounded-2xl border border-border bg-card p-4 text-xs" aria-label="مبالغ سفارش">
        <div className="flex justify-between text-muted-foreground">
          <span>جمع اقلام:</span>
          <span>
            <Money value={subtotal} />
          </span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>تخفیف:</span>
          <span>
            <Money value={discountAmount ?? 0} />
          </span>
        </div>
        {vatAmount > 0 && (
          <div className="flex justify-between text-muted-foreground">
            <span>{vatRowLabel(orgVatRate)}:</span>
            <span>
              <Money value={vatAmount} />
            </span>
          </div>
        )}
        <div className="flex justify-between border-t border-border/40 pt-2 text-sm font-bold text-foreground">
          <span>مبلغ کل سفارش:</span>
          <span className="text-base text-primary">
            <Money value={total} />
          </span>
        </div>
      </section>

      {draft.submitError && (
        <div role="alert" className="mb-4 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          <p className="font-semibold">ثبت سفارش ناموفق بود</p>
          <p className="mt-1">{draft.submitError.message}</p>
          {draft.submitError.productId && (
            <button
              type="button"
              onClick={() => navigate("/new-order/cart" + (visitId !== null ? `?visitId=${visitId}` : ""))}
              className="mt-2 flex min-h-12 items-center font-medium underline"
            >
              مشاهده ردیف خاطی در سبد خرید ←
            </button>
          )}
        </div>
      )}

      <StickyOrderCTA
        label="تایید و ثبت سفارش نهایی"
        amount={total}
        disabled={!!submitDisabledReason}
        disabledReason={submitDisabledReason}
        isPending={createOrder.isPending}
        pendingLabel="در حال ثبت سفارش..."
        onClick={submitOrder}
      />

      {/* ── مودال موفقیت ── */}
      <Dialog
        open={completedOrder !== null}
        onOpenChange={(open) => {
          if (!open) setCompletedOrder(null);
        }}
      >
        <DialogContent
          dir="rtl"
          className="sm:max-w-md rounded-2xl text-center"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus(orderDialogOpenerRef.current);
            orderDialogOpenerRef.current = null;
          }}
        >
          {completedOrder && (
            <>
              <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto ring-8 ring-emerald-500/5">
                <CheckCircle size={36} aria-hidden="true" />
              </div>
              <DialogHeader className="sm:text-center">
                <DialogTitle className="text-lg font-bold text-foreground">
                  سفارش با موفقیت ثبت شد
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  سفارش برای مشتری «{completedOrder.customerName}» با موفقیت در سیستم ثبت گردید.
                </DialogDescription>
              </DialogHeader>
              <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60 text-xs space-y-2 text-right">
                {completedOrder.code && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">شماره پیگیری / کد:</span>
                    <span className="font-mono font-bold text-primary">{completedOrder.code}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">مشتری:</span>
                  <span className="font-semibold text-foreground">{completedOrder.customerName}</span>
                </div>
                {(completedOrder.vatAmount ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{vatRowLabel(completedOrder.vatRate)}:</span>
                    <span className="font-semibold text-foreground">
                      <Money value={completedOrder.vatAmount ?? 0} />
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-border/40 pt-1.5">
                  <span className="text-muted-foreground">مبلغ کل سفارش:</span>
                  <span className="font-bold text-sm text-foreground">
                    <Money value={completedOrder.total} />
                  </span>
                </div>
              </div>
              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => navigate(`/orders/${completedOrder.id}/invoice`)}
                  className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-xs font-semibold text-primary-foreground shadow transition hover:opacity-90"
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>چاپ فاکتور</span>
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCompletedOrder(null);
                      navigate("/new-order", { replace: true });
                    }}
                    className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-border py-2.5 text-xs font-semibold text-foreground hover:bg-muted/40 transition"
                  >
                    ثبت سفارش جدید دیگر
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/orders")}
                    className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border py-2.5 text-xs font-semibold text-foreground hover:bg-muted/40 transition"
                  >
                    <FileText size={14} aria-hidden="true" />
                    <span>مشاهده در لیست سفارشات</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </StepShell>
  );
}
