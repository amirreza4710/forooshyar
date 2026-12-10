// قدم ۲ — صفحه سبد خرید، تمام‌عرض.
// دنباله فاز «کالاها» است، پس نشانگر مرحله ۱ را فعال نشان می‌دهد.
import { useLocation } from "wouter";
import { ShoppingCart, Plus, Minus, Trash2, RotateCcw, ArrowRight } from "lucide-react";
import { Money } from "@/components/Money";
import { useOrderDraft, useOrderTotals } from "../OrderDraftContext";
import { StickyOrderCTA } from "../StickyOrderCTA";
import { orderStepHref } from "../OrderStepper";
import { ProductThumb, StepShell, n } from "./shared";
import { cn } from "@/lib/utils";
import { vatRowLabel } from "@/lib/vat";

export default function CartStep() {
  const [, navigate] = useLocation();
  const { cart, visitId, updateQty, removeFromCart, clearCart, setBonus, submitError } =
    useOrderDraft();
  const { subtotal, vatAmount, total, totalItemsCount, orgVatRate } = useOrderTotals();

  return (
    <StepShell
      step={1}
      visitId={visitId}
      title="سبد خرید"
      subtitle={`${n(totalItemsCount)} قلم در سبد`}
    >
      {cart.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
          <ShoppingCart size={44} className="opacity-25" />
          <span className="text-sm">سبد خرید خالی است</span>
          <span className="text-xs text-muted-foreground/70">از کاتالوگ محصولات را اضافه کنید</span>
          <button
            type="button"
            onClick={() => navigate(orderStepHref(1, visitId))}
            className="mt-2 flex min-h-12 items-center gap-1.5 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
          >
            <ArrowRight size={16} aria-hidden />
            بازگشت به کاتالوگ
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => navigate(orderStepHref(1, visitId))}
            className="mb-3 flex min-h-12 items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            aria-label="بازگشت به کاتالوگ"
          >
            <ArrowRight size={14} aria-hidden />
            بازگشت به کاتالوگ
          </button>
          <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium text-foreground">اقلام سبد ({n(totalItemsCount)} قلم)</span>
            <button
              onClick={clearCart}
              className="flex min-h-12 items-center gap-1 text-muted-foreground hover:text-destructive transition-colors"
            >
              <RotateCcw size={13} />
              <span>خالی کردن</span>
            </button>
          </div>

          {submitError?.productId && (
            <p role="alert" className="mb-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {submitError.message}
            </p>
          )}

          <ul className="scroll-fade-b space-y-2.5">
            {cart.map((item) => {
              const highlighted = submitError?.productId === item.productId;
              return (
                <li
                  key={item.productId}
                  className={cn(
                    "rounded-2xl border border-border bg-card p-3 sm:p-4",
                    highlighted && "border-destructive ring-2 ring-destructive/40"
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0">
                      <ProductThumb
                        image={item.image}
                        name={item.productName}
                        className="h-full w-full"
                        iconSize="text-2xl"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold leading-snug text-foreground">
                        {item.productName}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        <Money value={item.price} />
                      </div>
                      {highlighted && (
                        <p className="mt-1 text-xs font-medium text-destructive">
                          موجودی این کالا کافی نیست — تعداد را کم کنید یا آن را حذف کنید.
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => removeFromCart(item.productId)}
                      className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                      aria-label={`حذف ${item.productName}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  <label className="mt-2.5 flex min-h-12 cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      aria-label={`اشانتیون ${item.productName}`}
                      checked={item.isBonus ?? false}
                      onChange={(e) => setBonus(item.productId, e.target.checked)}
                      className="h-5 w-5 accent-primary"
                    />
                    اشانتیون (رایگان)
                  </label>

                  <div className="mt-1 flex items-center justify-between border-t border-border/50 pt-2.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => updateQty(item.productId, -1)}
                        className="flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted active:scale-95 transition"
                        aria-label={`کاهش ${item.productName}`}
                      >
                        <Minus size={16} />
                      </button>
                      <span className="w-8 text-center text-sm font-bold font-mono">{item.qty}</span>
                      <button
                        onClick={() => updateQty(item.productId, 1)}
                        className="flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted active:scale-95 transition"
                        aria-label={`افزایش ${item.productName}`}
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                    <div className="text-sm font-bold text-foreground">
                      <Money value={item.isBonus ? 0 : item.price * item.qty} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-4 space-y-1.5 rounded-2xl border border-border bg-card p-4 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>جمع اقلام:</span>
              <span>
                <Money value={subtotal} />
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
              <span className="text-primary text-base">
                <Money value={total} />
              </span>
            </div>
          </div>
        </>
      )}

      <StickyOrderCTA
        label={`ادامه و انتخاب مشتری · ${n(totalItemsCount)} قلم`}
        amount={cart.length > 0 ? total : undefined}
        disabled={cart.length === 0}
        disabledReason="سبد خرید خالی است — اول از کاتالوگ کالا اضافه کنید"
        onClick={() => navigate(orderStepHref(2, visitId))}
      />
    </StepShell>
  );
}
