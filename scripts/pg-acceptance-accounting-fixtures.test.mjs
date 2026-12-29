import test from "node:test";
import assert from "node:assert/strict";
import { ACCOUNTING_CASES, makeAccountingRows } from "./pg-acceptance-accounting-fixtures.mjs";
import { canonicalRows, compareRows, expectedSequenceState } from "./pg-acceptance-ci-oracle.mjs";

// Independent in-memory arithmetic for the fixed fixtures only, not SQL execution.
function classify(rows) {
  const counts={matched:0,drift:0,noOrder:0,unverified:0};
  for (const c of rows.customers) {
    const history=rows.orders.filter(o=>o.customerId===c.id&&!o.deletedAt&&o.status!=="لغو شده");
    const receipts=rows.collections.filter(x=>x.customerId===c.id&&!x.deletedAt&&x.status==="CLEARED");
    const scoped=history.filter(o=>o.organizationId!==null&&o.organizationId===c.organizationId);
    if ((c.organizationId===null&&history.length)||history.some(o=>o.organizationId===null)||
        (scoped.length&&receipts.some(x=>x.organizationId===null))) {
      counts.unverified++;continue;
    }
    if (!scoped.length) { counts.noOrder++;continue; }
    const owed=scoped.reduce((sum,o)=>sum+(["CREDIT","CHEQUE"].includes(o.paymentMethod)?o.total:0),0);
    const paid=receipts.filter(x=>x.organizationId===c.organizationId).reduce((sum,x)=>sum+x.amount,0);
    counts[c.balance===owed-paid?"matched":"drift"]++;
  }
  return counts;
}
test("all fixed accounting fixtures have 15 tables and 14 sequence states, no duplicate IDs",()=>{
  for (const {id} of ACCOUNTING_CASES) {
    const rows=makeAccountingRows(id);
    assert.equal(Object.keys(canonicalRows(rows)).length,15);
    assert.equal(Object.keys(expectedSequenceState(rows)).length,14);
  }
});
test("positive: paid history, deferred mix, exclusions and opening balance are distinct",()=>{
  const rows=makeAccountingRows("positive");
  assert.deepEqual(rows.customers.map(c=>[c.organizationId,c.balance]),[[1,90000],[2,140000],[1,0],[2,7000]]);
  assert.deepEqual(new Set(rows.orders.map(o=>o.paymentMethod)),new Set(["CASH","CARD","CREDIT","CHEQUE"]));
  assert.equal(rows.orders.filter(o=>o.deletedAt!==null).length,1);
  assert.equal(rows.orders.filter(o=>o.status==="لغو شده").length,1);
  assert.equal(rows.collections.filter(c=>c.status==="PENDING").length,1);
  assert.equal(rows.collections.filter(c=>c.deletedAt!==null).length,1);
  assert.deepEqual(classify(rows),{matched:3,drift:0,noOrder:1,unverified:0});
});
test("wrong balance differs in exactly one customer field, no other table",()=>{
  const positive=makeAccountingRows("positive"),wrong=makeAccountingRows("wrong-balance");
  assert.deepEqual(compareRows(positive,wrong),["customers"]);
  assert.deepEqual(wrong.customers,positive.customers.map(c=>c.id===23?{...c,balance:1}:c));
  assert.deepEqual(classify(wrong),{matched:2,drift:1,noOrder:1,unverified:0});
});
test("legacy fixture differs only in two nullable org fields of distinct customers",()=>{
  const positive=makeAccountingRows("positive"),legacy=makeAccountingRows("legacy-organization");
  assert.deepEqual(compareRows(positive,legacy),["orders","collections"]);
  assert.deepEqual(legacy.orders,positive.orders.map(o=>o.id===201?{...o,organizationId:null}:o));
  assert.deepEqual(legacy.collections,positive.collections.map(c=>c.customerId===22?{...c,organizationId:null}:c));
  assert.deepEqual(classify(legacy),{matched:1,drift:0,noOrder:1,unverified:2});
});
test("expected result metadata is independently matched; unknown case refused",()=>{
  for (const {id,exitCode,...expected} of ACCOUNTING_CASES) {
    assert.deepEqual(classify(makeAccountingRows(id)),expected);
    assert.equal(exitCode,expected.drift||expected.unverified?1:0);
  }
  assert.throws(()=>makeAccountingRows("other"));
});
