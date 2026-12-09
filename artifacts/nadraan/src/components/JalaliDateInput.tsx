// ورودی تاریخ جلالی (PR-3، مورد c) — جایگزین <input type="date"> میلادی.
// قرارداد بیرونی دقیقاً مثل قبل است: value و onChange با تاریخ میلادی
// «YYYY-MM-DD» کار می‌کنند؛ فقط چیزی که کاربر می‌بیند و تایپ می‌کند
// جلالی با ارقام فارسی است («۱۴۰۴/۰۹/۱۸»). تبدیل هنگام blur تایید
// می‌شود تا تایپ نیمه‌تمام به‌هم نریزد؛ مقدار نامعتبر به مقدار قبلی برمی‌گردد.
import { useEffect, useState, type ComponentProps } from "react";
import { gregorianIsoToJalali, jalaliTextToGregorianIso } from "@/lib/jalali";

type Props = Omit<ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (gregorianIso: string) => void;
};

export function JalaliDateInput({ value, onChange, className, ...props }: Props) {
  const [text, setText] = useState(() => gregorianIsoToJalali(value) ?? "");
  const [invalid, setInvalid] = useState(false);

  // همگام‌سازی با مقدار بیرونی (مثلاً «پاک کردن فیلترها»).
  useEffect(() => {
    setText(gregorianIsoToJalali(value) ?? "");
    setInvalid(false);
  }, [value]);

  function commit(next: string) {
    const trimmed = next.trim();
    if (trimmed === "") {
      setInvalid(false);
      if (value !== "") onChange("");
      return;
    }
    const iso = jalaliTextToGregorianIso(trimmed);
    if (iso === null) {
      setInvalid(true);
      // مقدار نامعتبر پذیرفته نمی‌شود؛ ورودی به مقدار قبلی برمی‌گردد.
      setText(gregorianIsoToJalali(value) ?? "");
      return;
    }
    setInvalid(false);
    if (iso !== value) onChange(iso);
    setText(gregorianIsoToJalali(iso) ?? trimmed);
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <input
        {...props}
        type="text"
        dir="rtl"
        inputMode="numeric"
        placeholder="۱۴۰۴/۰۱/۱۵"
        autoComplete="off"
        value={text}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          setText(e.target.value);
          setInvalid(false);
        }}
        onBlur={(e) => {
          commit(e.target.value);
          props.onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit((e.target as HTMLInputElement).value);
          }
          props.onKeyDown?.(e);
        }}
        className={className}
      />
      {invalid && (
        <span role="alert" className="text-xs text-destructive">
          تاریخ جلالی معتبر نیست؛ نمونه: ۱۴۰۴/۰۱/۱۵
        </span>
      )}
    </span>
  );
}
