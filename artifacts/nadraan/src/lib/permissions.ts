export interface RoleDefinition {
  id: string;
  level: number;
  title: string;
  enTitle: string;
  color: string;
  description: string;
  allowedNav: string[]; // List of route hrefs this role can access
}

export const ROLE_HIERARCHY: RoleDefinition[] = [
  {
    id: "مدیر عامل",
    level: 1,
    title: "مدیر عامل",
    enTitle: "Managing Director / CEO",
    color: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    description: "بالاترین مقام پلتفرم؛ دسترسی کامل و نامحدود به تمامی بخش‌ها، تنظیمات زیرساختی، لاگ‌های امنیتی و مدیریت کاربران.",
    allowedNav: ["/", "/dashboard", "/alerts", "/deliveries", "/new-order", "/orders", "/visits", "/targets", "/collections", "/commissions", "/reports", "/products", "/customers", "/users", "/profile", "/branding"],
  },
  {
    id: "مدیر فروش",
    level: 2,
    title: "مدیر فروش",
    enTitle: "Sales Director",
    color: "bg-blue-500/15 text-blue-400 border-blue-500/30",
    description: "مدیریت کل فرآیند فروش و کاتالوگ، نظارت بر سرپرستان و ویزیتورها، قیمت‌گذاری و تایید سفارشات.",
    allowedNav: ["/", "/dashboard", "/alerts", "/deliveries", "/new-order", "/orders", "/visits", "/targets", "/collections", "/commissions", "/reports", "/products", "/customers", "/users", "/profile", "/branding"],
  },
  {
    id: "سرپرست فروش",
    level: 3,
    title: "سرپرست فروش",
    enTitle: "Sales Supervisor",
    color: "bg-purple-500/15 text-purple-400 border-purple-500/30",
    description: "نظارت بر ویزیتورهای منطقه، تایید سفارشات میدانی، کنترل سقف اعتبار و مطالبات مشتریان.",
    allowedNav: ["/", "/dashboard", "/alerts", "/deliveries", "/new-order", "/orders", "/visits", "/targets", "/collections", "/commissions", "/reports", "/products", "/customers", "/profile", "/branding"],
  },
  {
    id: "حسابدار / مدیر مالی",
    level: 4,
    title: "حسابدار / مدیر مالی",
    enTitle: "Financial Officer / Accountant",
    color: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
    description: "تایید مالی فاکتورها، پایش سقف اعتبار و مانده چک‌های مشتریان، تسویه حساب موزعین و گزارشات مالی.",
    allowedNav: ["/", "/dashboard", "/alerts", "/collections", "/commissions", "/reports", "/orders", "/customers", "/profile", "/branding"],
  },
  {
    id: "انباردار",
    level: 4,
    title: "انباردار",
    enTitle: "Warehouse Manager",
    color: "bg-orange-500/15 text-orange-400 border-orange-500/30",
    description: "مدیریت موجودی فیزیکی، آماده‌سازی حواله‌های خروج کالا و تحویل بسته‌بندی‌ها به ناوگان موزعین.",
    allowedNav: ["/deliveries", "/products", "/orders", "/profile"],
  },
  {
    id: "ویزیتور / نماینده فروش",
    level: 5,
    title: "ویزیتور / نماینده فروش",
    enTitle: "Field Sales Rep / Visitor",
    color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    description: "ویزیت میدانی فروشگاه‌ها، ثبت سفارش‌های سریع، تعریف مشتریان جدید و استعلام آنلاین موجودی انبار.",
    allowedNav: ["/new-order", "/orders", "/visits", "/targets", "/collections", "/commissions", "/products", "/customers", "/profile"],
  },
  {
    id: "موزع / راننده",
    level: 6,
    title: "موزع / راننده",
    enTitle: "Logistics / Delivery Driver",
    color: "bg-slate-400/15 text-slate-300 border-slate-400/30",
    description: "تحویل فیزیکی سفارشات در مسیرهای پخش مویرگی، ثبت امضای تحویل و دریافت تسویه پای بار.",
    allowedNav: ["/deliveries", "/collections", "/orders", "/profile"],
  },
];

// Mapping for legacy or alternative role names in DB/tests
export const ROLE_ALIASES: Record<string, string> = {
  "manager": "مدیر فروش",
  "سرپرست": "سرپرست فروش",
  "مدیر فروش / نماینده": "مدیر فروش",
  "نماینده فروش": "ویزیتور / نماینده فروش",
  "ویزیتور": "ویزیتور / نماینده فروش",
  "بازاریاب": "ویزیتور / نماینده فروش",
  "نماینده": "ویزیتور / نماینده فروش",
  "مدیر سیستم": "مدیر عامل",
  "admin": "مدیر عامل",
  "حسابدار": "حسابدار / مدیر مالی",
  "موزع": "موزع / راننده",
  "راننده": "موزع / راننده",
};

export function normalizeRole(roleName?: string): string {
  if (!roleName || !roleName.trim()) return "ویزیتور / نماینده فروش";
  const trimmed = roleName.trim();
  if (ROLE_ALIASES[trimmed]) return ROLE_ALIASES[trimmed];
  const matched = ROLE_HIERARCHY.find(r => r.id === trimmed);
  return matched ? matched.id : trimmed;
}

export function getRoleDefinition(roleName?: string): RoleDefinition {
  const norm = normalizeRole(roleName);
  return (
    ROLE_HIERARCHY.find(r => r.id === norm) ??
    ROLE_HIERARCHY.find(r => r.id === "ویزیتور / نماینده فروش")!
  );
}

export function getRoleLevel(roleName?: string): number {
  return getRoleDefinition(roleName).level;
}

export function getRoleBadgeClass(roleName?: string): string {
  return getRoleDefinition(roleName).color;
}

export function canAccessRoute(userRole: string | undefined, href: string): boolean {
  if (!userRole) return false;
  const def = getRoleDefinition(userRole);
  if (href === "/reports") return def.level <= 3 || def.id === "حسابدار / مدیر مالی";
  // پنل دولوپر (/dev-admin): گیت واقعی سمت سرور است (allowlist نام‌کاربری +
  // سطح نقش ≤ ۲)؛ فرانت‌اند فقط سطح ≤ ۲ را عبور می‌دهد تا مدیر غیرتوسعه‌دهنده
  // پیام 403 سرور را ببیند. عمداً در allowedNav نیست تا در سایدبار لینک نگیرد.
  if (href === "/dev-admin") return def.level <= 2;
  // CEO (level 1) can access all routes
  if (def.level === 1) return true;
  return def.allowedNav.includes(href);
}

export function isCeoRole(role?: string): boolean {
  return Boolean(role && getRoleLevel(role) === 1);
}

export function isAdminRole(role?: string): boolean {
  return Boolean(role && getRoleLevel(role) <= 2);
}

export function isSupervisorOrAdminRole(role?: string): boolean {
  return Boolean(role && getRoleLevel(role) <= 3);
}

export function isAccountantRole(role?: string): boolean {
  return Boolean(role && normalizeRole(role) === "حسابدار / مدیر مالی");
}

export function isWarehouseRole(role?: string): boolean {
  return Boolean(role && normalizeRole(role) === "انباردار");
}

export function isSalesRepRole(role?: string): boolean {
  return Boolean(role && normalizeRole(role) === "ویزیتور / نماینده فروش");
}

export function isDriverRole(role?: string): boolean {
  return Boolean(role && normalizeRole(role) === "موزع / راننده");
}

export function canManageProducts(role?: string): boolean {
  return isAdminRole(role) || isWarehouseRole(role);
}

export function canManageCustomerCredit(role?: string): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role);
}

export function canDeleteCustomers(role?: string): boolean {
  return isSupervisorOrAdminRole(role);
}

export function canEditCustomerInfo(role?: string): boolean {
  return Boolean(role && !isDriverRole(role) && !isWarehouseRole(role));
}

export function canManageAnyOrder(role?: string): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role) || isWarehouseRole(role);
}

export function canManageTargets(role?: string): boolean {
  return isSupervisorOrAdminRole(role);
}

export function canManageDeliveries(role?: string): boolean {
  return isSupervisorOrAdminRole(role) || isWarehouseRole(role);
}

export function canManageCollections(role?: string): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role);
}

/**
 * Working-role hierarchy only: a manager can target the same or lower level.
 * It is not a grant of organization membership, credential editing, or other
 * account permissions. The relevant server route remains authoritative.
 */
export function canActorManageTarget(actorRole?: string, targetRole?: string): boolean {
  const actorLevel = getRoleLevel(actorRole);
  const targetLevel = getRoleLevel(targetRole);

  if (actorLevel > 2) return false;

  return targetLevel >= actorLevel;
}

/** UI affordance for existing scoped CREATE/EDIT, never a server authorization.
 * The current authenticated organization's approved manager membership is
 * distinct from the account's working role. Do not guess from another org.
 */
export function canManageActiveOrgWorkingFields(actorRole: string | undefined, activeOrgId: number | null | undefined, memberships: unknown): boolean {
  if (getRoleLevel(actorRole) > 2 || typeof activeOrgId !== "number" || !Number.isSafeInteger(activeOrgId) || activeOrgId <= 0 || !Array.isArray(memberships)) return false;
  const active = memberships.filter(member => member !== null && typeof member === "object" && member.isActive === true);
  if (active.length !== 1) return false;
  const member = active[0];
  return member.id === activeOrgId && member.isApproved === true && member.role === "manager";
}

/**
 * Roles that an actor is authorized to assign when creating or editing a user.
 * An admin can assign their own level or lower — never above.
 * (Relaxed by مهندس جان's order: a manager can now create another manager;
 * CEO creation stays CEO-only. Non-admins cannot assign any role.)
 */
export function getAssignableRoles(actorRole?: string): RoleDefinition[] {
  const actorLevel = getRoleLevel(actorRole);
  if (actorLevel > 2) {
    return [];
  }
  return ROLE_HIERARCHY.filter(r => r.level >= actorLevel);
}
