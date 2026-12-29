// The recovery verifier's read-only balance check.
// Keep order-history eligibility separate from deferred debt: CASH/CARD
// histories are checked even when their deferred total is zero.
export const CUSTOMER_BALANCE_QUERY = `
  WITH order_ledger AS (
    SELECT customer_id, organization_id, COUNT(*) AS active_count,
           COALESCE(SUM(total) FILTER (WHERE payment_method IN ('CREDIT', 'CHEQUE')), 0) AS deferred_total
    FROM orders
    WHERE deleted_at IS NULL AND status <> 'لغو شده'
    GROUP BY customer_id, organization_id
  ),
  collection_ledger AS (
    SELECT customer_id, organization_id, SUM(amount) AS cleared_total
    FROM collections
    WHERE deleted_at IS NULL AND status = 'CLEARED'
    GROUP BY customer_id, organization_id
  ),
  classified AS (
    SELECT CASE
      WHEN c.organization_id IS NULL AND EXISTS (
        SELECT 1 FROM order_ledger h WHERE h.customer_id = c.id
      ) THEN 'unverified_org'
      WHEN legacy_o.active_count IS NOT NULL THEN 'unverified_org'
      WHEN scoped_o.active_count IS NULL THEN 'no_order'
      WHEN legacy_c.cleared_total IS NOT NULL THEN 'unverified_org'
      WHEN c.balance <> scoped_o.deferred_total - COALESCE(scoped_c.cleared_total, 0) THEN 'drift'
      ELSE 'match'
    END AS outcome
    FROM customers c
    LEFT JOIN order_ledger scoped_o
      ON scoped_o.customer_id = c.id AND scoped_o.organization_id = c.organization_id
    LEFT JOIN collection_ledger scoped_c
      ON scoped_c.customer_id = c.id AND scoped_c.organization_id = c.organization_id
    LEFT JOIN order_ledger legacy_o
      ON legacy_o.customer_id = c.id AND legacy_o.organization_id IS NULL
    LEFT JOIN collection_ledger legacy_c
      ON legacy_c.customer_id = c.id AND legacy_c.organization_id IS NULL
  )
  SELECT COUNT(*) AS total,
         COUNT(*) FILTER (WHERE outcome = 'match') AS matched,
         COUNT(*) FILTER (WHERE outcome = 'drift') AS drift,
         COUNT(*) FILTER (WHERE outcome = 'no_order') AS no_order,
         COUNT(*) FILTER (WHERE outcome = 'unverified_org') AS unverified_org
  FROM classified
`;

// Parse PostgreSQL count strings defensively; fail on incomplete evidence.
export function summarizeCustomerBalance(rows) {
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw Error("expected exactly one customer-balance summary row");
  }
  function count(key) {
    const value = rows[0]?.[key];
    if ((typeof value !== "string" && typeof value !== "number" && typeof value !== "bigint") ||
        (typeof value === "number" && !Number.isSafeInteger(value)) ||
        !/^\d+$/.test(String(value))) throw Error("invalid customer-balance count: " + key);
    return BigInt(value);
  }
  const total = count("total"), matched = count("matched"), drift = count("drift"),
    noOrder = count("no_order"), unverifiedOrg = count("unverified_org");
  if (matched + drift + noOrder + unverifiedOrg !== total) {
    throw Error("customer-balance outcomes do not partition the customer count");
  }
  return { total, matched, drift, noOrder, unverifiedOrg, checked: matched + drift };
}
