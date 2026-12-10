// دکمه CTA چسبان پایین صفحه در جریان سفارش:
// همیشه در ناحیه شست (پایین صفحه) و در دسترس است؛ مبلغ در برچسب دکمه تکرار
// می‌شود (Baymard: هزینه غیرمنتظره دلیل اول رهاکردن سبد است) و وقتی دکمه
// غیرفعال است، دلیلش زیر آن دیده می‌شود — دکمه مرده بدون توضیح ممنوع است.
// روی موبایل بالای ناوبری پایین + safe-area می‌نشیند و روی آن نقاشی می‌شود:
// ناوبری پایین موبایل ۶۴px است + `paddingBottom: env(safe-area-inset-bottom)`،
// پس `bottom-16` قدیمی (دقیقاً ۶۴px) با هر safe-area بزرگ‌تر از صفر دکمه را
// زیر نوار می‌برد؛ و چون z نوار (z-40) از دکمه (z-30) بیشتر بود، نوار روی
// دکمه نقاشی می‌شد — کاربر روی گوشی واقعی هیچ دکمه‌ای نمی‌دید (اسکرین‌شات
// مهندس جان، ۲۰۲۶-۱۲-۱۰). حالا لبه پایین دکمه `4rem + safe-area` است و
// z-50 دارد؛ روی دسکتاپ ناوبری پایین نیست (lg:hidden) و `lg:bottom-0` است.
// حداقل ارتفاع ۵۶px (بیش از حداقل ۴۸dp متریال).
// مبادله آگاهانه: دکمه + وسط نوار با `-mt-5` بیست پیکسل بالاتر از نوار بیرون
// زده است؛ تا وقتی CTA چسبان دیده می‌شود، قوس بالای آن دکمه زیر نوار CTA
// می‌رود — آیکون و برچسبش دیده می‌مانند و قابل‌کلیک‌اند، و آن دکمه فقط
// میان‌بر به `/new-order` است که کاربر همین حالا در جریانش است.
import { Money } from "@/components/Money";
import { Loader2 } from "lucide-react";

export function StickyOrderCTA({
  label,
  amount,
  disabled,
  disabledReason,
  onClick,
  isPending,
  pendingLabel,
}: {
  label: string;
  amount?: number;
  disabled?: boolean;
  disabledReason?: string;
  onClick: () => void;
  isPending?: boolean;
  pendingLabel?: string;
}) {
  const isDisabled = disabled || isPending;
  return (
    <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-0 z-50 -mx-4 sm:-mx-6 mt-6 border-t border-border bg-background/95 backdrop-blur-sm px-4 sm:px-6 pt-3 pb-3 pb-safe">
      <div className="mx-auto w-full max-w-5xl">
        {isDisabled && !isPending && disabledReason && (
          <p role="status" className="mb-2 text-center text-xs text-muted-foreground">
            {disabledReason}
          </p>
        )}
        <button
          type="button"
          onClick={onClick}
          disabled={isDisabled}
          className={`flex min-h-14 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold shadow-sm transition active:scale-[0.99] ${
            isDisabled
              ? "cursor-not-allowed bg-muted text-muted-foreground shadow-none"
              : "bg-primary text-primary-foreground hover:opacity-90"
          }`}
        >
          {isPending && <Loader2 size={16} className="animate-spin" aria-hidden />}
          <span>{isPending && pendingLabel ? pendingLabel : label}</span>
          {amount !== undefined && !isPending && (
            <span aria-hidden className="opacity-90">
              · <Money value={amount} />
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
