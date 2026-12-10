// اجزای مشترک مراحل ثبت سفارش: تصویر/کاشی محصول و پوسته صفحه مرحله.
import { categoryStyle } from "@/lib/category-style";

export function n(v: number) {
  return v.toLocaleString("fa-IR");
}

const isRealImage = (v?: string) =>
  !!v && (v.startsWith("data:image") || v.startsWith("http"));

export function ProductThumb({
  image,
  name,
  category,
  className = "w-full h-24 sm:h-28",
  iconSize = "text-3xl sm:text-4xl",
}: {
  image?: string;
  name: string;
  category?: string;
  className?: string;
  iconSize?: string;
}) {
  if (isRealImage(image)) {
    return (
      <div className={`overflow-hidden bg-muted/30 rounded-lg flex items-center justify-center ${className}`}>
        <img src={image} alt={name} className="w-full h-full object-cover" />
      </div>
    );
  }
  // کاشی رنگی دسته تا کارت‌ها یک‌شکل نباشند (PR-3k).
  const style = categoryStyle(category);
  const glyph = image && image !== "📦" ? image : style.emoji;
  return (
    <div className={`overflow-hidden rounded-lg flex items-center justify-center ${style.tile} ${className}`}>
      <span className={`${iconSize} select-none`} role="img" aria-label={name}>
        {glyph}
      </span>
    </div>
  );
}

import { OrderStepper } from "../OrderStepper";

/** پوسته یک مرحله: محتوای متمرکز تمام‌عرض + نشانگر پیشرفت در بالا. */
export function StepShell({
  step,
  visitId,
  title,
  subtitle,
  children,
}: {
  step: 1 | 2 | 3;
  visitId: number | null;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-6 pb-28 lg:pb-8">
      {/* pb موبایل ۱۱۲px است تا در انتهای اسکرول، جای طبیعی CTA بالای ناوبری
          پایین بماند: ارتفاع ناوبری ۶۴px + safe-area (تا ۳۴px در آیفون) =
          حداکثر ۹۸px؛ ‏pb-24‏ قدیمی (۹۶px) دو پیکسل کم می‌آورد. */}
      <div className="mb-4">
        <h1 className="text-base sm:text-lg font-bold text-foreground">{title}</h1>
        {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="mb-5">
        <OrderStepper current={step} visitId={visitId} />
      </div>
      {children}
    </div>
  );
}
