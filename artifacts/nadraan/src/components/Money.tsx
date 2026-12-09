// نمایش یکتای مبلغ در UI (PR-3، مورد a).
// همه مبلغ‌های نمایشی باید از این کامپوننت بگذرند: قالب از lib/money می‌آید،
// `data-money` قلاب گارد CSS در index.css است و `no-underline` صریحاً
// هر خط‌خوردگی/زیرخط ارث‌برده را خنثی می‌کند. داخل این کامپوننت هرگز
// عنصر <s> یا <del> قرار نمی‌گیرد.
import { formatMoney } from "@/lib/money";

export function Money({ value, className }: { value: number; className?: string }) {
  return (
    <span data-money className={`no-underline ${className ?? ""}`}>
      {formatMoney(value)}
    </span>
  );
}
