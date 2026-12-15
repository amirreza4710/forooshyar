import type { Customer } from "@workspace/api-client-react";
import { formatMoney } from "@/lib/money";

export function CustomerCreditWarning({ customer, amount, label }: {
  customer?: Pick<Customer, "creditLimit" | "balance"> | null;
  amount: number | null;
  label: string;
}) {
  if (typeof customer?.creditLimit !== "number" || !Number.isFinite(customer.creditLimit) ||
      typeof customer.balance !== "number" || !Number.isFinite(customer.balance) ||
      amount === null || !Number.isFinite(amount) || amount <= 0) return null;
  const remaining = customer.creditLimit - customer.balance;
  if (amount <= remaining) return null;
  return <p role="alert" className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-sm text-amber-700 dark:text-amber-400">
    {label} از اعتبار باقی‌مانده مشتری ({formatMoney(remaining)}) بیشتر است. تأیید نهایی با سرور است.
  </p>;
}
