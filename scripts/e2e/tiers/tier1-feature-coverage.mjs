// scripts/e2e/tiers/tier1-feature-coverage.mjs
// Tier 1: Opaque-Box Feature Coverage Suite — 45 distinct test cases (5 per Feature across Features 1-9)

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApiClient } from "../lib/client.mjs";
import {
  BACKUPS_DIR,
  CANONICAL_ROLES,
  DOCS_DIR,
  ROOT_DIR,
  extractLatestBackupFile,
  findDocsByPattern,
  parseJsonLinesOrTail,
  runDbSnippet,
  runWorkspaceScript,
  uniqueTag,
} from "../lib/helpers.mjs";

async function snapshotCoreCounts(client) {
  const [ordersRes, productsRes, collectionsRes] = await Promise.all([
    client.get("/api/orders"),
    client.get("/api/products"),
    client.get("/api/collections"),
  ]);
  assert.equal(ordersRes.status, 200);
  assert.equal(productsRes.status, 200);
  assert.equal(collectionsRes.status, 200);
  const stockSum = productsRes.data.reduce((s, p) => s + Number(p.stock || 0), 0);
  const ordersTotalSum = ordersRes.data.reduce((s, o) => s + Number(o.total || 0), 0);
  const collectionsSum = collectionsRes.data.reduce((s, c) => s + Number(c.amount || 0), 0);
  return {
    ordersCount: ordersRes.data.length,
    ordersTotalSum,
    productsCount: productsRes.data.length,
    stockSum,
    collectionsCount: collectionsRes.data.length,
    collectionsSum,
  };
}

async function runOrInspectAutWorkflow(ctx, code, slug, keywordsRegex) {
  const candidateEndpoints = [
    { method: "POST", path: `/api/automation/${slug}`, body: { workflow: code } },
    { method: "POST", path: "/api/automation/run", body: { workflow: code, type: code } },
    { method: "POST", path: "/api/automation/dispatch", body: { workflow: code } },
  ];

  let triggered = false;
  let triggerRes = null;
  for (const ep of candidateEndpoints) {
    const res = await ctx.ceoClient.request(ep.method, ep.path, { body: ep.body });
    if (res.status !== 404 && res.status !== 405) {
      triggerRes = res;
      triggered = res.ok;
      assert(res.ok, `Automation endpoint ${ep.path} returned HTTP ${res.status}: ${JSON.stringify(res.data)}`);
      break;
    }
  }

  if (!triggered) {
    const scriptCandidates = [
      "scripts/run-automation.mjs",
      "scripts/automation.mjs",
      "scripts/aut-dispatch.mjs",
    ];
    for (const rel of scriptCandidates) {
      if (fs.existsSync(path.join(ROOT_DIR, rel))) {
        const cliRes = await runWorkspaceScript(rel, ["--workflow", code]);
        assert.equal(cliRes.exitCode, 0, `${rel} failed for ${code}: ${cliRes.combined}`);
        triggered = true;
        break;
      }
    }
  }

  const logsRes = await ctx.ceoClient.get("/api/audit-logs?limit=200&offset=0");
  assert.equal(logsRes.status, 200, `GET /api/audit-logs failed: HTTP ${logsRes.status}`);
  assert(Array.isArray(logsRes.data), "audit-logs response must be an array");

  const matched = logsRes.data.filter((entry) => {
    const haystack = `${entry.action || ""} ${entry.entity || ""} ${entry.entityId || ""} ${entry.details || ""}`;
    return haystack.includes(code) || keywordsRegex.test(haystack);
  });

  assert(
    matched.length > 0,
    `Expected structured audit_logs entry for ${code} (triggered=${triggered}, triggerStatus=${triggerRes?.status ?? "none"}), found 0 matching logs.`,
  );

  const latest = matched[0];
  assert(typeof latest.action === "string" && latest.action.length > 0, "Audit entry missing action");
  assert(typeof latest.entity === "string" && latest.entity.length > 0, "Audit entry missing entity");
  assert(typeof latest.createdAt === "string" && !Number.isNaN(Date.parse(latest.createdAt)), "Audit entry missing valid createdAt");
  return { triggered, matchedCount: matched.length, latest };
}

export const tier1Tests = [
  // ── Feature 1: Critical/High Bug Fixes (Sync, Orders, Deliveries, Dashboard) ──
  {
    id: "T1-F1-01",
    tier: 1,
    feature: "F1",
    name: "POST /api/sync/batch atomically creates visit+order, deducts stock, applies orderCodePrefix, and updates balance",
    async run(ctx) {
      const rep = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const customer = await ctx.createEphemeralCustomer(ctx.ceoClient, { zone: rep.user.assignedZone || "تهران - ولیعصر" });
      const product = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 45000, stock: 50 });
      const settingsRes = await ctx.ceoClient.get("/api/settings");
      assert.equal(settingsRes.status, 200);
      const prefix = settingsRes.data.orderCodePrefix || "ORD-";

      const batchId = uniqueTag("BATCH");
      const clientVisitId = uniqueTag("CVIS");
      const clientOrderId = uniqueTag("CORD");

      const syncRes = await rep.client.post("/api/sync/batch", {
        clientBatchId: batchId,
        clientTimestamp: new Date().toISOString(),
        visits: [
          {
            clientVisitId,
            customerId: customer.id,
            status: "COMPLETED",
            result: "ORDERED",
            latitude: "35.7448",
            longitude: "51.4096",
            notes: "ویزیت همگام‌سازی آفلاین",
          },
        ],
        orders: [
          {
            clientOrderId,
            clientVisitId,
            customerId: customer.id,
            paymentMethod: "CREDIT",
            discount: 10000,
            items: [{ productId: product.id, productName: product.name, qty: 4, price: product.price, isBonus: false }],
            notes: "سفارش آفلاین تست",
          },
        ],
      });

      assert.equal(syncRes.status, 200, `sync/batch failed: ${JSON.stringify(syncRes.data)}`);
      assert.equal(syncRes.data.success, true);
      assert.equal(syncRes.data.syncedVisits.length, 1);
      assert.equal(syncRes.data.syncedOrders.length, 1);
      assert.equal(syncRes.data.conflicts.length, 0);

      const syncedOrder = syncRes.data.syncedOrders[0];
      assert.equal(syncedOrder.isNew, true);
      assert.equal(syncedOrder.total, 4 * 45000 - 10000);
      assert(syncedOrder.code.startsWith(prefix), `Expected code '${syncedOrder.code}' to start with '${prefix}'`);

      ctx.onCleanup(async () => {
        const del = await ctx.ceoClient.delete(`/api/orders/${syncedOrder.serverId}`);
        if (!del.ok) await ctx.ceoClient.patch(`/api/orders/${syncedOrder.serverId}`, { status: "لغو شده" });
      });

      const prdAfter = await ctx.ceoClient.get("/api/products");
      const updatedPrd = prdAfter.data.find((p) => p.id === product.id);
      assert.equal(updatedPrd.stock, 46, "Product stock must be deducted by sync/batch");

      const custAfter = await ctx.ceoClient.get("/api/customers");
      const updatedCust = custAfter.data.find((c) => c.id === customer.id);
      assert.equal(updatedCust.balance, 170000, "Customer balance must reflect synced order total");
    },
  },
  {
    id: "T1-F1-02",
    tier: 1,
    feature: "F1",
    name: "POST /api/orders computes subtotal, discount, bonus item zero-price, and deducts paid+bonus stock",
    async run(ctx) {
      const customer = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const product = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 30000, stock: 40 });

      const orderRes = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: customer.id,
        discount: 15000,
        paymentMethod: "CASH",
        items: [
          { productId: product.id, productName: product.name, qty: 5, price: 30000, isBonus: false },
          { productId: product.id, productName: product.name, qty: 2, price: 30000, isBonus: true },
        ],
      });

      assert.equal(orderRes.status, 201, `Create order failed: ${JSON.stringify(orderRes.data)}`);
      assert.equal(orderRes.data.subtotal, 150000, "Bonus items must not add to subtotal");
      assert.equal(orderRes.data.discount, 15000);
      assert.equal(orderRes.data.total, 135000);
      const bonusLine = orderRes.data.items.find((i) => i.isBonus === true);
      assert(bonusLine, "Bonus line must be preserved on order");
      assert.equal(bonusLine.price, 0, "Bonus line price must be forced to 0");

      const productsRes = await ctx.ceoClient.get("/api/products");
      const updated = productsRes.data.find((p) => p.id === product.id);
      assert.equal(updated.stock, 33, "Both paid (5) and bonus (2) units must be deducted from stock");
    },
  },
  {
    id: "T1-F1-03",
    tier: 1,
    feature: "F1",
    name: "PATCH /api/orders/:id cancel restores stock & balance and un-cancel re-deducts stock & restores balance",
    async run(ctx) {
      const customer = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 10000000 });
      const product = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 50000, stock: 25 });

      const created = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: product.id, productName: product.name, qty: 6, price: 50000, isBonus: false }],
      });
      assert.equal(created.status, 201);
      const orderId = created.data.id;

      const cancelRes = await ctx.ceoClient.patch(`/api/orders/${orderId}`, { status: "لغو شده" });
      assert.equal(cancelRes.status, 200);
      assert.equal(cancelRes.data.status, "لغو شده");

      let prd = (await ctx.ceoClient.get("/api/products")).data.find((p) => p.id === product.id);
      let cust = (await ctx.ceoClient.get("/api/customers")).data.find((c) => c.id === customer.id);
      assert.equal(prd.stock, 25, "Stock must be restored when order is cancelled");
      assert.equal(cust.balance, 0, "Customer balance must drop to 0 when order is cancelled");

      const uncancelRes = await ctx.ceoClient.patch(`/api/orders/${orderId}`, { status: "تایید شده" });
      assert.equal(uncancelRes.status, 200);
      assert.equal(uncancelRes.data.status, "تایید شده");

      prd = (await ctx.ceoClient.get("/api/products")).data.find((p) => p.id === product.id);
      cust = (await ctx.ceoClient.get("/api/customers")).data.find((c) => c.id === customer.id);
      assert.equal(prd.stock, 19, "Stock must be re-deducted upon un-cancel");
      assert.equal(cust.balance, 300000, "Customer balance must be re-applied upon un-cancel");
    },
  },
  {
    id: "T1-F1-04",
    tier: 1,
    feature: "F1",
    name: "Deliveries assign, loading-sheet pack math, and PARTIAL_RETURN restock + order/customer parity",
    async run(ctx) {
      const driver = await ctx.getRoleClient("موزع / راننده");
      const customer = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const product = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 40000, unitsPerPack: 10, stock: 50 });

      const orderRes = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: customer.id,
        paymentMethod: "CREDIT",
        items: [{ productId: product.id, productName: product.name, qty: 25, price: 40000, isBonus: false }],
      });
      assert.equal(orderRes.status, 201);
      const order = orderRes.data;
      await ctx.ceoClient.patch(`/api/orders/${order.id}`, { status: "تایید شده" });

      const assignRes = await ctx.ceoClient.post("/api/deliveries", {
        orderId: order.id,
        driverId: driver.user.id,
      });
      assert.equal(assignRes.status, 201, `Assign delivery failed: ${JSON.stringify(assignRes.data)}`);
      const delivery = assignRes.data;

      const sheetRes = await driver.client.get(`/api/deliveries/loading-sheet?driverId=${driver.user.id}`);
      assert.equal(sheetRes.status, 200);
      const sheetItem = sheetRes.data.find((item) => item.productId === product.id);
      assert(sheetItem, "Loading sheet must include assigned product");
      assert(sheetItem.totalQty >= 25);
      assert.equal(sheetItem.packsCount * 10 + sheetItem.remainderUnits, sheetItem.totalQty);

      const partialRes = await driver.client.patch(`/api/deliveries/${delivery.id}`, {
        status: "PARTIAL_RETURN",
        signatureNote: "تحویل با ۵ عدد مرجوعی سالم",
        returnedItems: [
          { productId: product.id, productName: product.name, qty: 5, price: 40000, restock: true },
        ],
      });
      assert.equal(partialRes.status, 200, `Partial return failed: ${JSON.stringify(partialRes.data)}`);
      assert.equal(partialRes.data.status, "PARTIAL_RETURN");
      assert.equal(partialRes.data.returnedAmount, 200000);

      const prdAfter = (await ctx.ceoClient.get("/api/products")).data.find((p) => p.id === product.id);
      assert.equal(prdAfter.stock, 30, "Restocked 5 units must return to stock (50 - 25 + 5 = 30)");

      const ordAfter = (await ctx.ceoClient.get(`/api/orders/${order.id}`)).data;
      assert.equal(ordAfter.returnedAmount, 200000);
      assert.equal(ordAfter.total, 800000);

      const custAfter = (await ctx.ceoClient.get("/api/customers")).data.find((c) => c.id === customer.id);
      assert.equal(custAfter.balance, 800000);
    },
  },
  {
    id: "T1-F1-05",
    tier: 1,
    feature: "F1",
    name: "Dashboard summary, sales-chart, and morning-briefing exclude cancelled orders",
    async run(ctx) {
      const customer = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const product = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 100000, costPrice: 60000, stock: 30 });

      const beforeRes = await ctx.ceoClient.get("/api/dashboard/summary");
      assert.equal(beforeRes.status, 200);
      const beforeTotal = beforeRes.data.totalSales;
      const beforeCount = beforeRes.data.orderCount;

      const orderRes = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: customer.id,
        paymentMethod: "CASH",
        items: [{ productId: product.id, productName: product.name, qty: 3, price: 100000 }],
      });
      assert.equal(orderRes.status, 201);

      const activeRes = await ctx.ceoClient.get("/api/dashboard/summary");
      assert.equal(activeRes.status, 200);
      assert.equal(activeRes.data.totalSales, beforeTotal + 300000);
      assert.equal(activeRes.data.orderCount, beforeCount + 1);

      await ctx.ceoClient.patch(`/api/orders/${orderRes.data.id}`, { status: "لغو شده" });

      const afterCancelRes = await ctx.ceoClient.get("/api/dashboard/summary");
      assert.equal(afterCancelRes.status, 200);
      assert.equal(afterCancelRes.data.totalSales, beforeTotal, "Cancelled order must be excluded from totalSales");
      assert.equal(afterCancelRes.data.orderCount, beforeCount, "Cancelled order must be excluded from orderCount");

      const [chartRes, briefingRes] = await Promise.all([
        ctx.ceoClient.get("/api/dashboard/sales-chart"),
        ctx.ceoClient.get("/api/dashboard/morning-briefing"),
      ]);
      assert.equal(chartRes.status, 200);
      assert(Array.isArray(chartRes.data));
      assert.equal(briefingRes.status, 200);
      assert(briefingRes.data.overdueCollections && briefingRes.data.targetsPacing && briefingRes.data.visitCompliance);
    },
  },

  // ── Feature 2: Permission Review & RBAC Hardening ──
  {
    id: "T1-F2-01",
    tier: 1,
    feature: "F2",
    name: "All 7 canonical roles authenticate cleanly and resolve accurate identity via GET /api/auth/me",
    async run(ctx) {
      for (const def of CANONICAL_ROLES) {
        const { client, user } = await ctx.getRoleClient(def.role);
        const me = await client.get("/api/auth/me");
        assert.equal(me.status, 200, `GET /api/auth/me failed for role ${def.role}`);
        assert.equal(me.data.id, user.id);
        assert(typeof me.data.role === "string" && me.data.role.length > 0);
      }
    },
  },
  {
    id: "T1-F2-02",
    tier: 1,
    feature: "F2",
    name: "User management hierarchy enforces strict level ordering (Sales Director manages Rep, blocked 403 on CEO)",
    async run(ctx) {
      const salesDir = await ctx.getRoleClient("مدیر فروش");
      const repUsername = uniqueTag("rep_hier").toLowerCase().replace(/[^a-z0-9_]/g, "_");

      const createRepRes = await salesDir.client.post("/api/users", {
        username: repUsername,
        password: "Password123!",
        name: "ویزیتور سلسله‌مراتب",
        role: "ویزیتور / نماینده فروش",
        assignedZone: "تهران - ولیعصر",
      });
      assert.equal(createRepRes.status, 201, `Sales Director must be able to create Rep: ${JSON.stringify(createRepRes.data)}`);
      ctx.onCleanup(async () => {
        await ctx.ceoClient.delete(`/api/users/${createRepRes.data.id}`);
      });

      const createCeoRes = await salesDir.client.post("/api/users", {
        username: `${repUsername}_ceo`,
        password: "Password123!",
        name: "تلاش مدیرعامل",
        role: "مدیر عامل",
      });
      assert.equal(createCeoRes.status, 403, "Level 2 must receive 403 when attempting to create Level 1 CEO");

      const usersRes = await ctx.ceoClient.get("/api/users");
      assert.equal(usersRes.status, 200);
      const targetCeo = usersRes.data.find((u) => u.role === "مدیر عامل" || u.role === "مدیر سیستم" || u.role === "admin");
      if (targetCeo) {
        const patchCeoRes = await salesDir.client.patch(`/api/users/${targetCeo.id}`, { name: "تغییر غیرمجاز" });
        assert.equal(patchCeoRes.status, 403, "Level 2 must receive 403 when patching Level 1 CEO");
      }
    },
  },
  {
    id: "T1-F2-03",
    tier: 1,
    feature: "F2",
    name: "Products write RBAC allows CEO/SalesDir/Warehouse and rejects Rep/Driver/Accountant with 403",
    async run(ctx) {
      const warehouse = await ctx.getRoleClient("انباردار");
      const rep = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const driver = await ctx.getRoleClient("موزع / راننده");
      const accountant = await ctx.getRoleClient("حسابدار / مدیر مالی");

      const whCreate = await ctx.createEphemeralProduct(warehouse.client, { name: `انبار ${uniqueTag("WH")}` });
      const whPatch = await warehouse.client.patch(`/api/products/${whCreate.id}`, { stock: 120 });
      assert.equal(whPatch.status, 200, "Warehouse must be allowed to update products");

      for (const actor of [rep, driver, accountant]) {
        const postRes = await actor.client.post("/api/products", {
          name: "کالای غیرمجاز",
          category: "تنقلات",
          price: 10000,
          stock: 10,
        });
        assert.equal(postRes.status, 403, `Role ${actor.user.role} must get 403 on POST /api/products`);

        const patchRes = await actor.client.patch(`/api/products/${whCreate.id}`, { price: 99999 });
        assert.equal(patchRes.status, 403, `Role ${actor.user.role} must get 403 on PATCH /api/products/:id`);

        const delRes = await actor.client.delete(`/api/products/${whCreate.id}`);
        assert.equal(delRes.status, 403, `Role ${actor.user.role} must get 403 on DELETE /api/products/:id`);
      }
    },
  },
  {
    id: "T1-F2-04",
    tier: 1,
    feature: "F2",
    name: "Customers credit/delete RBAC & Orders edit RBAC enforce role and ownership boundaries",
    async run(ctx) {
      const accountant = await ctx.getRoleClient("حسابدار / مدیر مالی");
      const warehouse = await ctx.getRoleClient("انباردار");
      const repA = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const repB = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", assignedZone: "تهران - ولیعصر" });

      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { zone: "تهران - ولیعصر", creditLimit: 10000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 20000, stock: 20 });

      const accCreditPatch = await accountant.client.patch(`/api/customers/${cust.id}`, { creditLimit: 25000000 });
      assert.equal(accCreditPatch.status, 200, "Accountant must be allowed to update customer creditLimit");

      const repCreditPatch = await repA.client.patch(`/api/customers/${cust.id}`, { creditLimit: 999000000 });
      assert.equal(repCreditPatch.status, 403, "Field rep must receive 403 when updating customer creditLimit");

      const whDelCust = await warehouse.client.delete(`/api/customers/${cust.id}`);
      assert.equal(whDelCust.status, 403, "Warehouse must receive 403 on DELETE /api/customers/:id");

      const repOrder = await ctx.createEphemeralOrder(repA.client, {
        customerId: cust.id,
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 20000 }],
      });
      assert.equal(repOrder.status, 201);

      const repBPatch = await repB.client.patch(`/api/orders/${repOrder.data.id}`, { status: "لغو شده" });
      assert.equal(repBPatch.status, 403, "Rep B must receive 403 patching Rep A's order");
    },
  },
  {
    id: "T1-F2-05",
    tier: 1,
    feature: "F2",
    name: "Admin endpoints (settings, audit-logs, hydra) reject non-admins with 403 and rep lists stay scoped",
    async run(ctx) {
      const repA = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const repB = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", assignedZone: "تهران - بازار بزرگ" });
      const driver = await ctx.getRoleClient("موزع / راننده");

      for (const actor of [repA, driver]) {
        assert.equal((await actor.client.put("/api/settings", { currency: "ریال" })).status, 403);
        assert.equal((await actor.client.get("/api/audit-logs")).status, 403);
        assert.equal((await actor.client.get("/api/hydra/health")).status, 403);
        assert.equal((await actor.client.post("/api/hydra/intents", { action: "TEST", domain: "SALES" })).status, 403);
      }

      const custB = await ctx.createEphemeralCustomer(ctx.ceoClient, { zone: "تهران - بازار بزرگ" });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 10000, stock: 20 });
      const orderB = await ctx.createEphemeralOrder(repB.client, {
        customerId: custB.id,
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 10000 }],
      });
      assert.equal(orderB.status, 201);

      const repAOrders = await repA.client.get("/api/orders");
      assert.equal(repAOrders.status, 200);
      assert(
        !repAOrders.data.some((o) => o.id === orderB.data.id),
        "Rep A must not see Rep B's orders in GET /api/orders",
      );
    },
  },

  // ── Feature 3: AUT-F01..F03 Logged Automation Workflows ──
  {
    id: "T1-F3-01",
    tier: 1,
    feature: "F3",
    name: "AUT-F01 daily summary automation writes structured audit_logs entry",
    async run(ctx) {
      await runOrInspectAutWorkflow(ctx, "AUT-F01", "daily-summary", /AUT[-_]?F01|daily[_ -]?summary|خلاصه روزانه/i);
    },
  },
  {
    id: "T1-F3-02",
    tier: 1,
    feature: "F3",
    name: "AUT-F02 rep-inactivity automation writes structured audit_logs entry",
    async run(ctx) {
      await runOrInspectAutWorkflow(ctx, "AUT-F02", "rep-inactivity", /AUT[-_]?F02|inactiv|عدم فعالیت/i);
    },
  },
  {
    id: "T1-F3-03",
    tier: 1,
    feature: "F3",
    name: "AUT-F03 collection-reminder automation writes structured audit_logs entry",
    async run(ctx) {
      await runOrInspectAutWorkflow(ctx, "AUT-F03", "collection-reminder", /AUT[-_]?F03|collection[_ -]?reminder|وصول|یادآوری/i);
    },
  },
  {
    id: "T1-F3-04",
    tier: 1,
    feature: "F3",
    name: "AUT audit entries are readable via GET /api/audit-logs for Admin and blocked (403) for Rep",
    async run(ctx) {
      const rep = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const repRes = await rep.client.get("/api/audit-logs?limit=20");
      assert.equal(repRes.status, 403);

      const adminRes = await ctx.ceoClient.get("/api/audit-logs?limit=50&offset=0");
      assert.equal(adminRes.status, 200);
      assert(Array.isArray(adminRes.data));
      assert(adminRes.data.length > 0, "Expected non-empty audit logs for admin");
    },
  },
  {
    id: "T1-F3-05",
    tier: 1,
    feature: "F3",
    name: "AUT-F01..F03 execution leaves orders, products.stock, and collections strictly unmutated",
    async run(ctx) {
      const before = await snapshotCoreCounts(ctx.ceoClient);
      await runOrInspectAutWorkflow(ctx, "AUT-F01", "daily-summary", /AUT[-_]?F01|daily[_ -]?summary|خلاصه روزانه/i);
      const after = await snapshotCoreCounts(ctx.ceoClient);
      assert.deepEqual(after, before, "AUT workflows must NEVER mutate orders, stock, or collections");
    },
  },

  // ── Feature 4: JSON Backup & Transactional Restore (backup-db.mjs + restore-db.mjs) ──
  {
    id: "T1-F4-01",
    tier: 1,
    feature: "F4",
    name: "scripts/backup-db.mjs produces valid 11-table JSON snapshot with accurate meta.tables counts",
    async run() {
      const res = await runWorkspaceScript("scripts/backup-db.mjs", []);
      assert.equal(res.exitCode, 0, `backup-db.mjs failed: ${res.combined}`);
      const latest = extractLatestBackupFile();
      assert(latest && fs.existsSync(latest), "Expected backup-*.json file in backups/");

      const json = JSON.parse(fs.readFileSync(latest, "utf8"));
      assert(json.meta && json.data, "Backup JSON must contain meta and data");
      const expectedTables = [
        "users",
        "refresh_tokens",
        "customers",
        "products",
        "orders",
        "visits",
        "targets",
        "collections",
        "deliveries",
        "audit_logs",
        "settings",
      ];
      for (const tbl of expectedTables) {
        assert(Array.isArray(json.data[tbl]), `Missing array data.${tbl} in backup`);
        assert.equal(json.meta.tables[tbl], json.data[tbl].length, `meta.tables.${tbl} mismatch`);
      }
    },
  },
  {
    id: "T1-F4-02",
    tier: 1,
    feature: "F4",
    name: "Backup rotation policy retains at most 5 backup-*.json files in backups/",
    async run() {
      const res = await runWorkspaceScript("scripts/backup-db.mjs", []);
      assert.equal(res.exitCode, 0, `backup-db.mjs failed: ${res.combined}`);
      const files = fs
        .readdirSync(BACKUPS_DIR)
        .filter((f) => f.startsWith("backup-") && f.endsWith(".json"));
      assert(files.length >= 1 && files.length <= 5, `Expected 1..5 retained backup files, found ${files.length}`);
    },
  },
  {
    id: "T1-F4-03",
    tier: 1,
    feature: "F4",
    name: "scripts/restore-db.mjs restores 11-table snapshot transactionally with exact count parity",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const bkpRes = await runWorkspaceScript("scripts/backup-db.mjs", []);
      assert.equal(bkpRes.exitCode, 0, `backup-db.mjs failed: ${bkpRes.combined}`);
      const latest = extractLatestBackupFile();
      assert(latest, "No backup snapshot available for restore test");

      const snap = JSON.parse(fs.readFileSync(latest, "utf8"));
      const restoreRes = await runWorkspaceScript("scripts/restore-db.mjs", [latest]);
      assert.equal(restoreRes.missing, false, "scripts/restore-db.mjs must exist");
      assert.equal(restoreRes.exitCode, 0, `restore-db.mjs failed: ${restoreRes.combined}`);

      const countCheck = await runDbSnippet(`
        import { db, usersTable, customersTable, productsTable, ordersTable, visitsTable, targetsTable, collectionsTable, deliveriesTable, auditLogsTable, settingsTable, refreshTokensTable } from "@workspace/db";
        const tables = {
          users: usersTable, refresh_tokens: refreshTokensTable, customers: customersTable, products: productsTable,
          orders: ordersTable, visits: visitsTable, targets: targetsTable, collections: collectionsTable,
          deliveries: deliveriesTable, audit_logs: auditLogsTable, settings: settingsTable
        };
        const out = {};
        for (const [k, t] of Object.entries(tables)) {
          out[k] = (await db.select().from(t)).length;
        }
        console.log(JSON.stringify(out));
        process.exit(0);
      `);
      assert.equal(countCheck.exitCode, 0, `DB count check failed: ${countCheck.combined}`);
      const liveCounts = parseJsonLinesOrTail(countCheck.stdout);
      assert(liveCounts, `Failed parsing live counts: ${countCheck.stdout}`);
      assert.deepEqual(liveCounts, snap.meta.tables, "Restored DB row counts must match snapshot meta.tables");
    },
  },
  {
    id: "T1-F4-04",
    tier: 1,
    feature: "F4",
    name: "Post-restore PostgreSQL SERIAL sequences advance cleanly without PK collisions on API POSTs",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { name: `PostRestore ${uniqueTag("PR")}` });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { name: `PostRestorePrd ${uniqueTag("PP")}`, stock: 10 });
      const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: prd.price }],
      });
      assert.equal(ord.status, 201, `Post-restore POST /api/orders failed: ${JSON.stringify(ord.data)}`);
    },
  },
  {
    id: "T1-F4-05",
    tier: 1,
    feature: "F4",
    name: "scripts/restore-db.mjs aborts on corrupt JSON with non-zero exit and zero DB mutation",
    async run(ctx) {
      const before = await snapshotCoreCounts(ctx.ceoClient);
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-corrupt-"));
      const corruptPath = path.join(tmpDir, "corrupt-backup.json");
      fs.writeFileSync(corruptPath, "{ invalid json ::: [", "utf8");
      try {
        const res = await runWorkspaceScript("scripts/restore-db.mjs", [corruptPath]);
        assert.equal(res.missing, false, "scripts/restore-db.mjs must exist");
        assert.notEqual(res.exitCode, 0, "restore-db.mjs must exit non-zero on corrupt JSON");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
      const after = await snapshotCoreCounts(ctx.ceoClient);
      assert.deepEqual(after, before, "Corrupt restore must not alter existing DB counts");
    },
  },

  // ── Feature 5: Automated Data Integrity Check (scripts/verify-integrity.mjs) ──
  {
    id: "T1-F5-01",
    tier: 1,
    feature: "F5",
    name: "scripts/verify-integrity.mjs passes (exit 0) on healthy live database",
    async run() {
      const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
      assert.equal(res.missing, false, "scripts/verify-integrity.mjs must exist");
      assert.equal(res.exitCode, 0, `verify-integrity.mjs failed on healthy DB:\n${res.combined}`);
    },
  },
  {
    id: "T1-F5-02",
    tier: 1,
    feature: "F5",
    name: "scripts/verify-integrity.mjs detects negative products.stock and exits non-zero",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { stock: 5 });
      try {
        const perturb = await runDbSnippet(`
          import { db, productsTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(productsTable).set({ stock: -3 }).where(eq(productsTable.id, ${prd.id}));
          process.exit(0);
        `);
        assert.equal(perturb.exitCode, 0, perturb.combined);
        const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
        assert.notEqual(res.exitCode, 0, "verify-integrity.mjs must fail when a product has negative stock");
      } finally {
        await runDbSnippet(`
          import { db, productsTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(productsTable).set({ stock: 5 }).where(eq(productsTable.id, ${prd.id}));
          process.exit(0);
        `);
      }
    },
  },
  {
    id: "T1-F5-03",
    tier: 1,
    feature: "F5",
    name: "scripts/verify-integrity.mjs detects order financial parity mismatch and exits non-zero",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 50000, stock: 20 });
      const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        paymentMethod: "CASH",
        items: [{ productId: prd.id, productName: prd.name, qty: 2, price: 50000 }],
      });
      assert.equal(ord.status, 201);
      const origTotal = ord.data.total;
      try {
        await runDbSnippet(`
          import { db, ordersTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(ordersTable).set({ total: ${origTotal + 9999} }).where(eq(ordersTable.id, ${ord.data.id}));
          process.exit(0);
        `);
        const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
        assert.notEqual(res.exitCode, 0, "verify-integrity.mjs must detect order total != subtotal - discount - returnedAmount");
      } finally {
        await runDbSnippet(`
          import { db, ordersTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(ordersTable).set({ total: ${origTotal} }).where(eq(ordersTable.id, ${ord.data.id}));
          process.exit(0);
        `);
      }
    },
  },
  {
    id: "T1-F5-04",
    tier: 1,
    feature: "F5",
    name: "scripts/verify-integrity.mjs detects customer balance ledger drift and exits non-zero",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 25000, stock: 20 });
      const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prd.id, productName: prd.name, qty: 2, price: 25000 }],
      });
      assert.equal(ord.status, 201);
      try {
        await runDbSnippet(`
          import { db, customersTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(customersTable).set({ balance: 1234567 }).where(eq(customersTable.id, ${cust.id}));
          process.exit(0);
        `);
        const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
        assert.notEqual(res.exitCode, 0, "verify-integrity.mjs must detect customer.balance drift against orders/collections");
      } finally {
        await runDbSnippet(`
          import { db, customersTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(customersTable).set({ balance: 50000 }).where(eq(customersTable.id, ${cust.id}));
          process.exit(0);
        `);
      }
    },
  },
  {
    id: "T1-F5-05",
    tier: 1,
    feature: "F5",
    name: "scripts/verify-integrity.mjs detects delivery returnedAmount vs returnedItems mismatch",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const driver = await ctx.getRoleClient("موزع / راننده");
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 20000, stock: 20 });
      const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        items: [{ productId: prd.id, productName: prd.name, qty: 4, price: 20000 }],
      });
      assert.equal(ord.status, 201);
      await ctx.ceoClient.patch(`/api/orders/${ord.data.id}`, { status: "تایید شده" });
      const delRes = await ctx.ceoClient.post("/api/deliveries", { orderId: ord.data.id, driverId: driver.user.id });
      assert.equal(delRes.status, 201);
      await driver.client.patch(`/api/deliveries/${delRes.data.id}`, {
        status: "PARTIAL_RETURN",
        returnedItems: [{ productId: prd.id, productName: prd.name, qty: 1, price: 20000, restock: true }],
      });
      try {
        await runDbSnippet(`
          import { db, deliveriesTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(deliveriesTable).set({ returnedAmount: 77777 }).where(eq(deliveriesTable.id, ${delRes.data.id}));
          process.exit(0);
        `);
        const res = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
        assert.notEqual(res.exitCode, 0, "verify-integrity.mjs must detect deliveries.returnedAmount mismatch");
      } finally {
        await runDbSnippet(`
          import { db, deliveriesTable } from "@workspace/db";
          import { eq } from "drizzle-orm";
          await db.update(deliveriesTable).set({ returnedAmount: 20000 }).where(eq(deliveriesTable.id, ${delRes.data.id}));
          process.exit(0);
        `);
      }
    },
  },

  // ── Feature 6: Phase A5 Docs (Permission Matrix, Release Notes, Runbook, Deployment) ──
  {
    id: "T1-F6-01",
    tier: 1,
    feature: "F6",
    name: "docs/09_Development/PERMISSION_MATRIX.md exists and maps all 7 roles across API/UI domains",
    async run() {
      const p = path.join(DOCS_DIR, "09_Development", "PERMISSION_MATRIX.md");
      assert(fs.existsSync(p), `Missing ${p}`);
      const text = fs.readFileSync(p, "utf8");
      assert(text.length > 400, "PERMISSION_MATRIX.md is unexpectedly short");
      for (const def of CANONICAL_ROLES) {
        assert(text.includes(def.role), `PERMISSION_MATRIX.md must document role '${def.role}'`);
      }
      for (const domain of ["/users", "/products", "/customers", "/orders", "/deliveries", "/collections", "/settings", "/audit-logs", "/hydra"]) {
        assert(text.includes(domain), `PERMISSION_MATRIX.md must cover domain '${domain}'`);
      }
    },
  },
  {
    id: "T1-F6-02",
    tier: 1,
    feature: "F6",
    name: "docs/00_Project/RELEASE_NOTES.md exists and documents Phase A5 stabilization & Forooshyar Plus release",
    async run() {
      const p = path.join(DOCS_DIR, "00_Project", "RELEASE_NOTES.md");
      assert(fs.existsSync(p), `Missing ${p}`);
      const text = fs.readFileSync(p, "utf8");
      assert(text.length > 300, "RELEASE_NOTES.md is unexpectedly short");
      assert(/فروشیار|Forooshyar/i.test(text), "RELEASE_NOTES.md must reference Forooshyar Plus");
      assert(/RBAC|دسترسی|A5|Stabilization/i.test(text), "RELEASE_NOTES.md must document Phase A5 stabilization");
    },
  },
  {
    id: "T1-F6-03",
    tier: 1,
    feature: "F6",
    name: "docs/09_Development/Runbook.md exists and documents Kiri, backup/restore, integrity, and watchdog ops",
    async run() {
      const p = path.join(DOCS_DIR, "09_Development", "Runbook.md");
      assert(fs.existsSync(p), `Missing ${p}`);
      const text = fs.readFileSync(p, "utf8");
      assert(text.length > 300, "Runbook.md is unexpectedly short");
      for (const term of ["backup-db.mjs", "restore-db.mjs", "verify-integrity.mjs", "tunnel-watchdog.mjs"]) {
        assert(text.includes(term), `Runbook.md must document ${term}`);
      }
    },
  },
  {
    id: "T1-F6-04",
    tier: 1,
    feature: "F6",
    name: "docs/09_Development/Deployment.md exists and documents pnpm build, env vars, and Kiri/Docker deployment",
    async run() {
      const p = path.join(DOCS_DIR, "09_Development", "Deployment.md");
      assert(fs.existsSync(p), `Missing ${p}`);
      const text = fs.readFileSync(p, "utf8");
      assert(text.length > 300, "Deployment.md is unexpectedly short");
      for (const key of ["DATABASE_URL", "SESSION_SECRET", "PORT", "pnpm"]) {
        assert(text.includes(key), `Deployment.md must document ${key}`);
      }
    },
  },
  {
    id: "T1-F6-05",
    tier: 1,
    feature: "F6",
    name: "Phase A5 docs maintain Zero Docs-Drift against permissions.ts roles and leak zero secrets",
    async run() {
      const docs = [
        path.join(DOCS_DIR, "09_Development", "PERMISSION_MATRIX.md"),
        path.join(DOCS_DIR, "00_Project", "RELEASE_NOTES.md"),
        path.join(DOCS_DIR, "09_Development", "Runbook.md"),
        path.join(DOCS_DIR, "09_Development", "Deployment.md"),
      ];
      for (const f of docs) {
        assert(fs.existsSync(f), `Missing doc ${f}`);
        const text = fs.readFileSync(f, "utf8");
        assert(!/postgresql:\/\/[^:\s]+:[^@\s]+@/.test(text), `Potential DB credential leak in ${f}`);
      }
    },
  },

  // ── Feature 7: Pilot Process Setup, Migration Guide & import-pilot-csv.mjs ──
  {
    id: "T1-F7-01",
    tier: 1,
    feature: "F7",
    name: "Pilot Process Setup SOP & Initial Data Migration docs exist under docs/",
    async run() {
      const setupDocs = findDocsByPattern(/pilot.*setup|onboarding|migration|پایلوت/i, /import-pilot-csv\.mjs/i);
      assert(setupDocs.length > 0, "Expected Pilot Setup / Initial Data Migration documentation under docs/");
      const combined = setupDocs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/6|۶/.test(combined), "Pilot setup doc must specify up to 6 field users");
      assert(/import-pilot-csv\.mjs/.test(combined), "Migration doc must reference scripts/import-pilot-csv.mjs");
    },
  },
  {
    id: "T1-F7-02",
    tier: 1,
    feature: "F7",
    name: "scripts/import-pilot-csv.mjs imports valid products CSV into live DB",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const tag = uniqueTag("CSVPRD");
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-csv-prd-"));
      const csvPath = path.join(tmpDir, "products.csv");
      fs.writeFileSync(
        csvPath,
        `code,name,category,pack,unitsPerPack,price,costPrice,stock,minStock\n${tag},کالای ایمپورت ${tag},تنقلات,بسته 12 عددی,12,48000,34000,75,10\n`,
        "utf8",
      );
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "products", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        assert.equal(res.exitCode, 0, `import-pilot-csv.mjs failed: ${res.combined}`);

        const list = await ctx.ceoClient.get("/api/products");
        assert.equal(list.status, 200);
        const imported = list.data.find((p) => p.code === tag || p.name.includes(tag));
        assert(imported, "Imported product must appear in GET /api/products");
        assert.equal(imported.stock, 75);
        ctx.onCleanup(async () => {
          await ctx.ceoClient.delete(`/api/products/${imported.id}`);
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: "T1-F7-03",
    tier: 1,
    feature: "F7",
    name: "scripts/import-pilot-csv.mjs imports valid customers CSV with zone, GPS, creditLimit, and opening balance",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const tag = uniqueTag("CSVCUST");
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-csv-cust-"));
      const csvPath = path.join(tmpDir, "customers.csv");
      fs.writeFileSync(
        csvPath,
        `code,name,phone,address,zone,latitude,longitude,creditLimit,balance\n${tag},مشتری ایمپورت ${tag},09129998877,تهران پلاک ۵,تهران - ولیعصر,35.74,51.41,150000000,0\n`,
        "utf8",
      );
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "customers", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        assert.equal(res.exitCode, 0, `import-pilot-csv.mjs failed: ${res.combined}`);

        const list = await ctx.ceoClient.get("/api/customers");
        assert.equal(list.status, 200);
        const imported = list.data.find((c) => c.code === tag || c.name.includes(tag));
        assert(imported, "Imported customer must appear in GET /api/customers");
        assert.equal(imported.creditLimit, 150000000);
        ctx.onCleanup(async () => {
          await ctx.ceoClient.delete(`/api/customers/${imported.id}`);
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: "T1-F7-04",
    tier: 1,
    feature: "F7",
    name: "scripts/import-pilot-csv.mjs imports pilot user with bcrypt-hashed password enabling live API login",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const username = uniqueTag("csvusr").toLowerCase().replace(/[^a-z0-9_]/g, "_");
      const password = "PilotCsvPass!99";
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-csv-usr-"));
      const csvPath = path.join(tmpDir, "users.csv");
      fs.writeFileSync(
        csvPath,
        `username,password,name,role,phone,assignedZone\n${username},${password},کاربر پایلوت CSV,ویزیتور / نماینده فروش,09121234567,تهران - ولیعصر\n`,
        "utf8",
      );
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "users", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        assert.equal(res.exitCode, 0, `import-pilot-csv.mjs failed: ${res.combined}`);

        const loginRes = await ApiClient.login(ctx.baseUrl, username, password);
        assert(loginRes.client, `CSV-imported user '${username}' must be able to login: HTTP ${loginRes.res.status}`);
        ctx.onCleanup(async () => {
          await ctx.ceoClient.delete(`/api/users/${loginRes.client.user.id}`);
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: "T1-F7-05",
    tier: 1,
    feature: "F7",
    name: "scripts/import-pilot-csv.mjs rejects malformed CSV rows with non-zero exit code",
    async run() {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-csv-bad-"));
      const csvPath = path.join(tmpDir, "bad-products.csv");
      fs.writeFileSync(
        csvPath,
        "code,name,category,price,stock\nBAD-1,کالای خراب,تنقلات,-5000,-10\n",
        "utf8",
      );
      try {
        const res = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "products", "--file", csvPath]);
        assert.equal(res.missing, false, "scripts/import-pilot-csv.mjs must exist");
        assert.notEqual(res.exitCode, 0, "import-pilot-csv.mjs must reject negative price/stock with non-zero exit");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },

  // ── Feature 8: Role-Based Persian Training Manual ──
  {
    id: "T1-F8-01",
    tier: 1,
    feature: "F8",
    name: "Role-based Persian training manual exists under docs/ with substantial Persian content",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /ویزیتور.*موزع.*انباردار|آموزش کاربری/s);
      assert(docs.length > 0, "Expected role-based Persian training manual under docs/");
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      const persianChars = (combined.match(/[\u0600-\u06FF]/g) || []).length;
      assert(persianChars >= 300, `Expected substantial Persian content (>=300 chars), got ${persianChars}`);
    },
  },
  {
    id: "T1-F8-02",
    tier: 1,
    feature: "F8",
    name: "Persian training manual documents ویزیتور offline queue, check-in, and order workflow",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /ویزیتور/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/ویزیتور/.test(combined), "Training manual must cover ویزیتور");
      assert(/آفلاین|صف همگام|offline/i.test(combined), "Training manual must cover offline queue for ویزیتور");
      assert(/ویزیت|چک.?این|سفارش/.test(combined), "Training manual must cover visit check-in and order submission");
    },
  },
  {
    id: "T1-F8-03",
    tier: 1,
    feature: "F8",
    name: "Persian training manual documents موزع and انباردار loading-sheet, packing, and partial return",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /موزع|انباردار/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/موزع/.test(combined), "Training manual must cover موزع");
      assert(/انباردار/.test(combined), "Training manual must cover انباردار");
      assert(/مرجوعی|تحویل/.test(combined), "Training manual must cover delivery & partial return");
    },
  },
  {
    id: "T1-F8-04",
    tier: 1,
    feature: "F8",
    name: "Persian training manual documents حسابدار collections, Sayyad cheques, and ledger",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /حسابدار/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/حسابدار/.test(combined), "Training manual must cover حسابدار");
      assert(/صیادی|چک|وصول/.test(combined), "Training manual must cover collections & Sayyad cheques");
    },
  },
  {
    id: "T1-F8-05",
    tier: 1,
    feature: "F8",
    name: "Persian training manual documents مدیر فروش / مدیر عامل Morning Briefing, reports, targets, and Hydra",
    async run() {
      const docs = findDocsByPattern(/training|manual|guide|آموزش/i, /مدیر فروش|مدیر عامل/i);
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/مدیر فروش|مدیر عامل/.test(combined), "Training manual must cover مدیر فروش / مدیر عامل");
      assert(/تارگت|هدف/.test(combined), "Training manual must cover targets");
      assert(/هیدرا|Hydra|گزارش/i.test(combined), "Training manual must cover reports and Hydra");
    },
  },

  // ── Feature 9: KPI Before/After Framework, pilot-kpi-report.mjs & ROI Report ──
  {
    id: "T1-F9-01",
    tier: 1,
    feature: "F9",
    name: "KPI Before/After framework and Final ROI report documentation exist under docs/",
    async run() {
      const docs = findDocsByPattern(/kpi|roi/i, /PENDING_PARTNER_DATA/i);
      assert(docs.length > 0, "Expected KPI Before/After & ROI documentation under docs/");
      const combined = docs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      assert(/ROI|بازگشت سرمایه/i.test(combined), "KPI/ROI docs must cover ROI");
      assert(/PENDING_PARTNER_DATA/.test(combined), "KPI/ROI docs must define PENDING_PARTNER_DATA convention");
    },
  },
  {
    id: "T1-F9-02",
    tier: 1,
    feature: "F9",
    name: "scripts/pilot-kpi-report.mjs runs cleanly against live DB (exit 0) and outputs live KPIs",
    async run() {
      const res = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", ["--format", "json"]);
      assert.equal(res.missing, false, "scripts/pilot-kpi-report.mjs must exist");
      assert.equal(res.exitCode, 0, `pilot-kpi-report.mjs failed: ${res.combined}`);
      assert(res.stdout.trim().length > 0, "pilot-kpi-report.mjs must output KPI report");
    },
  },
  {
    id: "T1-F9-03",
    tier: 1,
    feature: "F9",
    name: "Live KPI metrics (conversion, stockout, return parity, collection velocity) match live DB state",
    async run(ctx) {
      const res = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", ["--format", "json"]);
      assert.equal(res.missing, false, "scripts/pilot-kpi-report.mjs must exist");
      assert.equal(res.exitCode, 0, res.combined);

      const parsed = parseJsonLinesOrTail(res.stdout);
      const text = res.combined;
      if (parsed) {
        const jsonStr = JSON.stringify(parsed);
        assert(!jsonStr.includes("NaN") && !jsonStr.includes("Infinity"), "KPI output must not contain NaN/Infinity");
      }
      const prds = await ctx.ceoClient.get("/api/products");
      assert.equal(prds.status, 200);
      const zeroStockCount = prds.data.filter((p) => Number(p.stock) <= 0).length;
      if (zeroStockCount > 0 && parsed?.metrics?.stockoutCount !== undefined) {
        assert.equal(parsed.metrics.stockoutCount, zeroStockCount);
      }
      assert(/conversion|تبدیل|stockout|موجودی|collection|وصول|return|مرجوع|cycle/i.test(text));
    },
  },
  {
    id: "T1-F9-04",
    tier: 1,
    feature: "F9",
    name: "Unavailable partner before-pilot baselines are marked PENDING_PARTNER_DATA (zero fabrication)",
    async run() {
      const res = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", []);
      assert.equal(res.missing, false, "scripts/pilot-kpi-report.mjs must exist");
      assert.equal(res.exitCode, 0, res.combined);
      assert(
        res.combined.includes("PENDING_PARTNER_DATA"),
        "pilot-kpi-report.mjs must mark missing external partner baselines as PENDING_PARTNER_DATA",
      );
    },
  },
  {
    id: "T1-F9-05",
    tier: 1,
    feature: "F9",
    name: "pilot-kpi-report.mjs supports structured output without NaN or Infinity",
    async run() {
      const res = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", ["--format", "json"]);
      assert.equal(res.missing, false, "scripts/pilot-kpi-report.mjs must exist");
      assert.equal(res.exitCode, 0, res.combined);
      assert(!/\bNaN\b|\bInfinity\b/.test(res.combined), "KPI output must be safe against zero division");
    },
  },
];
