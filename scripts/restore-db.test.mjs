// scripts/restore-db.test.mjs
// Synthetic in-memory/mock regression tests for scripts/restore-db.mjs (P0 recovery-safety).
// Runs with `node --test` without real PostgreSQL, network, or secrets.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";

// Register an in-memory ESM loader hook for @workspace/db before importing restore-db.mjs.
const mockDbHookSource = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@workspace/db") {
    return { shortCircuit: true, url: "mock://workspace-db" };
  }
  return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
  if (url === "mock://workspace-db") {
    const table = (name) => ({ __tableName: name });
    return {
      shortCircuit: true,
      format: "module",
      source: \`
        export const sql = Object.assign(
          (strings, ...values) => ({ strings, values }),
          { raw: (s) => ({ raw: s }) }
        );
        export const db = {
          transaction: async () => { throw new Error("mock db.transaction not configured"); },
          execute: async () => { throw new Error("mock db.execute not configured"); },
        };
        const t = (name) => ({ __tableName: name });
        export const organizationsTable = t("organizations");
        export const usersTable = t("users");
        export const userOrganizationsTable = t("user_organizations");
        export const invoiceSequencesTable = t("invoice_sequences");
        export const settingsTable = t("settings");
        export const customersTable = t("customers");
        export const productsTable = t("products");
        export const refreshTokensTable = t("refresh_tokens");
        export const visitsTable = t("visits");
        export const ordersTable = t("orders");
        export const targetsTable = t("targets");
        export const collectionsTable = t("collections");
        export const deliveriesTable = t("deliveries");
        export const auditLogsTable = t("audit_logs");
        export const errorEventsTable = t("error_events");
      \`,
    };
  }
  return nextLoad(url, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(mockDbHookSource).toString("base64")}`);

const { INSERT_ORDER } = await import("./db-recovery-manifest.mjs");
const restoreMod = await import("./restore-db.mjs");

function makeValidSnapshot(overrides = {}) {
  const tables = {};
  const data = {};
  for (const name of INSERT_ORDER) {
    tables[name] = 0;
    data[name] = [];
  }
  const snapshot = {
    meta: {
      createdAt: "2026-12-26T00:00:00.000Z",
      tables,
      totalRecords: 0,
    },
    data,
  };
  return { ...snapshot, ...overrides };
}

function createFakeDb({
  liveTables = [...INSERT_ORDER],
  failOnInsertTable = null,
  tamperCountTable = null,
} = {}) {
  const state = {
    events: [],
    committed: false,
    rolledBack: false,
    rowsByTable: Object.fromEntries(INSERT_ORDER.map((t) => [t, [{ id: 999 }]])),
  };

  const makeExecutor = (targetRows) => ({
    execute: async (query) => {
      const raw = query?.raw || (Array.isArray(query?.strings) ? query.strings.join("") : "");
      if (raw.includes("information_schema.tables")) {
        state.events.push("schema_check");
        return { rows: liveTables.map((table_name) => ({ table_name })) };
      }
      if (raw.startsWith("TRUNCATE TABLE")) {
        state.events.push("truncate");
        for (const k of Object.keys(targetRows)) targetRows[k] = [];
        return { rows: [] };
      }
      if (raw.includes("setval(")) {
        state.events.push("reset_sequences");
        return { rows: [{ setval: 1 }] };
      }
      const countMatch = raw.match(/SELECT COUNT\(\*\)::int AS n FROM ([a-z_]+)/);
      if (countMatch) {
        const tableName = countMatch[1];
        state.events.push(`verify_count:${tableName}`);
        const actual = (targetRows[tableName] || []).length;
        const reported = tamperCountTable === tableName ? actual + 1 : actual;
        return { rows: [{ n: reported }] };
      }
      return { rows: [] };
    },
    insert: (tableRef) => ({
      values: async (rows) => {
        const name = tableRef.__tableName;
        state.events.push(`insert:${name}`);
        if (failOnInsertTable === name) {
          throw new Error(`simulated insert failure on ${name}`);
        }
        targetRows[name] = rows.map((r) => ({ ...r }));
      },
    }),
  });

  const db = {
    transaction: async (fn) => {
      const staged = structuredClone(state.rowsByTable);
      const tx = makeExecutor(staged);
      try {
        const result = await fn(tx);
        state.rowsByTable = staged;
        state.committed = true;
        return result;
      } catch (err) {
        state.rolledBack = true;
        throw err;
      }
    },
    execute: async () => {
      throw new Error("outside-transaction db.execute must not be used for restore verification");
    },
  };

  return { db, state };
}

const VALID_LOCAL_ENV = {
  DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/farakhorasan_test",
  NODE_ENV: "test",
  RESTORE_DISPOSABLE_TARGET: "1",
};
const VALID_LOCAL_CONFIRM = "--confirm-target=127.0.0.1/farakhorasan_test";

test("1. target/environment guard fails closed on absent/ambiguous env, unknown target, or any remote/override attempt", () => {
  assert.equal(typeof restoreMod.validateTargetEnvironment, "function");

  // Missing / invalid / unsupported URL / missing db name
  assert.match(restoreMod.validateTargetEnvironment({}), /DATABASE_URL/);
  assert.match(restoreMod.validateTargetEnvironment({ DATABASE_URL: "not-a-valid-url" }), /invalid/i);
  assert.match(
    restoreMod.validateTargetEnvironment({
      DATABASE_URL: "mysql://user:pass@127.0.0.1:3306/farakhorasan_test",
      NODE_ENV: "test",
      RESTORE_DISPOSABLE_TARGET: "1",
    }, [VALID_LOCAL_CONFIRM]),
    /protocol/i,
  );
  assert.match(
    restoreMod.validateTargetEnvironment({
      DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/",
      NODE_ENV: "test",
      RESTORE_DISPOSABLE_TARGET: "1",
    }),
    /database name/i,
  );

  // Production always fails closed
  assert.match(
    restoreMod.validateTargetEnvironment({
      DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/farakhorasan_test",
      NODE_ENV: "production",
      RESTORE_DISPOSABLE_TARGET: "1",
    }, [VALID_LOCAL_CONFIRM]),
    /production/i,
  );

  // Absent or ambiguous NODE_ENV (undefined, empty, development, staging) must fail closed even on localhost with confirm-target
  for (const badEnv of [undefined, "", "development", "staging", "local"]) {
    assert.match(
      restoreMod.validateTargetEnvironment(
        {
          DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/farakhorasan_test",
          ...(badEnv !== undefined ? { NODE_ENV: badEnv } : {}),
          RESTORE_DISPOSABLE_TARGET: "1",
        },
        [VALID_LOCAL_CONFIRM],
      ),
      /NODE_ENV|test/i,
    );
  }

  // Localhost + NODE_ENV=test alone without RESTORE_DISPOSABLE_TARGET=1 must fail closed
  assert.match(
    restoreMod.validateTargetEnvironment(
      {
        DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/farakhorasan_test",
        NODE_ENV: "test",
      },
      [VALID_LOCAL_CONFIRM],
    ),
    /RESTORE_DISPOSABLE_TARGET|disposable/i,
  );

  // Unknown/unconfirmed target on localhost must fail closed even with NODE_ENV=test and RESTORE_DISPOSABLE_TARGET=1
  assert.match(
    restoreMod.validateTargetEnvironment(VALID_LOCAL_ENV, []),
    /--confirm-target/i,
  );
  assert.match(
    restoreMod.validateTargetEnvironment(VALID_LOCAL_ENV, ["--confirm-target=127.0.0.1/wrong_db"]),
    /--confirm-target/i,
  );

  // Permissive remote override is removed: remote and ambiguous hosts must unconditionally fail closed
  for (const nonLocalHost of ["db.prod.example.com", "db", "postgres", "10.0.1.50"]) {
    assert.match(
      restoreMod.validateTargetEnvironment(
        {
          DATABASE_URL: `postgresql://user:pass@${nonLocalHost}:5432/farakhorasan_test`,
          NODE_ENV: "test",
          RESTORE_DISPOSABLE_TARGET: "1",
          RESTORE_ALLOW_REMOTE: "1",
        },
        [`--confirm-target=${nonLocalHost}/farakhorasan_test`],
      ),
      /remote|non-local|loopback/i,
    );
  }

  // Only loopback + NODE_ENV=test + RESTORE_DISPOSABLE_TARGET=1 + exact --confirm-target passes
  assert.equal(restoreMod.validateTargetEnvironment(VALID_LOCAL_ENV, [VALID_LOCAL_CONFIRM]), null);
});

test("2. --seed mode is safely refused before any DB transaction or truncation", async () => {
  assert.equal(typeof restoreMod.runRestoreCli, "function");
  const { db, state } = createFakeDb();
  const beforeRows = structuredClone(state.rowsByTable);
  const exitCode = await restoreMod.runRestoreCli(["--seed", VALID_LOCAL_CONFIRM], {
    env: VALID_LOCAL_ENV,
    dbClient: db,
  });
  assert.notEqual(exitCode, 0);
  assert.deepEqual(state.events, []);
  assert.equal(state.committed, false);
  assert.deepEqual(state.rowsByTable, beforeRows);
});

test("3. validateSnapshot rejects missing/extra tables, missing createdAt, mismatched totalRecords, non-integer counts, and invalid timestamps", () => {
  assert.equal(typeof restoreMod.validateSnapshot, "function");

  const missingDataTable = makeValidSnapshot();
  delete missingDataTable.data.orders;
  assert.match(restoreMod.validateSnapshot(missingDataTable), /missing required table/i);

  const missingMetaTable = makeValidSnapshot();
  delete missingMetaTable.meta.tables.orders;
  assert.match(restoreMod.validateSnapshot(missingMetaTable), /missing required table/i);

  const extraData = makeValidSnapshot();
  extraData.data.rogue_table = [];
  assert.match(restoreMod.validateSnapshot(extraData), /unknown|unexpected/i);

  const extraMeta = makeValidSnapshot();
  extraMeta.meta.tables.rogue_table = 0;
  assert.match(restoreMod.validateSnapshot(extraMeta), /unknown|unexpected/i);

  const missingCreatedAt = makeValidSnapshot();
  delete missingCreatedAt.meta.createdAt;
  assert.match(restoreMod.validateSnapshot(missingCreatedAt), /createdAt/i);

  const badTotal = makeValidSnapshot();
  badTotal.meta.totalRecords = 99;
  assert.match(restoreMod.validateSnapshot(badTotal), /totalRecords/i);

  const floatCount = makeValidSnapshot();
  floatCount.meta.tables.organizations = 1.5;
  assert.ok(restoreMod.validateSnapshot(floatCount));

  const badDate = makeValidSnapshot();
  badDate.data.organizations = [{ id: 1, name: "Org", createdAt: "not-a-date" }];
  badDate.meta.tables.organizations = 1;
  badDate.meta.totalRecords = 1;
  assert.match(restoreMod.validateSnapshot(badDate), /timestamp|date/i);
});

test("4. restore fails closed on schema drift (extra unmanaged or missing tables) BEFORE truncate", async () => {
  for (const liveTables of [
    [...INSERT_ORDER, "unexpected_legacy_table"],
    INSERT_ORDER.filter((t) => t !== "orders"),
  ]) {
    const { db, state } = createFakeDb({ liveTables });
    const beforeRows = structuredClone(state.rowsByTable);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fy-r3-p0-"));
    const snapPath = path.join(tmpDir, "snap.json");
    fs.writeFileSync(snapPath, JSON.stringify(makeValidSnapshot()), "utf8");
    try {
      const exitCode = await restoreMod.runRestoreCli([snapPath, VALID_LOCAL_CONFIRM], {
        env: VALID_LOCAL_ENV,
        dbClient: db,
      });
      assert.notEqual(exitCode, 0);
      assert.ok(state.events.includes("schema_check"));
      assert.ok(!state.events.includes("truncate"), "truncate must NOT run on schema drift");
      assert.equal(state.committed, false);
      assert.deepEqual(state.rowsByTable, beforeRows);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

test("5. verifyCounts runs pre-commit inside tx and rolls back all pre-existing synthetic rows if count verification fails", async () => {
  const { db, state } = createFakeDb({
    tamperCountTable: "organizations",
  });
  const beforeRows = structuredClone(state.rowsByTable);
  const snap = makeValidSnapshot();
  snap.data.organizations = [{ id: 1, name: "Org", createdAt: "2026-12-26T00:00:00.000Z" }];
  snap.meta.tables.organizations = 1;
  snap.meta.totalRecords = 1;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fy-r3-p0-"));
  const snapPath = path.join(tmpDir, "snap.json");
  fs.writeFileSync(snapPath, JSON.stringify(snap), "utf8");
  try {
    const exitCode = await restoreMod.runRestoreCli([snapPath, VALID_LOCAL_CONFIRM], {
      env: VALID_LOCAL_ENV,
      dbClient: db,
    });
    assert.notEqual(exitCode, 0);
    assert.ok(state.events.includes("verify_count:organizations"));
    assert.equal(state.rolledBack, true);
    assert.equal(state.committed, false);
    assert.deepEqual(state.rowsByTable, beforeRows);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("6. failure during mocked insert after truncate rolls back and preserves all pre-existing synthetic rows across all tables", async () => {
  const { db, state } = createFakeDb({
    failOnInsertTable: "orders",
  });
  state.rowsByTable.organizations = [
    { id: 901, name: "Existing Org A", code: "ORG-A" },
    { id: 902, name: "Existing Org B", code: "ORG-B" },
  ];
  state.rowsByTable.orders = [
    { id: 7001, orgId: 901, total: 250000, status: "CONFIRMED" },
  ];
  const beforeRows = structuredClone(state.rowsByTable);

  const snap = makeValidSnapshot();
  snap.data.organizations = [{ id: 1, name: "New Org", createdAt: "2026-12-26T00:00:00.000Z" }];
  snap.data.orders = [{ id: 10, total: 5000, createdAt: "2026-12-26T00:00:00.000Z" }];
  snap.meta.tables.organizations = 1;
  snap.meta.tables.orders = 1;
  snap.meta.totalRecords = 2;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fy-r3-p0-"));
  const snapPath = path.join(tmpDir, "snap.json");
  fs.writeFileSync(snapPath, JSON.stringify(snap), "utf8");
  try {
    const exitCode = await restoreMod.runRestoreCli([snapPath, VALID_LOCAL_CONFIRM], {
      env: VALID_LOCAL_ENV,
      dbClient: db,
    });
    assert.notEqual(exitCode, 0);
    assert.ok(state.events.includes("truncate"), "truncate ran inside tx before failing insert");
    assert.ok(state.events.includes("insert:organizations"), "earlier table insert ran before failing insert");
    assert.ok(state.events.includes("insert:orders"), "failing insert was attempted");
    assert.equal(state.rolledBack, true);
    assert.equal(state.committed, false);
    assert.deepEqual(state.rowsByTable, beforeRows);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("7. valid file-restore succeeds transactionally with schema check before truncate and count check before commit", async () => {
  const { db, state } = createFakeDb();
  const snap = makeValidSnapshot();
  snap.data.organizations = [{ id: 1, name: "Org", createdAt: "2026-12-26T00:00:00.000Z" }];
  snap.meta.tables.organizations = 1;
  snap.meta.totalRecords = 1;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fy-r3-p0-"));
  const snapPath = path.join(tmpDir, "snap.json");
  fs.writeFileSync(snapPath, JSON.stringify(snap), "utf8");
  try {
    const exitCode = await restoreMod.runRestoreCli([snapPath, VALID_LOCAL_CONFIRM], {
      env: VALID_LOCAL_ENV,
      dbClient: db,
    });
    assert.equal(exitCode, 0);
    assert.equal(state.committed, true);
    const schemaIdx = state.events.indexOf("schema_check");
    const truncIdx = state.events.indexOf("truncate");
    const verifyIdx = state.events.indexOf("verify_count:organizations");
    assert.ok(schemaIdx !== -1 && truncIdx !== -1 && verifyIdx !== -1);
    assert.ok(schemaIdx < truncIdx, "schema_check must run before truncate");
    assert.ok(truncIdx < verifyIdx, "verify_count must run after truncate/insert inside tx");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
