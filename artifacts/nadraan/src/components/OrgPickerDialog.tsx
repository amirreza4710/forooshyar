import type { UserOrganization } from "@workspace/api-client-react";
import { Building2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface OrgPickerDialogProps {
  open: boolean;
  orgs: UserOrganization[];
  /** قدیمی‌ترین عضویت تاییدشده — سازمان پیش‌فرضی که بستن پاپ‌آپ به آن می‌رسد. */
  defaultOrgId: number | null;
  /** در حال جابه‌جایی سازمان (switch-org) — همهٔ کارت‌ها قفل می‌شوند. */
  isPending?: boolean;
  onSelect: (org: UserOrganization) => void;
  /** بستن با X / پس‌زمینه / Escape — ورود به سازمان پیش‌فرض. */
  onDismiss: () => void;
}

/**
 * پاپ‌آپ انتخاب سازمان بعد از ورود (login org picker).
 *
 * اصول UX اعمال‌شده (SaaS workspace switcher + modal best practices 2026):
 * - یک هدف روشن و یک عمل اصلی برای هر کارت؛ بدون ناوبری غافلگیرکننده.
 * - هویت هر ردیف با لوگو (یا حرف اول نام) + نام + نقش + پیشوند فاکتور.
 * - بستن از سه راه (X، پس‌زمینه، Escape)؛ تمرکز (focus) داخل دیالوگ قفل
 *   می‌شود و پس از بستن برمی‌گردد (Radix Dialog).
 * - موبایل: شیت پایین صفحهٔ تمام‌عرض؛ دسکتاپ: دیالوگ وسط با حداکثر 600px.
 * - عضویت در انتظار: خاکستری، غیرقابل‌کلیک، با برچسب «در انتظار تایید مدیرعامل».
 */
export default function OrgPickerDialog({
  open,
  orgs,
  defaultOrgId,
  isPending = false,
  onSelect,
  onDismiss,
}: OrgPickerDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
    >
      <DialogContent
        className="max-w-md max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-2xl"
        aria-describedby="org-picker-description"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-muted sm:hidden" aria-hidden />
        <DialogHeader>
          <DialogTitle className="text-right text-base font-bold">
            وارد کدام شرکت می‌شوید؟
          </DialogTitle>
          <DialogDescription id="org-picker-description" className="text-right text-sm">
            شما عضو چند شرکت هستید؛ شرکتی را که می‌خواهید وارد آن شوید انتخاب کنید.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col gap-2" role="listbox" aria-label="شرکت‌های من">
          {orgs.map((org) => {
            const isDefault = org.id === defaultOrgId;
            const disabled = !org.isApproved || isPending;
            return (
              <li key={org.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  aria-disabled={disabled}
                  disabled={disabled}
                  onClick={() => onSelect(org)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-right transition-colors",
                    "hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    !org.isApproved && "cursor-not-allowed opacity-50 hover:border-border hover:bg-transparent",
                  )}
                >
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/10 text-sm font-bold text-primary"
                    aria-hidden
                  >
                    {org.logoUrl ? (
                      <img src={org.logoUrl} alt="" className="h-full w-full object-contain" />
                    ) : (
                      org.name.charAt(0)
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold">{org.name}</span>
                      {isDefault && org.isApproved && (
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          پیش‌فرض
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      <span>{org.role === "manager" ? "مدیر" : "نماینده"}</span>
                      {org.invoicePrefix && <span aria-label="پیشوند فاکتور">• {org.invoicePrefix}</span>}
                    </span>
                    {!org.isApproved && (
                      <span className="mt-0.5 block text-xs font-semibold text-amber-600 dark:text-amber-400">
                        در انتظار تایید مدیرعامل
                      </span>
                    )}
                  </span>
                  {!org.isApproved && (
                    <Building2 size={16} className="shrink-0 text-muted-foreground" aria-hidden />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
