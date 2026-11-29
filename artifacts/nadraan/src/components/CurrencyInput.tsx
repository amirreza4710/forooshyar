import { Input } from "@/components/ui/input";
import { parseRial } from "@/lib/currency";
import { useId, useState, type ComponentProps } from "react";
export function CurrencyInput({ value, onChange, ...props }: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & { value: string | number; onChange: (value: string) => void }) {
  const errorId = useId();
  const amountId = useId();
  const [rejected, setRejected] = useState(false);
  const amount = parseRial(String(value));
  const invalid = rejected || (String(value).trim() !== "" && amount === null);
  const describedBy = [props["aria-describedby"], invalid ? errorId : undefined, amount !== null && !invalid ? amountId : undefined].filter(Boolean).join(" ") || undefined;
  return <div className="space-y-1">
    <div className="flex items-center gap-2"><Input {...props} type="text" inputMode="numeric" dir="ltr" value={value} aria-invalid={invalid || props["aria-invalid"] || undefined} aria-describedby={describedBy}
      onKeyDown={e => {
        props.onKeyDown?.(e);
        if (!e.ctrlKey && !e.metaKey && ["e", "E", "+", "-"].includes(e.key)) e.preventDefault();
      }}
      onChange={e => {
        const next = e.target.value.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim();
        const invalidNext = next !== "" && parseRial(next) === null;
        setRejected(invalidNext);
        onChange(invalidNext ? "" : next);
      }} /><span className="text-sm text-muted-foreground">ریال</span></div>
    {invalid && <p id={errorId} role="alert" className="text-sm text-destructive">مبلغ باید عدد صحیح و نامنفی باشد.</p>}
    {amount !== null && !invalid && <p id={amountId} className="inline-block rounded bg-muted px-2 py-1 text-xs text-muted-foreground">{amount.toLocaleString("fa-IR")} ریال ({(amount / 10).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} تومان)</p>}
  </div>;
}
