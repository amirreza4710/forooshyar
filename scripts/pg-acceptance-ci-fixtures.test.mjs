import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MANAGED_TABLES, SERIAL_TABLES, makeSyntheticRows } from "./pg-acceptance-ci-fixtures.mjs";
const schemaFiles = [
  "organizations", "users", "settings", "customers", "products", "visits",
  "orders", "targets", "collections", "deliveries", "audit", "error-events",
];
const schemaColumns = new Map();
for (const file of schemaFiles) {
  const source = readFileSync(new URL("../lib/db/src/schema/" + file + ".ts", import.meta.url), "utf8");
  for (const match of source.matchAll(/pgTable\("([a-z_]+)", \{\n([\s\S]*?)\n\}/g)) {
    const columns = [...match[2].matchAll(/^  (\w+):\s/mg)].map(x => x[1]);
    schemaColumns.set(match[1], columns.sort());
  }
}
test("all fifteen tables and every schema property are represented", () => {
  assert.deepEqual([...schemaColumns.keys()].sort(), [...MANAGED_TABLES].sort());
  assert.equal(SERIAL_TABLES.length, 14);
  for (const tag of ["baseline", "snapshot"]) {
    const rows = makeSyntheticRows(tag);
    for (const table of MANAGED_TABLES) {
      assert.ok(rows[table].length > 0);
      for (const row of rows[table]) {
        assert.deepEqual(Object.keys(row).sort(), schemaColumns.get(table), table);
        assert.equal(Object.values(row).some(x => x === undefined), false);
      }
    }
  }
});
test("baseline and snapshot are deterministic yet differ in every managed table", () => {
  const baseline = makeSyntheticRows("baseline");
  const snapshot = makeSyntheticRows("snapshot");
  assert.deepEqual(baseline, makeSyntheticRows("baseline"));
  assert.deepEqual(snapshot, makeSyntheticRows("snapshot"));
  for (const table of MANAGED_TABLES) {
    assert.notDeepEqual(baseline[table], snapshot[table], table);
  }
});
test("foreign references point to known same-organization records", () => {
  for (const tag of ["baseline", "snapshot"]) {
    const rows = makeSyntheticRows(tag);
    const orgIds = new Set(rows.organizations.map(r => r.id));
    assert.equal(orgIds.size, 2);
    const maps = Object.fromEntries(MANAGED_TABLES.map(t => [t,
      new Map(rows[t].map(r => [r.id ?? r.organizationId, r]))]));
    for (const table of MANAGED_TABLES) {
      for (const r of rows[table]) {
        if (r.organizationId != null) assert.ok(orgIds.has(r.organizationId), table);
        for (const [key, parent] of [["userId","users"],["customerId","customers"],["orderId","orders"],["visitId","visits"],["driverId","users"]]) {
          if (r[key] == null) continue;
          const p = maps[parent].get(r[key]);
          assert.ok(p, table + " " + key);
          if (r.organizationId != null) assert.equal(p.organizationId, r.organizationId);
        }
        if (table === "orders") for (const item of r.items) {
          assert.equal(maps.products.get(item.productId)?.organizationId, r.organizationId);
        }
      }
    }
  }
});
test("synthetic-only API has no arbitrary tags; fixtures are independent copies", () => {
  assert.throws(() => makeSyntheticRows("other"));
  const a = makeSyntheticRows("baseline");
  const b = makeSyntheticRows("baseline");
  a.organizations[0].name = "changed";
  assert.notEqual(a.organizations[0].name, b.organizations[0].name);
});
