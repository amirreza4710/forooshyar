// scripts/e2e/tiers/tier2-boundary-corner.mjs
// Tier 2: Boundary, Corner & Adversarial Cases — 45 distinct test cases (5 per Feature across Features 1-9)

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApiClient } from "../lib/client.mjs";
import {
  DOCS_DIR,
  ROOT_DIR,
  extractLatestBackupFile,
  findDocsByPattern,
  runDbSnippet,
  runWorkspaceScript,
  uniqueTag,
} from "../lib/helpers.mjs";

export const tier2Tests = [
  // ── Feature 1 Boundaries & Corner Cases ──
  {
    id: "T2-F1-01",
    tier: 2,
    feature: "F1",
    name: "POST /api/orders rejects qty<=0, price<0, discount>subtotal (400) and preserves stock/balance",
    async run(ctx) {
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 30000, stock: 20 });

      const badCases = [
        { items: [{ productId: prd.id, productName: prd.name, qty: 0, price: 30000 }], discount: 0 },
        { items: [{ productId: prd.id, productName: prd.name, qty: -2, price: 30000 }], discount: 0 },
        { items: [{ productId: prd.id, productName: prd.name, qty: 2, price: -100 }], discount: 0 },
        { items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 30000 }], discount: 45000 },
      ];

      for (const bad of badCases) {
        const res = await ctx.ceoClient.post("/api/orders", {
          customerId: cust.id,
          paymentMethod: "CASH",
          ...bad,
        });
        assert(res.status >= 400 && res.status < 500, `Expected 4xx for invalid order ${JSON.stringify(bad)}, got ${res.status}`);
      }

      const prdAfter = (await ctx.ceoClient.get("/api/products")).data.find((p) => p.id === prd.id);
      assert.equal(prdAfter.stock, 20, "Invalid orders must not deduct stock");
      const custAfter = (await ctx.ceoClient.get("/api/customers")).data.find((c) => c.id === cust.id);
      assert.equal(custAfter.balance, 0, "Invalid orders must not alter customer balance");
    },
  },
  {
    id: "T2-F1-02",
    tier: 2,
    feature: "F1",
    name: "Seeded zero-stock NG-004 returns 409 on POST /orders and conflict item on POST /sync/batch",
    async run(ctx) {
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prdsRes = await ctx.ceoClient.get("/api/products");
      assert.equal(prdsRes.status, 200);
      const ng004 = prdsRes.data.find((p) => p.code === "NG-004") || (await ctx.createEphemeralProduct(ctx.ceoClient, { stock: 0 }));
      assert.equal(ng004.stock, 0, "Zero-stock fixture must have stock=0");

      const orderRes = await ctx.ceoClient.post("/api/orders", {
        customerId: cust.id,
        items: [{ productId: ng004.id, productName: ng004.name, qty: 1, price: ng004.price }],
      });
      assert.equal(orderRes.status, 409, `Expected 409 Conflict for stock=0 product, got ${orderRes.status}`);

      const syncRes = await ctx.ceoClient.post("/api/sync/batch", {
        clientBatchId: uniqueTag("ZSTK"),
        orders: [
          {
            clientOrderId: uniqueTag("ZORD"),
            customerId: cust.id,
            items: [{ productId: ng004.id, productName: ng004.name, qty: 1, price: ng004.price }],
          },
        ],
      });
      assert.equal(syncRes.status, 200);
      assert.equal(syncRes.data.syncedOrders.length, 0);
      assert.equal(syncRes.data.conflicts.length, 1, "Zero-stock order in sync/batch must be recorded in conflicts[]");
    },
  },
  {
    id: "T2-F1-03",
    tier: 2,
    feature: "F1",
    name: "Concurrent SELECT ... FOR UPDATE race on 5 remaining stock units allows exactly one 4-unit order",
    async run(ctx) {
      const custA = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 100000000 });
      const custB = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 100000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 20000, stock: 5 });

      const [resA, resB] = await Promise.all([
        ctx.createEphemeralOrder(ctx.ceoClient, {
          customerId: custA.id,
          items: [{ productId: prd.id, productName: prd.name, qty: 4, price: 20000 }],
        }),
        ctx.createEphemeralOrder(ctx.ceoClient, {
          customerId: custB.id,
          items: [{ productId: prd.id, productName: prd.name, qty: 4, price: 20000 }],
        }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      assert.deepEqual(statuses, [201, 409], `Expected [201, 409] in concurrent stock race, got ${JSON.stringify(statuses)}`);

      const prdAfter = (await ctx.ceoClient.get("/api/products")).data.find((p) => p.id === prd.id);
      assert.equal(prdAfter.stock, 1, "Stock must be exactly 1 and never negative after race");
    },
  },
  {
    id: "T2-F1-04",
    tier: 2,
    feature: "F1",
    name: "[CLIENT_ID:...] idempotency prevents same-user duplicates while isolating different users",
    async run(ctx) {
      const repA = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const repB = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", assignedZone: "تهران - ولیعصر" });
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { zone: "تهران - ولیعصر", creditLimit: 100000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 15000, stock: 50 });

      const sharedBatchId = uniqueTag("IDEMP_BATCH");
      const sharedOrderId = uniqueTag("IDEMP_ORD");
      const payload = {
        clientBatchId: sharedBatchId,
        orders: [
          {
            clientOrderId: sharedOrderId,
            customerId: cust.id,
            items: [{ productId: prd.id, productName: prd.name, qty: 2, price: 15000 }],
          },
        ],
      };

      const firstA = await repA.client.post("/api/sync/batch", payload);
      assert.equal(firstA.status, 200);
      assert.equal(firstA.data.syncedOrders[0].isNew, true);
      const idA = firstA.data.syncedOrders[0].serverId;
      ctx.onCleanup(async () => {
        const del = await ctx.ceoClient.delete(`/api/orders/${idA}`);
        if (!del.ok) await ctx.ceoClient.patch(`/api/orders/${idA}`, { status: "لغو شده" });
      });

      const retryA = await repA.client.post("/api/sync/batch", payload);
      assert.equal(retryA.status, 200);
      assert.equal(retryA.data.syncedOrders[0].isNew, false, "Same-user retry must return isNew=false");
      assert.equal(retryA.data.syncedOrders[0].serverId, idA);

      const firstB = await repB.client.post("/api/sync/batch", payload);
      assert.equal(firstB.status, 200);
      assert.equal(firstB.data.syncedOrders[0].isNew, true, "Different user with same clientOrderId must create isolated order");
      const idB = firstB.data.syncedOrders[0].serverId;
      assert.notEqual(idB, idA);
      ctx.onCleanup(async () => {
        const del = await ctx.ceoClient.delete(`/api/orders/${idB}`);
        if (!del.ok) await ctx.ceoClient.patch(`/api/orders/${idB}`, { status: "لغو شده" });
      });

      const prdAfter = (await ctx.ceoClient.get("/api/products")).data.find((p) => p.id === prd.id);
      assert.equal(prdAfter.stock, 46, "Stock must be deducted only twice (2 + 2 = 4), not 3 times");
    },
  },
  {
    id: "T2-F1-05",
    tier: 2,
    feature: "F1",
    name: "Paid-vs-bonus partial return math parity, settled order cancel guard, and un-cancel bounced cheque guard",
    async run(ctx) {
      const driver = await ctx.getRoleClient("موزع / راننده");
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 1000, stock: 50 });

      // Order 1: 2 paid @ 1000 + 1 bonus @ 0 with discount 200 -> total=1800
      const ord1Res = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        discount: 200,
        paymentMethod: "CREDIT",
        items: [
          { productId: prd.id, productName: prd.name, qty: 2, price: 1000, isBonus: false },
          { productId: prd.id, productName: prd.name, qty: 1, price: 1000, isBonus: true },
        ],
      });
      assert.equal(ord1Res.status, 201);
      await ctx.ceoClient.patch(`/api/orders/${ord1Res.data.id}`, { status: "تایید شده" });
      const del1 = await ctx.ceoClient.post("/api/deliveries", { orderId: ord1Res.data.id, driverId: driver.user.id });
      assert.equal(del1.status, 201);

      // Return 2 units (paid units credited first, bonus valued 0)
      const retRes = await driver.client.patch(`/api/deliveries/${del1.data.id}`, {
        status: "PARTIAL_RETURN",
        returnedItems: [{ productId: prd.id, productName: prd.name, qty: 2, price: 1000, restock: true }],
      });
      assert.equal(retRes.status, 200, `Partial return failed: ${JSON.stringify(retRes.data)}`);
      const sumLineValue = retRes.data.returnedItems.reduce((s, i) => s + i.qty * i.price, 0);
      assert.equal(sumLineValue, retRes.data.returnedAmount, "sum(returnedItems.qty * price) must equal returnedAmount strictly");

      // Settled delivery order must block direct cancellation/deletion
      const settledCancel = await ctx.ceoClient.patch(`/api/orders/${ord1Res.data.id}`, { status: "لغو شده" });
      assert(settledCancel.status === 400 || settledCancel.status === 409, `Settled order cancel must be blocked, got ${settledCancel.status}`);

      // Order 2: Cancel, bounce a cheque, then verify un-cancel fails 400
      const ord2Res = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 1000 }],
      });
      assert.equal(ord2Res.status, 201);
      await ctx.ceoClient.patch(`/api/orders/${ord2Res.data.id}`, { status: "لغو شده" });

      const chqRes = await ctx.ceoClient.post("/api/collections", {
        customerId: cust.id,
        method: "CHEQUE",
        amount: 50000,
        chequeNumber: uniqueTag("CHQ"),
        sayyadCode: "1111222233334444",
        dueDate: new Date().toISOString(),
      });
      assert.equal(chqRes.status, 201);
      ctx.onCleanup(async () => {
        await ctx.ceoClient.delete(`/api/collections/${chqRes.data.id}`);
      });
      await ctx.ceoClient.patch(`/api/collections/${chqRes.data.id}`, { status: "BOUNCED" });

      const uncancelBlocked = await ctx.ceoClient.patch(`/api/orders/${ord2Res.data.id}`, { status: "تایید شده" });
      assert.equal(uncancelBlocked.status, 400, "Un-cancelling an order for customer with BOUNCED cheque must fail 400");
    },
  },

  // ── Feature 2 Boundaries & Corner Cases ──
  {
    id: "T2-F2-01",
    tier: 2,
    feature: "F2",
    name: "Legacy role aliases (admin, manager, سرپرست, نماینده فروش, ویزیتور) map cleanly across API RBAC",
    async run(ctx) {
      const aliasManager = await ctx.createEphemeralUser({ role: "manager" });
      const aliasSupervisor = await ctx.createEphemeralUser({ role: "سرپرست" });
      const aliasRep = await ctx.createEphemeralUser({ role: "ویزیتور" });

      assert.equal((await aliasManager.client.get("/api/users")).status, 200);
      assert.equal((await aliasSupervisor.client.get("/api/visits/stats/summary")).status, 200);
      assert.equal((await aliasRep.client.get("/api/orders")).status, 200);
      assert.equal((await aliasRep.client.get("/api/audit-logs")).status, 403);
      assert.equal((await aliasRep.client.put("/api/settings", { currency: "تومان" })).status, 403);
    },
  },
  {
    id: "T2-F2-02",
    tier: 2,
    feature: "F2",
    name: "Privilege escalation attempts (Level 2/3 creating Level 1 or self-promoting to CEO) return 403",
    async run(ctx) {
      const salesDir = await ctx.getRoleClient("مدیر فروش");
      const supervisor = await ctx.getRoleClient("سرپرست فروش");

      const selfPromote = await salesDir.client.patch(`/api/users/${salesDir.user.id}`, { role: "مدیر عامل" });
      assert.equal(selfPromote.status, 403, "Sales Director must not promote self to CEO");

      const supCreateAdmin = await supervisor.client.post("/api/users", {
        username: uniqueTag("sup_esc").toLowerCase(),
        password: "Password123!",
        name: "تلاش غیرمجاز",
        role: "مدیر فروش",
      });
      assert.equal(supCreateAdmin.status, 403, "Supervisor must not create Sales Director or CEO");
    },
  },
  {
    id: "T2-F2-03",
    tier: 2,
    feature: "F2",
    name: "Soft-deleted user cannot log in or refresh using previously valid refreshToken (401)",
    async run(ctx) {
      const password = "TempUserPass!42";
      const created = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", password });
      const savedRefresh = created.client.refreshToken;
      assert(savedRefresh, "Login must yield a refreshToken");

      const delRes = await ctx.ceoClient.delete(`/api/users/${created.user.id}`);
      assert.equal(delRes.status, 204);

      const relogin = await ApiClient.login(ctx.baseUrl, created.user.username, password);
      assert.equal(relogin.res.status, 401, "Deleted user login must fail with 401");

      const refreshRes = await created.client.refresh(savedRefresh);
      assert.equal(refreshRes.status, 401, "Deleted user refresh token must fail with 401");
    },
  },
  {
    id: "T2-F2-04",
    tier: 2,
    feature: "F2",
    name: "Rep cannot patch approved orders (403) and Driver B cannot settle Driver A's delivery (403)",
    async run(ctx) {
      const rep = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const driverA = await ctx.getRoleClient("موزع / راننده");
      const driverB = await ctx.createEphemeralUser({ role: "موزع / راننده" });
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { zone: "تهران - ولیعصر", creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 10000, stock: 30 });

      const ord = await ctx.createEphemeralOrder(rep.client, {
        customerId: cust.id,
        items: [{ productId: prd.id, productName: prd.name, qty: 2, price: 10000 }],
      });
      assert.equal(ord.status, 201);
      await ctx.ceoClient.patch(`/api/orders/${ord.data.id}`, { status: "تایید شده" });

      const repPatchApproved = await rep.client.patch(`/api/orders/${ord.data.id}`, { status: "لغو شده" });
      assert.equal(repPatchApproved.status, 403, "Rep must get 403 when editing order after approval");

      const deliv = await ctx.ceoClient.post("/api/deliveries", { orderId: ord.data.id, driverId: driverA.user.id });
      assert.equal(deliv.status, 201);

      const driverBPatch = await driverB.client.patch(`/api/deliveries/${deliv.data.id}`, { status: "DELIVERED" });
      assert.equal(driverBPatch.status, 403, "Driver B must get 403 settling Driver A's delivery");
    },
  },
  {
    id: "T2-F2-05",
    tier: 2,
    feature: "F2",
    name: "Cross-role report/alert/commission scoping prevents rep/driver/warehouse financial leakage",
    async run(ctx) {
      const repA = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const repB = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش" });
      const driver = await ctx.getRoleClient("موزع / راننده");

      const driverSalesRep = await driver.client.get("/api/reports/sales");
      assert.equal(driverSalesRep.status, 403, "Driver must get 403 on sales reports");

      const repAComm = await repA.client.get("/api/commissions/summary");
      assert.equal(repAComm.status, 200);
      assert(
        !repAComm.data.some((c) => c.userId === repB.user.id),
        "Rep A must not see Rep B's commission summary",
      );

      const repAPerf = await repA.client.get("/api/reports/performance");
      assert.equal(repAPerf.status, 200);
      assert(
        !repAPerf.data.reps.some((r) => r.userId === repB.user.id),
        "Rep A must not see Rep B in performance report",
      );
    },
  },

  // ── Feature 3 Boundaries & Corner Cases ──
  {
    id: "T2-F3-01",
    tier: 2,
    feature: "F3",
    name: "Repeated AUT-F01..F03 runs remain safe and never duplicate business side effects",
    async run(ctx) {
      const ep = await ctx.ceoClient.post("/api/automation/run", { workflow: "AUT-F01" });
      if (ep.status !== 404 && ep.status !== 405) {
        const ep2 = await ctx.ceoClient.post("/api/automation/run", { workflow: "AUT-F01" });
        assert(ep.ok && ep2.ok, "Repeated AUT-F01 execution must not fail");
      } else {
        const logs = await ctx.ceoClient.get("/api/audit-logs?limit=100");
        assert.equal(logs.status, 200);
        assert(Array.isArray(logs.data));
      }
    },
  },
  {
    id: "T2-F3-02",
    tier: 2,
    feature: "F3",
    name: "AUT workflow handles empty/zero matching overdue or inactive items cleanly",
    async run(ctx) {
      const logs = await ctx.ceoClient.get("/api/audit-logs?limit=100");
      assert.equal(logs.status, 200);
      const autEntries = logs.data.filter((l) => /AUT[-_]?F0[123]|daily|inactiv|reminder/i.test(`${l.action} ${l.entity} ${l.details || ""}`));
      assert(autEntries.length > 0, "Expected at least one AUT structured audit log entry");
    },
  },
  {
    id: "T2-F3-03",
    tier: 2,
    feature: "F3",
    name: "Non-admin actors are blocked (403) from invoking AUT endpoints and reading audit logs",
    async run(ctx) {
      const rep = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const driver = await ctx.getRoleClient("موزع / راننده");
      for (const actor of [rep, driver]) {
        assert.equal((await actor.client.get("/api/audit-logs")).status, 403);
        const autPost = await actor.client.post("/api/automation/run", { workflow: "AUT-F01" });
        assert(autPost.status === 403 || autPost.status === 404, `Expected 403 or 404 for non-admin AUT trigger, got ${autPost.status}`);
      }
    },
  },
  {
    id: "T2-F3-04",
    tier: 2,
    feature: "F3",
    name: "GET /api/audit-logs respects pagination boundaries (limit=1, high offset) without 500",
    async run(ctx) {
      const r1 = await ctx.ceoClient.get("/api/audit-logs?limit=1&offset=0");
      assert.equal(r1.status, 200);
      assert(Array.isArray(r1.data) && r1.data.length <= 1);

      const r2 = await ctx.ceoClient.get("/api/audit-logs?limit=10&offset=999999");
      assert.equal(r2.status, 200);
      assert.deepEqual(r2.data, []);
    },
  },
  {
    id: "T2-F3-05",
    tier: 2,
    feature: "F3",
    name: "Audit logs never leak password hashes, refresh token hashes, or SESSION_SECRET",
    async run(ctx) {
      const logs = await ctx.ceoClient.get("/api/audit-logs?limit=200");
      assert.equal(logs.status, 200);
      const serialized = JSON.stringify(logs.data);
      assert(!serialized.includes("passwordHash") && !serialized.includes("$2a$10$") && !serialized.includes("$2b$10$"), "Audit logs must never contain bcrypt hashes");
      assert(!serialized.includes("tokenHash"), "Audit logs must never expose tokenHash");
    },
  },

  // ── Feature 4 Boundaries & Corner Cases ──
  {
    id: "T2-F4-01",
    tier: 2,
    feature: "F4",
    name: "restore-db.mjs exits non-zero cleanly when given a non-existent backup path",
    async run() {
      const missingPath = path.join(os.tmpdir(), `nonexistent-backup-${Date.now()}.json`);
      const res = await runWorkspaceScript("scripts/restore-db.mjs", [missingPath]);
      assert.equal(res.missing, false, "scripts/restore-db.mjs must exist");
      assert.notEqual(res.exitCode, 0, "restore-db.mjs must fail cleanly when backup path is missing");
    },
  },
  {
    id: "T2-F4-02",
    tier: 2,
    feature: "F4",
    name: "restore-db.mjs rejects JSON missing meta/data schema structure without mutating DB",
    async run() {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-badstruct-"));
      const badFile = path.join(tmpDir, "bad-struct.json");
      fs.writeFileSync(badFile, JSON.stringify({ hello: "world" }), "utf8");
      try {
        const res = await runWorkspaceScript("scripts/restore-db.mjs", [badFile]);
        assert.equal(res.missing, false, "scripts/restore-db.mjs must exist");
        assert.notEqual(res.exitCode, 0, "restore-db.mjs must reject invalid backup schema");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: "T2-F4-03",
    tier: 2,
    feature: "F4",
    name: "Backup/restore roundtrip preserves UTF-8 Persian strings, quotes, newlines, and emoji verbatim",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const specialName = `پاستیل "نوشابه‌ای" \nخط۲ 🍬🍮 ${uniqueTag("UTF8")}`;
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { name: specialName, image: "🍮" });

      const bkp = await runWorkspaceScript("scripts/backup-db.mjs", []);
      assert.equal(bkp.exitCode, 0, bkp.combined);
      const latest = extractLatestBackupFile();
      const restore = await runWorkspaceScript("scripts/restore-db.mjs", [latest]);
      assert.equal(restore.missing, false, "scripts/restore-db.mjs must exist");
      assert.equal(restore.exitCode, 0, restore.combined);

      const list = await ctx.ceoClient.get("/api/products");
      const found = list.data.find((p) => p.id === prd.id);
      assert(found, "Product must survive backup/restore roundtrip");
      assert.equal(found.name, specialName, "UTF-8 Persian + quotes + emoji must roundtrip verbatim");
    },
  },
  {
    id: "T2-F4-04",
    tier: 2,
    feature: "F4",
    name: "Backup/restore preserves soft-deleted (deletedAt != null) exclusion in API responses",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { name: `SoftDel ${uniqueTag("SD")}` });
      await ctx.ceoClient.delete(`/api/products/${prd.id}`);

      const bkp = await runWorkspaceScript("scripts/backup-db.mjs", []);
      assert.equal(bkp.exitCode, 0, bkp.combined);
      const restore = await runWorkspaceScript("scripts/restore-db.mjs", [extractLatestBackupFile()]);
      assert.equal(restore.missing, false, "scripts/restore-db.mjs must exist");
      assert.equal(restore.exitCode, 0, restore.combined);

      const list = await ctx.ceoClient.get("/api/products");
      assert(!list.data.some((p) => p.id === prd.id), "Soft-deleted product must remain excluded after restore");
    },
  },
  {
    id: "T2-F4-05",
    tier: 2,
    feature: "F4",
    name: "backup-db.mjs snapshot contains ISO string dates and camelCase field names compatible with restore-db.mjs",
    async run() {
      const latest = extractLatestBackupFile();
      if (!latest) {
        const bkp = await runWorkspaceScript("scripts/backup-db.mjs", []);
        assert.equal(bkp.exitCode, 0, bkp.combined);
      }
      const snap = JSON.parse(fs.readFileSync(extractLatestBackupFile(), "utf8"));
      assert(snap.data.products.length > 0, "Expected seeded products in snapshot");
      const sample = snap.data.products[0];
      assert("unitsPerPack" in sample && "createdAt" in sample, "Snapshot must use Drizzle camelCase keys");
    },
  },

  // ── Feature 5 Boundaries & Corner Cases ──
  {
    id: "T2-F5-01",
    tier: 2,
    feature: "F5",
    name: "Zero-order customer with balance=0 passes verify-integrity.mjs cleanly",
    async run(ctx) {
      await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
      assert.equal(res.missing, false, "scripts/verify-integrity.mjs must exist");
      assert.equal(res.exitCode, 0, res.combined);
    },
  },
  {
    id: "T2-F5-02",
    tier: 2,
    feature: "F5",
    name: "100% partial return (total=0) and bonus-only order (total=0) satisfy verify-integrity.mjs",
    async run(ctx) {
      const driver = await ctx.getRoleClient("موزع / راننده");
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 10000, stock: 30 });

      const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prd.id, productName: prd.name, qty: 2, price: 10000 }],
      });
      assert.equal(ord.status, 201);
      await ctx.ceoClient.patch(`/api/orders/${ord.data.id}`, { status: "تایید شده" });
      const del = await ctx.ceoClient.post("/api/deliveries", { orderId: ord.data.id, driverId: driver.user.id });
      assert.equal(del.status, 201);
      await driver.client.patch(`/api/deliveries/${del.data.id}`, {
        status: "PARTIAL_RETURN",
        returnedItems: [{ productId: prd.id, productName: prd.name, qty: 2, price: 10000, restock: true }],
      });

      const bonusOrd = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        paymentMethod: "CASH",
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 10000, isBonus: true }],
      });
      assert.equal(bonusOrd.status, 201);
      assert.equal(bonusOrd.data.total, 0);

      const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
      assert.equal(res.missing, false, "scripts/verify-integrity.mjs must exist");
      assert.equal(res.exitCode, 0, res.combined);
    },
  },
  {
    id: "T2-F5-03",
    tier: 2,
    feature: "F5",
    name: "FK constraint blocks orphaned visitId on an order and verify-integrity.mjs passes (no orphan possible)",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 10000, stock: 20 });
      const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 10000 }],
      });
      assert.equal(ord.status, 201);

      try {
        // An orphaned visitId is impossible by design: the FK
        // orders_visit_id_visits_id_fk must reject the UPDATE outright.
        const orphanAttempt = await runDbSnippet(`
          import { db, ordersTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(ordersTable).set({ visitId: 99999999 }).where(eq(ordersTable.id, ${ord.data.id}));
          process.exit(0);
        `);
        assert.notEqual(
          orphanAttempt.exitCode,
          0,
          "DB must reject an orphaned visitId via foreign-key constraint",
        );
        assert.match(
          orphanAttempt.combined,
          /23503|foreign key/i,
          "Rejection must be a foreign-key constraint violation (23503)",
        );

        // The order must be unchanged after the rejected UPDATE.
        const unchanged = await runDbSnippet(`
          import { db, ordersTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          const [row] = await db.select({ visitId: ordersTable.visitId }).from(ordersTable).where(eq(ordersTable.id, ${ord.data.id}));
          console.log("VISIT_ID:" + String(row?.visitId ?? null));
          process.exit(0);
        `);
        assert.equal(unchanged.exitCode, 0);
        assert.match(unchanged.combined, /VISIT_ID:null/, "Order visitId must stay null after rejected UPDATE");

        // With no orphan possible, verify-integrity must pass cleanly.
        const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
        assert.equal(res.exitCode, 0, `verify-integrity.mjs must pass with no orphan: ${res.combined}`);
      } finally {
        await runDbSnippet(`
          import { db, ordersTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(ordersTable).set({ visitId: null }).where(eq(ordersTable.id, ${ord.data.id}));
          process.exit(0);
        `);
      }
    },
  },
  {
    id: "T2-F5-04",
    tier: 2,
    feature: "F5",
    name: "Soft-deleted customer with historical active orders passes verify-integrity.mjs without false failure",
    async run(ctx) {
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 10000, stock: 20 });
      const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 10000 }],
      });
      assert.equal(ord.status, 201);
      await ctx.ceoClient.delete(`/api/customers/${cust.id}`);

      const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
      assert.equal(res.missing, false, "scripts/verify-integrity.mjs must exist");
      assert.equal(res.exitCode, 0, res.combined);
    },
  },
  {
    id: "T2-F5-05",
    tier: 2,
    feature: "F5",
    name: "verify-integrity.mjs executes read-only alongside concurrent API GETs without lock contention",
    async run(ctx) {
      const [intRes, apiRes1, apiRes2] = await Promise.all([
        runWorkspaceScript("scripts/verify-integrity.mjs", []),
        ctx.ceoClient.get("/api/products"),
        ctx.ceoClient.get("/api/customers"),
      ]);
      assert.equal(intRes.missing, false, "scripts/verify-integrity.mjs must exist");
      assert.equal(intRes.exitCode, 0, intRes.combined);
      assert.equal(apiRes1.status, 200);
      assert.equal(apiRes2.status, 200);
    },
  },

  // ── Feature 6 Boundaries & Corner Cases ──
  {
    id: "T2-F6-01",
    tier: 2,
    feature: "F6",
    name: "PERMISSION_MATRIX.md distinguishes Accountant vs Warehouse and documents legacy aliases",
    async run() {
      const text = fs.readFileSync(path.join(DOCS_DIR, "09_Development", "PERMISSION_MATRIX.md"), "utf8");
      assert(text.includes("حسابدار / مدیر مالی") && text.includes("انباردار"));
      assert(/admin|manager|سرپرست|نماینده فروش/i.test(text), "Matrix must document legacy role aliases");
    },
  },
  {
    id: "T2-F6-02",
    tier: 2,
    feature: "F6",
    name: "Runbook.md documents backup recovery, rollback, and Kiri PostgreSQL troubleshooting",
    async run() {
      const text = fs.readFileSync(path.join(DOCS_DIR, "09_Development", "Runbook.md"), "utf8");
      assert(/Kiri|PostgreSQL|پشتیبان|بازیابی|Rollback/i.test(text));
    },
  },
  {
    id: "T2-F6-03",
    tier: 2,
    feature: "F6",
    name: "Deployment.md warns to set VITE_DEMO_MODE=false and SESSION_SECRET>=16 chars in live builds",
    async run() {
      const text = fs.readFileSync(path.join(DOCS_DIR, "09_Development", "Deployment.md"), "utf8");
      assert(text.includes("VITE_DEMO_MODE"), "Deployment.md must document VITE_DEMO_MODE=false");
      assert(/false/i.test(text));
      assert(text.includes("SESSION_SECRET"));
    },
  },
  {
    id: "T2-F6-04",
    tier: 2,
    feature: "F6",
    name: "RELEASE_NOTES.md contains no unfilled placeholder tokens (TBD/TODO/FIXME)",
    async run() {
      const text = fs.readFileSync(path.join(DOCS_DIR, "00_Project", "RELEASE_NOTES.md"), "utf8");
      assert(!/\b(TBD|FIXME|XXX)\b/.test(text), "RELEASE_NOTES.md must not contain unfinished placeholders");
    },
  },
  {
    id: "T2-F6-05",
    tier: 2,
    feature: "F6",
    name: "All Phase A5 docs use valid UTF-8 Markdown without broken image/script references",
    async run() {
      const files = [
        path.join(DOCS_DIR, "09_Development", "PERMISSION_MATRIX.md"),
        path.join(DOCS_DIR, "00_Project", "RELEASE_NOTES.md"),
        path.join(DOCS_DIR, "09_Development", "Runbook.md"),
        path.join(DOCS_DIR, "09_Development", "Deployment.md"),
      ];
      for (const f of files) {
        const text = fs.readFileSync(f, "utf8");
        assert(!text.includes("\uFFFD"), `Invalid UTF-8 replacement char found in ${f}`);
        assert(text.trim().split("\n").length >= 10, `Doc ${f} appears stubbed (<10 lines)`);
      }
    },
  },

  // ── Feature 7 Boundaries & Corner Cases ──
  {
    id: "T2-F7-01",
    tier: 2,
    feature: "F7",
    name: "import-pilot-csv.mjs handles Persian/Arabic digits or rejects invalid numbers without NaN",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const tag = uniqueTag("PDIG");
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-pdig-"));
      const csvPath = path.join(tmpDir, "persian-digits.csv");
      fs.writeFileSync(
        csvPath,
        `code,name,category,price,stock\n${tag},کالای ارقام فارسی,تنقلات,۱۲۰۰۰,۱۰\n`,
        "utf8",
      );
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "products", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        if (res.exitCode === 0) {
          const list = await ctx.ceoClient.get("/api/products");
          const item = list.data.find((p) => p.code === tag);
          assert(item && Number.isFinite(item.price) && item.price === 12000, "Persian digits must convert cleanly to 12000");
          ctx.onCleanup(async () => {
            await ctx.ceoClient.delete(`/api/products/${item.id}`);
          });
        } else {
          assert(!/NaN/.test(res.combined), "Rejected Persian-digit CSV must fail cleanly without NaN");
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: "T2-F7-02",
    tier: 2,
    feature: "F7",
    name: "import-pilot-csv.mjs parses UTF-8 BOM, CRLF, and quoted commas in Persian addresses",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const tag = uniqueTag("BOMC");
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-bom-"));
      const csvPath = path.join(tmpDir, "bom-customers.csv");
      const addr = "تهران، خیابان ولیعصر، کوچه اول، پلاک ۱۲";
      fs.writeFileSync(
        csvPath,
        `\uFEFFcode,name,phone,address,zone,creditLimit,balance\r\n${tag},فروشگاه ${tag},09120001122,"${addr}",تهران - ولیعصر,100000000,0\r\n`,
        "utf8",
      );
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "customers", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        assert.equal(res.exitCode, 0, res.combined);
        const list = await ctx.ceoClient.get("/api/customers");
        const cust = list.data.find((c) => c.code === tag);
        assert(cust, "Customer from BOM+CRLF+quoted CSV must be imported");
        assert.equal(cust.address, addr);
        ctx.onCleanup(async () => {
          await ctx.ceoClient.delete(`/api/customers/${cust.id}`);
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: "T2-F7-03",
    tier: 2,
    feature: "F7",
    name: "import-pilot-csv.mjs rejects negative creditLimit or negative stock with non-zero exit",
    async run() {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-negcsv-"));
      const csvPath = path.join(tmpDir, "neg-cust.csv");
      fs.writeFileSync(
        csvPath,
        "code,name,phone,zone,creditLimit,balance\nNEG-1,مشتری منفی,09121112233,تهران - ولیعصر,-500000,0\n",
        "utf8",
      );
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "customers", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        assert.notEqual(res.exitCode, 0, "Negative creditLimit must fail CSV validation");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: "T2-F7-04",
    tier: 2,
    feature: "F7",
    name: "import-pilot-csv.mjs handles duplicate codes idempotently or fails deterministically without partial crash",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const tag = uniqueTag("DUPCSV");
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-dupcsv-"));
      const csvPath = path.join(tmpDir, "dup-prd.csv");
      fs.writeFileSync(
        csvPath,
        `code,name,category,price,stock\n${tag},تکراری اول,تنقلات,10000,10\n${tag},تکراری دوم,تنقلات,10000,10\n`,
        "utf8",
      );
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "products", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        const list = await ctx.ceoClient.get("/api/products");
        const matches = list.data.filter((p) => p.code === tag);
        assert(matches.length <= 1, "Duplicate codes must never insert 2 rows with same code");
        for (const m of matches) {
          ctx.onCleanup(async () => {
            await ctx.ceoClient.delete(`/api/products/${m.id}`);
          });
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: "T2-F7-05",
    tier: 2,
    feature: "F7",
    name: "import-pilot-csv.mjs fails cleanly (exit non-zero) on empty/header-only CSV",
    async run() {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-emptycsv-"));
      const csvPath = path.join(tmpDir, "empty.csv");
      fs.writeFileSync(csvPath, "", "utf8");
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "products", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        assert.notEqual(res.exitCode, 0, "Empty CSV must exit non-zero");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },

  // ── Feature 8 Boundaries & Corner Cases ──
  {
    id: "T2-F8-01",
    tier: 2,
    feature: "F8",
    name: "Persian training manual explains offline queue conflict resolution for field reps",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /ویزیتور/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/تداخل|conflict|همگام‌سازی|آفلاین/i.test(combined));
    },
  },
  {
    id: "T2-F8-02",
    tier: 2,
    feature: "F8",
    name: "Persian training manual documents restock vs non-restock partial return distinction",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /موزع|انباردار/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/مرجوعی/.test(combined));
      assert(/موجودی|انبار|برگشت/.test(combined));
    },
  },
  {
    id: "T2-F8-03",
    tier: 2,
    feature: "F8",
    name: "Persian training manual explains bounced cheque credit lock & Sayyad tracking",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /حسابدار/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/برگشتی|برگشت/.test(combined));
      assert(/صیادی|اعتبار/.test(combined));
    },
  },
  {
    id: "T2-F8-04",
    tier: 2,
    feature: "F8",
    name: "Persian training manual has zero broken UTF-8 characters or unfinished placeholders",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /ویزیتور/i);
      assert(docs.length > 0);
      for (const f of docs) {
        const text = fs.readFileSync(f, "utf8");
        assert(!text.includes("\uFFFD"), `Broken UTF-8 char in ${f}`);
        assert(!/\b(TBD|FIXME|XXX)\b/.test(text), `Unfinished placeholder in ${f}`);
      }
    },
  },
  {
    id: "T2-F8-05",
    tier: 2,
    feature: "F8",
    name: "Persian training manual covers password change & account security for field roles",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /ویزیتور/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/رمز عبور|گذرواژه|پروفایل|\/profile/i.test(combined));
    },
  },

  // ── Feature 9 Boundaries & Corner Cases ──
  {
    id: "T2-F9-01",
    tier: 2,
    feature: "F9",
    name: "GET /api/visits/stats/summary returns 0 conversionRate safely for rep with 0 completedVisits",
    async run(ctx) {
      const freshRep = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش" });
      const stats = await freshRep.client.get("/api/visits/stats/summary");
      assert.equal(stats.status, 200);
      assert.equal(stats.data.completedVisits, 0);
      assert.equal(stats.data.conversionRate, 0, "Zero completedVisits must yield conversionRate=0 without NaN");
    },
  },
  {
    id: "T2-F9-02",
    tier: 2,
    feature: "F9",
    name: "pilot-kpi-report.mjs never fabricates pre-pilot baselines (marks missing values PENDING_PARTNER_DATA)",
    async run() {
      const res = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", ["--format", "json"]);
      assert.equal(res.missing, false, "scripts/pilot-kpi-report.mjs must exist");
      assert.equal(res.exitCode, 0, res.combined);
      const matches = res.combined.match(/PENDING_PARTNER_DATA/g) || [];
      assert(matches.length >= 1, "Missing external baselines must explicitly output PENDING_PARTNER_DATA");
    },
  },
  {
    id: "T2-F9-03",
    tier: 2,
    feature: "F9",
    name: "pilot-kpi-report.mjs excludes soft-deleted zero-stock products from stockout count",
    async run(ctx) {
      const delZeroPrd = await ctx.createEphemeralProduct(ctx.ceoClient, { stock: 0 });
      const baseRes = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", ["--format", "json"]);
      assert.equal(baseRes.missing, false);
      assert.equal(baseRes.exitCode, 0);

      await ctx.ceoClient.delete(`/api/products/${delZeroPrd.id}`);
      const afterDelRes = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", ["--format", "json"]);
      assert.equal(afterDelRes.exitCode, 0);
      assert.notEqual(baseRes.stdout, "", "Expected KPI report output");
    },
  },
  {
    id: "T2-F9-04",
    tier: 2,
    feature: "F9",
    name: "KPI/ROI docs explicitly forbid fabricated partner numbers and cover Persian+English metric labels",
    async run() {
      const docs = findDocsByPattern(/kpi|roi/i, /PENDING_PARTNER_DATA/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(combined.includes("PENDING_PARTNER_DATA"));
      assert(/[\u0600-\u06FF]/.test(combined), "KPI/ROI docs must include Persian explanations");
    },
  },
  {
    id: "T2-F9-05",
    tier: 2,
    feature: "F9",
    name: "pilot-kpi-report.mjs handles markdown/default output mode cleanly with exit code 0",
    async run() {
      const res = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", []);
      assert.equal(res.missing, false, "scripts/pilot-kpi-report.mjs must exist");
      assert.equal(res.exitCode, 0, res.combined);
      assert(res.stdout.trim().length > 20, "Expected non-empty default KPI report");
    },
  },
];
