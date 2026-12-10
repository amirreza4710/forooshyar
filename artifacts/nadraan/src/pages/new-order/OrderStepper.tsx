// نشانگر پیشرفت ۳ مرحله‌ای جریان سفارش (Baymard: نشانگر باید ۱:۱ با فرآیند
// واقعی مطابقت داشته باشد و مرحله‌های گذشته قابل‌کلیک باشند تا کاربر برای
// اصلاح به عقب برگردد؛ مرحله‌های آینده قابل‌کلیک نیستند).
// صفحه سبد خرید دنباله فاز «کالاها» است، پس در آن مرحله ۱ فعال نشان داده می‌شود.
import { useLocation } from "wouter";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const ORDER_STEPS = [
  { id: 1, label: "کالاها", href: "/new-order" },
  { id: 2, label: "مشتری", href: "/new-order/customer" },
  { id: 3, label: "تایید", href: "/new-order/review" },
] as const;

export function orderStepHref(step: number, visitId: number | null): string {
  const base = ORDER_STEPS.find((s) => s.id === step)?.href ?? "/new-order";
  return visitId !== null ? `${base}?visitId=${visitId}` : base;
}

/** مسیر صفحه سبد خرید — دنباله فاز «کالاها» (در نشانگر، مرحله ۱). */
export function cartHref(visitId: number | null): string {
  return visitId !== null ? `/new-order/cart?visitId=${visitId}` : "/new-order/cart";
}

export function OrderStepper({
  current,
  visitId,
}: {
  current: 1 | 2 | 3;
  visitId: number | null;
}) {
  const [, navigate] = useLocation();
  return (
    <nav aria-label="مراحل ثبت سفارش" className="w-full">
      <p className="sr-only">
        مرحله {current.toLocaleString("fa-IR")} از ۳: {ORDER_STEPS[current - 1].label}
      </p>
      <ol className="flex items-center gap-1 sm:gap-2">
        {ORDER_STEPS.map((step, i) => {
          const state = step.id < current ? "done" : step.id === current ? "current" : "todo";
          const circle = (
            <span
              className={cn(
                "flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border-2 text-xs sm:text-sm font-bold transition-colors",
                state === "current" &&
                  "border-primary bg-primary text-primary-foreground shadow-sm",
                state === "done" && "border-primary bg-primary/10 text-primary",
                state === "todo" && "border-border bg-background text-muted-foreground"
              )}
              aria-hidden
            >
              {state === "done" ? <Check size={15} strokeWidth={3} /> : step.id.toLocaleString("fa-IR")}
            </span>
          );
          const label = (
            <span
              className={cn(
                "text-[11px] sm:text-xs font-semibold leading-tight",
                state === "current" && "text-foreground",
                state === "done" && "text-primary",
                state === "todo" && "text-muted-foreground"
              )}
            >
              {step.label}
            </span>
          );
          return (
            <li key={step.id} className="flex flex-1 items-center gap-1 sm:gap-2 last:flex-none">
              {state === "done" ? (
                <button
                  type="button"
                  onClick={() => navigate(orderStepHref(step.id, visitId))}
                  className="flex min-h-12 items-center gap-1.5 rounded-lg px-1 hover:bg-muted/40 transition-colors"
                  aria-label={`بازگشت به مرحله ${step.label}`}
                >
                  {circle}
                  {label}
                </button>
              ) : (
                <span
                  className="flex min-h-12 items-center gap-1.5 px-1"
                  aria-current={state === "current" ? "step" : undefined}
                >
                  {circle}
                  {label}
                </span>
              )}
              {i < ORDER_STEPS.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    "h-0.5 flex-1 rounded-full",
                    step.id < current ? "bg-primary" : "bg-border"
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
