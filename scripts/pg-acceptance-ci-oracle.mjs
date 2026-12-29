// Pure canonical comparison helpers; no network or database execution.
import { isDeepStrictEqual } from "node:util";
import { MANAGED_TABLES, SERIAL_TABLES } from "./pg-acceptance-ci-fixtures.mjs";

const DATE_KEYS = new Set(["createdAt","deletedAt","updatedAt","approvedAt","expiresAt","revokedAt","checkIn","checkOut","startDate","endDate","dueDate","deliveredAt"]);
const snake = s => s.replace(/[A-Z]/g, x => "_" + x.toLowerCase());
const camel = s => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const exactKeys = (obj, keys) => Object.keys(obj ?? {}).sort().join(",") === [...keys].sort().join(",");
function normalizeRow(row, sql) {
  if (!row || typeof row !== "object" || Array.isArray(row)) throw Error("invalid row");
  const out = {};
  for (const [key,value] of Object.entries(row)) {
    const name = sql ? camel(key) : key;
    if (Object.hasOwn(out,name)) throw Error("duplicate normalized column");
    if (DATE_KEYS.has(name) && value !== null) {
      const d = new Date(value);
      if (!Number.isFinite(d.valueOf())) throw Error("invalid timestamp in row");
      out[name] = d.toISOString();
    } else out[name] = value;
  }
  return out;
}
export function canonicalRows(rows, sql = false) {
  if (!exactKeys(rows,MANAGED_TABLES)) throw Error("table manifest differs");
  const normalized = {};
  for (const table of MANAGED_TABLES) {
    const items = rows[table];
    if (!Array.isArray(items) || !items.length) throw Error("empty or missing " + table);
    const key = table === "invoice_sequences" ? "organizationId" : "id";
    const values = items.map(r=>normalizeRow(r,sql));
    if (values.some(r=>!Number.isSafeInteger(r[key])) || new Set(values.map(r=>r[key])).size!==values.length)
      throw Error("invalid or duplicate primary key: " + table);
    normalized[table] = values.sort((a,b)=>a[key]-b[key]);
  }
  return normalized;
}
export function compareRows(expected, observed, observedSql=false) {
  const a = canonicalRows(expected);
  const b = canonicalRows(observed,observedSql);
  return MANAGED_TABLES.filter(table=>!isDeepStrictEqual(a[table],b[table]));
}
export function expectedSequenceState(rows) {
  const normalized = canonicalRows(rows);
  return Object.fromEntries(SERIAL_TABLES.map(t=>[t,{
    lastValue: Math.max(...normalized[t].map(r=>r.id)), isCalled:true,
  }]));
}
export function compareSequenceState(expected, observed) {
  if (!exactKeys(expected,SERIAL_TABLES)||!exactKeys(observed,SERIAL_TABLES)) throw Error("sequence manifest differs");
  return SERIAL_TABLES.filter(t=>{
    const a=expected[t],b=observed[t];
    if (![a,b].every(s=>exactKeys(s,["lastValue","isCalled"])&&Number.isSafeInteger(s.lastValue)&&typeof s.isCalled==="boolean"))
      throw Error("invalid sequence state: "+t);
    return !isDeepStrictEqual(a,b);
  });
}
export function makeSnapshot(rows, createdAt) {
  canonicalRows(rows);
  if (typeof createdAt!=="string" || !Number.isFinite(new Date(createdAt).valueOf())) throw Error("invalid snapshot timestamp");
  const tables=Object.fromEntries(MANAGED_TABLES.map(table=>[table,rows[table].length]));
  return {meta:{createdAt,tables,totalRecords:Object.values(tables).reduce((a,b)=>a+b,0)},data:structuredClone(rows)};
}
export function sqlColumn(name) {
  if (!/^[a-z][A-Za-z0-9]*$/.test(name)) throw Error("invalid schema property name");
  return snake(name);
}
