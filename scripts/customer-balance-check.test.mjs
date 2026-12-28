import test from "node:test";
import assert from "node:assert/strict";
import { CUSTOMER_BALANCE_QUERY, summarizeCustomerBalance } from "./customer-balance-check.mjs";

test("source contract: paid-order history is included but only deferred totals are summed", () => {
  assert.match(CUSTOMER_BALANCE_QUERY, /COUNT\(\*\) AS active_count/);
  assert.match(CUSTOMER_BALANCE_QUERY, /SUM\(total\) FILTER \(WHERE payment_method IN \('CREDIT', 'CHEQUE'\)\)/);
  assert.match(CUSTOMER_BALANCE_QUERY, /FROM orders\s+WHERE deleted_at IS NULL AND status <> 'لغو شده'/);
  assert.doesNotMatch(CUSTOMER_BALANCE_QUERY, /FROM orders\s+WHERE[^\n]*payment_method/);
});

test("source contract: independent organization-scoped aggregated ledgers", () => {
  assert.equal((CUSTOMER_BALANCE_QUERY.match(/GROUP BY customer_id, organization_id/g) || []).length, 2);
  assert.match(CUSTOMER_BALANCE_QUERY, /FROM collections\s+WHERE deleted_at IS NULL AND status = 'CLEARED'/);
  assert.match(CUSTOMER_BALANCE_QUERY, /scoped_o.customer_id = c.id AND scoped_o.organization_id = c.organization_id/);
  assert.match(CUSTOMER_BALANCE_QUERY, /scoped_c.customer_id = c.id AND scoped_c.organization_id = c.organization_id/);
  assert.match(CUSTOMER_BALANCE_QUERY, /c.balance <> scoped_o.deferred_total - COALESCE\(scoped_c.cleared_total, 0\)/);
});

test("source contract: nullable organization is unresolved, not inferred", () => {
  assert.match(CUSTOMER_BALANCE_QUERY, /WHEN c.organization_id IS NULL AND EXISTS/);
  assert.match(CUSTOMER_BALANCE_QUERY, /WHEN legacy_o.active_count IS NOT NULL THEN 'unverified_org'/);
  assert.match(CUSTOMER_BALANCE_QUERY, /WHEN legacy_c.cleared_total IS NOT NULL THEN 'unverified_org'/);
  assert.match(CUSTOMER_BALANCE_QUERY, /WHEN scoped_o.active_count IS NULL THEN 'no_order'/);
});

const normal = { total: "5", matched: "2", drift: "1", no_order: "1", unverified_org: "1" };

test("pure unit: mixed summary counts remain separate", () => {
  assert.deepEqual(summarizeCustomerBalance([normal]), {
    total: 5n, matched: 2n, drift: 1n, noOrder: 1n, unverifiedOrg: 1n, checked: 3n,
  });
});

test("pure unit: opening balances are not counted as checked", () => {
  assert.equal(summarizeCustomerBalance([{
    total: "2", matched: "0", drift: "0", no_order: "2", unverified_org: "0",
  }]).checked, 0n);
});

test("pure unit: unresolved legacy records are not counted as checked", () => {
  assert.equal(summarizeCustomerBalance([{
    total: "1", matched: "0", drift: "0", no_order: "0", unverified_org: "1",
  }]).unverifiedOrg, 1n);
});

test("pure unit: counts survive exact integer parsing", () => {
  const huge = "9007199254740993";
  assert.equal(summarizeCustomerBalance([{
    total: huge, matched: huge, drift: "0", no_order: "0", unverified_org: "0",
  }]).checked, 9007199254740993n);
});

test("pure unit: no missing, malformed, negative or non-partitioned counts accepted", () => {
  for (const rows of [[], [normal, normal], [{ ...normal, total: "7" }],
    [{ ...normal, total: undefined }], [{ ...normal, drift: "-1" }],
    [{ ...normal, drift: "1.2" }], [{ ...normal, drift: null }],
    [{ ...normal, total: 9007199254740992 }]]) {
    assert.throws(() => summarizeCustomerBalance(rows));
  }
});
