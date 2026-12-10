import { db, customersTable, ordersTable, collectionsTable } from "@workspace/db";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";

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

export const ADMIN_ROLES = [
  "مدیر عامل",
  "مدیر سیستم",
  "admin",
  "مدیر فروش",
  "مدیر فروش / نماینده",
  "manager",
] as const;

export const SUPERVISOR_AND_ADMIN_ROLES = [
  ...ADMIN_ROLES,
  "سرپرست فروش",
  "سرپرست",
] as const;

export const TARGET_MANAGER_ROLES = SUPERVISOR_AND_ADMIN_ROLES;

export const PRODUCT_MANAGER_ROLES = [
  ...ADMIN_ROLES,
  "انباردار",
] as const;

export const DELIVERY_MANAGER_ROLES = [
  ...SUPERVISOR_AND_ADMIN_ROLES,
  "انباردار",
] as const;

export const ORDER_MANAGER_ROLES = [
  ...SUPERVISOR_AND_ADMIN_ROLES,
  "حسابدار / مدیر مالی",
  "حسابدار",
  "انباردار",
] as const;

export const PRIVILEGED_ORDER_ROLES = [
  ...ORDER_MANAGER_ROLES,
  "موزع / راننده",
  "موزع",
  "راننده",
] as const;

export function isCeoRole(role?: string | null): boolean {
  return getRoleLevel(role) === 1;
}

export function isAdminRole(role?: string | null): boolean {
  return getRoleLevel(role) <= 2;
}

export function isSupervisorOrAdminRole(role?: string | null): boolean {
  return getRoleLevel(role) <= 3;
}

export function isAccountantRole(role?: string | null): boolean {
  return normalizeRole(role) === "حسابدار / مدیر مالی";
}

export function isWarehouseRole(role?: string | null): boolean {
  return normalizeRole(role) === "انباردار";
}

export function isSalesRepRole(role?: string | null): boolean {
  return normalizeRole(role) === "ویزیتور / نماینده فروش";
}

export function isDriverRole(role?: string | null): boolean {
  return normalizeRole(role) === "موزع / راننده";
}

export function canViewAllOrders(role?: string | null): boolean {
  return getRoleLevel(role) <= 6 && !isSalesRepRole(role);
}

export function canManageAnyOrder(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role) || isWarehouseRole(role);
}

export function canViewAllVisits(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role);
}

export function canManageTargets(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role);
}

export function canManageProducts(role?: string | null): boolean {
  return isAdminRole(role) || isWarehouseRole(role);
}

export function canManageDeliveries(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role) || isWarehouseRole(role);
}

export function canManageCustomerCredit(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role);
}

export function canViewAllReports(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role);
}

export function canViewAllCollections(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role);
}

export function canViewAllCommissions(role?: string | null): boolean {
  return isSupervisorOrAdminRole(role) || isAccountantRole(role);
}

type DbLike = Pick<typeof db, "select" | "update">;

/**
 * قفل سطری (Row-Level Lock) روی رکورد مشتری داخل تراکنش جاری.
 * برای سریال‌سازی بازمحاسبه مانده بدهی و جلوگیری از گم‌شدن به‌روزرسانی (Lost Update)
 * هنگام ثبت/ویرایش/حذف هم‌زمان وصولی‌ها استفاده می‌شود.
 * orgId (وقتی داده شود) قفل را به مشتریِ همان سازمان محدود می‌کند تا
 * مشتری هم‌شناسه در سازمان دیگر قفل/خوانده نشود.
 */
export async function lockCustomerRow(tx: any, customerId: number, orgId?: number): Promise<void> {
  if (orgId !== undefined) {
    await tx.execute(sql`SELECT id FROM customers WHERE id = ${customerId} AND organization_id = ${orgId} FOR UPDATE`);
  } else {
    await tx.execute(sql`SELECT id FROM customers WHERE id = ${customerId} FOR UPDATE`);
  }
}

/**
 * قفل سطری مشتری و اعتبارسنجی چک برگشتی و سقف اعتبار بر اساس دفتر معین (Ledger-Accurate Credit Check)
 */
export const DEFERRED_PAYMENT_METHODS = ["CREDIT", "CHEQUE"] as const;

/** آیا روش پرداخت نسیه/اعتباری است (نیازمند اعتبارسنجی سقف اعتبار)؟ */
export function isDeferredPaymentMethod(method?: string | null): boolean {
  return (DEFERRED_PAYMENT_METHODS as readonly string[]).includes(
    (method ?? "CASH").trim().toUpperCase(),
  );
}

/**
 * شرط SQL: فقط سفارش‌های نسیه/اعتباری (CREDIT/CHEQUE) در مانده بدهی و سقف اعتبار
 * لحاظ می‌شوند؛ سفارش‌های نقدی/کارتی (CASH/CARD) همان لحظه تسویه شده‌اند و بدهی نمی‌سازند.
 */
export function deferredOrderCondition() {
  return inArray(ordersTable.paymentMethod, [...DEFERRED_PAYMENT_METHODS]);
}

export async function assertCustomerEligibleForOrder(
  tx: any,
  customerId: number,
  additionalOrderTotal: number,
  orgId?: number,
  paymentMethod?: string | null,
): Promise<{ id: number; name: string; creditLimit: number; balance: number }> {
  const lockedCustomers = await tx.execute(
    orgId !== undefined
      ? sql`SELECT id, name, credit_limit, balance FROM customers WHERE id = ${customerId} AND organization_id = ${orgId} AND deleted_at IS NULL FOR UPDATE`
      : sql`SELECT id, name, credit_limit, balance FROM customers WHERE id = ${customerId} AND deleted_at IS NULL FOR UPDATE`,
  );
  const customerRow = lockedCustomers?.rows?.[0] as
    | { id: number; name: string; credit_limit: number | null; balance: number | null }
    | undefined;

  if (!customerRow) {
    throw Object.assign(new Error(`مشتری با شناسه ${customerId} یافت نشد`), {
      status: 400,
      code: "CUSTOMER_NOT_FOUND",
    });
  }

  const creditLimit = Number(customerRow.credit_limit ?? 0) || 0;
  const balance = Number(customerRow.balance ?? 0) || 0;

  // مسدودسازی ثبت سفارش برای مشتری دارای چک برگشتی
  const [bounced] = await tx
    .select({ id: collectionsTable.id })
    .from(collectionsTable)
    .where(
      and(
        eq(collectionsTable.customerId, customerId),
        eq(collectionsTable.status, "BOUNCED"),
        isNull(collectionsTable.deletedAt),
        ...(orgId !== undefined ? [eq(collectionsTable.organizationId, orgId)] : []),
      ),
    )
    .limit(1);

  if (bounced) {
    throw Object.assign(
      new Error("این مشتری دارای چک برگشتی است و تا زمان تسویه، امکان ثبت سفارش جدید وجود ندارد."),
      { status: 400, code: "BOUNCED_CHECK" },
    );
  }

  // اعتبارسنجی قطعی سقف اعتبار مشتری با تطبیق کامل با دفتر معین.
  // فقط فروش نسیه/اعتباری (CREDIT/CHEQUE) سقف اعتبار را مصرف می‌کند؛
  // فروش نقدی/کارت (CASH/CARD) چون همان لحظه پرداخت می‌شود نیازی به این بررسی ندارد.
  if (isDeferredPaymentMethod(paymentMethod) && creditLimit > 0) {
    const [ordersAgg] = await tx
      .select({
        totalOrders: sql<number>`coalesce(sum(${ordersTable.total}), 0)`,
      })
      .from(ordersTable)
      .where(
        and(
          eq(ordersTable.customerId, customerId),
          isNull(ordersTable.deletedAt),
          ne(ordersTable.status, "لغو شده"),
          deferredOrderCondition(),
          ...(orgId !== undefined ? [eq(ordersTable.organizationId, orgId)] : []),
        ),
      );

    const [collectionsAgg] = await tx
      .select({
        totalCleared: sql<number>`coalesce(sum(${collectionsTable.amount}), 0)`,
      })
      .from(collectionsTable)
      .where(
        and(
          eq(collectionsTable.customerId, customerId),
          isNull(collectionsTable.deletedAt),
          eq(collectionsTable.status, "CLEARED"),
          ...(orgId !== undefined ? [eq(collectionsTable.organizationId, orgId)] : []),
        ),
      );

    const totalExistingOrders = Number(ordersAgg?.totalOrders ?? 0) || 0;
    const totalClearedCollections = Number(collectionsAgg?.totalCleared ?? 0) || 0;
    const currentOutstandingBalance = totalExistingOrders - totalClearedCollections;
    const totalExposure = currentOutstandingBalance + additionalOrderTotal;

    if (totalExposure > creditLimit) {
      throw Object.assign(
        new Error(
          `مجموع تعهدات (${totalExposure.toLocaleString(
            "fa-IR",
          )} ریال) از سقف اعتبار مشتری (${creditLimit.toLocaleString(
            "fa-IR",
          )} ریال) بیشتر است.`,
        ),
        { status: 400, code: "CREDIT_LIMIT_EXCEEDED" },
      );
    }
  }

  return {
    id: customerRow.id,
    name: customerRow.name,
    creditLimit,
    balance,
  };
}

/**
 * بازمحاسبه قطعی و تراکنشی مانده بدهی مشتری (Customer Balance Ledger Sync)
 * فرمول: مجموع سفارش‌های نسیه/اعتباری غیرلغوشده (CREDIT/CHEQUE) منهای مجموع
 * وصولی‌های تسویه‌شده (CLEARED). سفارش‌های نقدی/کارتی (CASH/CARD) بدهی نمی‌سازند.
 */
export async function syncCustomerBalance(
  tx: DbLike,
  customerId: number,
  orgId?: number,
): Promise<number> {
  const [ordersAgg] = await tx
    .select({
      totalOrders: sql<number>`coalesce(sum(${ordersTable.total}), 0)`,
    })
    .from(ordersTable)
    .where(
      and(
        eq(ordersTable.customerId, customerId),
        isNull(ordersTable.deletedAt),
        ne(ordersTable.status, "لغو شده"),
        deferredOrderCondition(),
        ...(orgId !== undefined ? [eq(ordersTable.organizationId, orgId)] : []),
      ),
    );

  const [collectionsAgg] = await tx
    .select({
      totalCleared: sql<number>`coalesce(sum(${collectionsTable.amount}), 0)`,
    })
    .from(collectionsTable)
    .where(
      and(
        eq(collectionsTable.customerId, customerId),
        isNull(collectionsTable.deletedAt),
        eq(collectionsTable.status, "CLEARED"),
        ...(orgId !== undefined ? [eq(collectionsTable.organizationId, orgId)] : []),
      ),
    );

  const totalOrders = Number(ordersAgg?.totalOrders ?? 0) || 0;
  const totalCleared = Number(collectionsAgg?.totalCleared ?? 0) || 0;
  const nextBalance = Math.trunc(totalOrders - totalCleared);

  await tx
    .update(customersTable)
    .set({ balance: nextBalance })
    .where(
      and(
        eq(customersTable.id, customerId),
        ...(orgId !== undefined ? [eq(customersTable.organizationId, orgId)] : []),
      ),
    );

  return nextBalance;
}
