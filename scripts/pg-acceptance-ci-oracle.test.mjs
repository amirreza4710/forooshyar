import test from "node:test";
import assert from "node:assert/strict";
import { makeSyntheticRows,MANAGED_TABLES,SERIAL_TABLES } from "./pg-acceptance-ci-fixtures.mjs";
import { canonicalRows,compareRows,expectedSequenceState,compareSequenceState,makeSnapshot,sqlColumn } from "./pg-acceptance-ci-oracle.mjs";
const rows=()=>makeSyntheticRows("baseline");
test("independent row oracle ignores row ordering but not content or columns",()=>{
  const a=rows(), b=rows();
  for(const table of MANAGED_TABLES)b[table].reverse();
  assert.deepEqual(compareRows(a,b),[]);
  b.customers[0].balance++;
  assert.deepEqual(compareRows(a,b),["customers"]);
  b.products[0].extra=null;
  assert.deepEqual(compareRows(a,b),["customers","products"]);
});
test("SQL snake-case and PostgreSQL timestamp offset normalize to pinned schema",()=>{
  const a=rows();
  const sql=Object.fromEntries(MANAGED_TABLES.map(t=>[t,a[t].map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[sqlColumn(k),typeof v==="string"&&v.includes("T10:00:00.000Z")?v.replace(".000Z","+00:00"):v])))]));
  assert.deepEqual(compareRows(a,sql,true),[]);
});
test("missing table, empty fixture, or duplicate keys cannot pass",()=>{
  const a=rows();delete a.orders;assert.throws(()=>canonicalRows(a));
  const b=rows();b.orders=[];assert.throws(()=>canonicalRows(b));
  const c=rows();c.orders.push(c.orders[0]);assert.throws(()=>canonicalRows(c));
});
test("sequence oracle detects difference including is_called and missing state",()=>{
  const a=expectedSequenceState(rows()), b=structuredClone(a);
  assert.equal(Object.keys(a).length,14);assert.deepEqual(compareSequenceState(a,b),[]);
  b.orders.isCalled=false;assert.deepEqual(compareSequenceState(a,b),["orders"]);
  delete b.orders;assert.throws(()=>compareSequenceState(a,b));
});
test("snapshot metadata derives exact table counts and doesn't alias fixture",()=>{
  const a=rows(),s=makeSnapshot(a,"2026-01-15T10:00:00.000Z");
  assert.equal(Object.keys(s.meta.tables).length,15);
  assert.equal(s.meta.totalRecords,29);
  s.data.customers[0].name="changed";
  assert.notEqual(a.customers[0].name,s.data.customers[0].name);
  assert.throws(()=>makeSnapshot(a,"invalid"));
});
