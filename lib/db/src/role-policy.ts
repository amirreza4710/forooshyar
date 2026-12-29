export const ROLE_ALIASES: Record<string, string> = {
  "مدیر عامل": "مدیر عامل",
  "مدیر سیستم": "مدیر عامل",
  "admin": "مدیر عامل",
  "مدیر فروش": "مدیر فروش",
  "مدیر فروش / نماینده": "مدیر فروش",
  "manager": "مدیر فروش",
  "سرپرست فروش": "سرپرست فروش",
  "سرپرست": "سرپرست فروش",
  "حسابدار / مدیر مالی": "حسابدار / مدیر مالی",
  "حسابدار": "حسابدار / مدیر مالی",
  "انباردار": "انباردار",
  "ویزیتور / نماینده فروش": "ویزیتور / نماینده فروش",
  "نماینده فروش": "ویزیتور / نماینده فروش",
  "ویزیتور": "ویزیتور / نماینده فروش",
  "بازاریاب": "ویزیتور / نماینده فروش",
  "نماینده": "ویزیتور / نماینده فروش",
  "موزع / راننده": "موزع / راننده",
  "موزع": "موزع / راننده",
  "راننده": "موزع / راننده",
};

export const ROLE_LEVELS: Record<string, number> = {
  "مدیر عامل": 1,
  "مدیر فروش": 2,
  "سرپرست فروش": 3,
  "حسابدار / مدیر مالی": 4,
  "انباردار": 4,
  "ویزیتور / نماینده فروش": 5,
  "موزع / راننده": 6,
};

export function normalizeRole(role?: string | null): string {
  if (!role) return "";
  const trimmed = role.trim();
  if (!trimmed) return "";
  return ROLE_ALIASES[trimmed] ?? trimmed;
}

export function getRoleLevel(role?: string | null): number {
  const norm = normalizeRole(role);
  return ROLE_LEVELS[norm] ?? 99;
}

export function isSupervisorOrAdminRole(role?: string | null): boolean {
  return getRoleLevel(role) <= 3;
}

export function isAccountantRole(role?: string | null): boolean {
  return normalizeRole(role) === "حسابدار / مدیر مالی";
}

/** Finance authority for collection approval and settlement. */
export function isFinanceOrSupervisorRole(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role);
}
