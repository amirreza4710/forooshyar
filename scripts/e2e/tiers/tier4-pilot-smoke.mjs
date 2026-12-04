// scripts/e2e/tiers/tier4-pilot-smoke.mjs
// Tier 4: Real-World Iranian FMCG Pilot & Desktop/Mobile Smoke Scenarios (5 scenarios)

import assert from "node:assert/strict";
import { ApiClient } from "../lib/client.mjs";
import {
  ALL_SPA_ROUTES,
  PILOT_USERS,
  extractLatestBackupFile,
  runCdpViewportSmoke,
  runWorkspaceScript,
  uniqueTag,
} from "../lib/helpers.mjs";

export const tier4Tests = [
  {
    id: "T4-P1",
    tier: 4,
    feature: "Pilot: Tehran/Mashhad 6-Rep Capillary Route",
    name: "End-to-end daily capillary route: Morning Briefing -> Sara offline sync -> Warehouse loading sheet -> Driver partial return -> Accountant cash/Sayyad",
    async run(ctx) {
      // 1. Verify seeded pilot users can authenticate (15m JWT)
      const saraAuth = await ApiClient.login(ctx.baseUrl, "سارا", "1234");
      assert(saraAuth.client, `Pilot user 'سارا' failed login: HTTP ${saraAuth.res.status}`);
      const amirAuth = await ApiClient.login(ctx.baseUrl, "امیررضا", "1234");
      assert(amirAuth.client, `Pilot user 'امیررضا' failed login: HTTP ${amirAuth.res.status}`);

      // 2. CEO Morning Briefing & Alerts check (NG-004 stock=0 LOW_STOCK, overdue COL-PILOT-001/002)
      const [briefingRes, alertsRes] = await Promise.all([
        ctx.ceoClient.get("/api/dashboard/morning-briefing"),
        ctx.ceoClient.get("/api/alerts/summary"),
      ]);
      assert.equal(briefingRes.status, 200);
      assert.equal(alertsRes.status, 200);
      assert(alertsRes.data.lowStockCount >= 1, "Expected at least NG-004 lowStock alert in pilot DB");

      // 3. Field Rep Sara sees zone customers and runs offline sync/batch with ephemeral customer & product
      const saraCust = await ctx.createEphemeralCustomer(ctx.ceoClient, {
        zone: "تهران - ولیعصر",
        creditLimit: 100000000,
      });
      const pilotPrd = await ctx.createEphemeralProduct(ctx.ceoClient, {
        price: 35000,
        unitsPerPack: 24,
        stock: 100,
      });

      const saraCusts = await saraAuth.client.get("/api/customers");
      assert.equal(saraCusts.status, 200);
      assert(saraCusts.data.some((c) => c.id === saraCust.id), "Sara must see customer in her zone 'تهران - ولیعصر'");

      const batchId = uniqueTag("PILOT_BATCH");
      const visitClientId = uniqueTag("PILOT_VIS");
      const orderClientId = uniqueTag("PILOT_ORD");
      const syncRes = await saraAuth.client.post("/api/sync/batch", {
        clientBatchId: batchId,
        visits: [
          {
            clientVisitId: visitClientId,
            customerId: saraCust.id,
            status: "COMPLETED",
            result: "ORDERED",
            latitude: "35.7448",
            longitude: "51.4096",
          },
        ],
        orders: [
          {
            clientOrderId: orderClientId,
            clientVisitId: visitClientId,
            customerId: saraCust.id,
            paymentMethod: "CREDIT",
            items: [
              { productId: pilotPrd.id, productName: pilotPrd.name, qty: 24, price: 35000, isBonus: false },
              { productId: pilotPrd.id, productName: pilotPrd.name, qty: 2, price: 35000, isBonus: true },
            ],
          },
        ],
      });
      assert.equal(syncRes.status, 200);
      assert.equal(syncRes.data.syncedOrders.length, 1);
      const orderId = syncRes.data.syncedOrders[0].serverId;
      ctx.onCleanup(async () => {
        const d = await ctx.ceoClient.delete(`/api/orders/${orderId}`);
        if (!d.ok) await ctx.ceoClient.patch(`/api/orders/${orderId}`, { status: "لغو شده" });
      });

      // 4. Warehouse approves & assigns delivery; Driver completes partial return (4 units)
      const warehouse = await ctx.getRoleClient("انباردار");
      const driver = await ctx.getRoleClient("موزع / راننده");
      await warehouse.client.patch(`/api/orders/${orderId}`, { status: "تایید شده" });

      const delRes = await warehouse.client.post("/api/deliveries", {
        orderId,
        driverId: driver.user.id,
      });
      assert.equal(delRes.status, 201);

      const sheetRes = await driver.client.get(`/api/deliveries/loading-sheet?driverId=${driver.user.id}`);
      assert.equal(sheetRes.status, 200);
      assert(sheetRes.data.some((i) => i.productId === pilotPrd.id));

      const retRes = await driver.client.patch(`/api/deliveries/${delRes.data.id}`, {
        status: "PARTIAL_RETURN",
        returnedItems: [{ productId: pilotPrd.id, productName: pilotPrd.name, qty: 4, price: 35000, restock: true }],
        signatureNote: "تحویل مسیر ولیعصر با ۴ عدد مرجوعی",
      });
      assert.equal(retRes.status, 200);
      assert.equal(retRes.data.returnedAmount, 140000);

      // 5. Accountant collects Cash (300k) + Sayyad Cheque (400k -> CLEARED), verifies 0 balance
      const accountant = await ctx.getRoleClient("حسابدار / مدیر مالی");
      const cashCol = await accountant.client.post("/api/collections", {
        customerId: saraCust.id,
        orderId,
        method: "CASH",
        amount: 300000,
      });
      assert.equal(cashCol.status, 201);
      ctx.onCleanup(async () => {
        await ctx.ceoClient.delete(`/api/collections/${cashCol.data.id}`);
      });
      if (cashCol.data.status !== "CLEARED") {
        await accountant.client.patch(`/api/collections/${cashCol.data.id}`, { status: "CLEARED" });
      }

      const chqCol = await accountant.client.post("/api/collections", {
        customerId: saraCust.id,
        orderId,
        method: "CHEQUE",
        amount: 400000,
        chequeNumber: uniqueTag("PILOTCHQ"),
        sayyadCode: "4455667788990011",
        dueDate: new Date().toISOString(),
      });
      assert.equal(chqCol.status, 201);
      ctx.onCleanup(async () => {
        await ctx.ceoClient.delete(`/api/collections/${chqCol.data.id}`);
      });
      await accountant.client.patch(`/api/collections/${chqCol.data.id}`, { status: "CLEARED" });

      const finalCust = (await ctx.ceoClient.get("/api/customers")).data.find((c) => c.id === saraCust.id);
      assert.equal(finalCust.balance, 0, "Pilot customer balance must settle to 0 (24*35000 - 140000 - 300000 - 400000 = 0)");
    },
  },
  {
    id: "T4-P2",
    tier: 4,
    feature: "Pilot: Peak Load Rehearsal & DR Roundtrip",
    name: "Concurrent API load burst + backup/restore DR drill + verify-integrity + KPI report + watchdog",
    async run(ctx) {
      // Concurrent read/health burst via native fetch (20 concurrent calls)
      const burstPaths = [
        "/api/healthz",
        "/api/readyz",
        "/api/reports/sales",
        "/api/reports/visits",
        "/api/alerts/summary",
        "/api/commissions/summary",
        "/api/hydra/health",
      ];
      const burstResults = await Promise.all(
        Array.from({ length: 21 }, (_, idx) => {
          const p = burstPaths[idx % burstPaths.length];
          return ctx.ceoClient.get(p);
        }),
      );
      for (const r of burstResults) {
        assert.equal(r.status, 200, `Concurrent load request failed with status ${r.status}`);
      }

      const bkp = await runWorkspaceScript("scripts/backup-db.mjs", []);
      assert.equal(bkp.exitCode, 0, bkp.combined);

      if (!ctx.skipDbOps) {
        const latest = extractLatestBackupFile();
        const rst = await runWorkspaceScript("scripts/restore-db.mjs", [latest]);
        assert.equal(rst.missing, false);
        assert.equal(rst.exitCode, 0, rst.combined);
      }

      const intRes = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
      assert.equal(intRes.missing, false);
      assert.equal(intRes.exitCode, 0, intRes.combined);

      const kpiRes = await runWorkspaceScript("scripts/pilot-kpi-report.mjs", ["--format", "json"]);
      assert.equal(kpiRes.missing, false);
      assert.equal(kpiRes.exitCode, 0, kpiRes.combined);

      if (ctx.includeCloudTunnel) {
        const wdRes = await runWorkspaceScript("scripts/tunnel-watchdog.mjs", [], { useTsx: false });
        assert.equal(wdRes.exitCode, 0, `tunnel-watchdog failed: ${wdRes.combined}`);
      }
    },
  },
  {
    id: "T4-P3",
    tier: 4,
    feature: "Smoke: Desktop 1440x900 & Mobile 390x844 HTML/RTL/Security/17-Route SPA",
    name: "SPA shell serves RTL Persian HTML, manifest.json, security headers, 200 across all 17 routes, and optional CDP viewport check",
    async run(ctx) {
      const anon = new ApiClient({ baseUrl: ctx.baseUrl });
      const rootRes = await anon.get("/", { rawText: true, noAuth: true });
      assert.equal(rootRes.status, 200, `GET / returned HTTP ${rootRes.status}`);
      assert(rootRes.text.includes('lang="fa"') && rootRes.text.includes('dir="rtl"'), "HTML must declare lang='fa' dir='rtl'");
      assert(rootRes.text.includes('<div id="root">'), "HTML must contain #root mount point");
      assert(rootRes.text.includes("فروشیار پلاس"), "HTML title must contain فروشیار پلاس");

      assert.equal(rootRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(rootRes.headers.get("x-frame-options"), "SAMEORIGIN");
      assert.equal(rootRes.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
      assert.equal(rootRes.headers.get("x-powered-by"), null, "X-Powered-By header must be disabled");

      const manifestRes = await anon.get("/manifest.json", { noAuth: true });
      assert.equal(manifestRes.status, 200, "/manifest.json must be served with HTTP 200");
      assert.equal(manifestRes.data.dir, "rtl");
      assert.equal(manifestRes.data.lang, "fa");

      for (const route of ALL_SPA_ROUTES) {
        const res = await anon.get(route, { rawText: true, noAuth: true });
        assert.equal(res.status, 200, `SPA route ${route} returned HTTP ${res.status}`);
        assert(res.text.includes('dir="rtl"'), `SPA route ${route} missing RTL HTML shell`);
      }

      // Live bundle check: verify VITE_DEMO_MODE=false (demo mock token/handlers eliminated)
      const scriptMatch = rootRes.text.match(/<script[^>]+src="([^"]+\.js)"/i);
      if (scriptMatch) {
        const assetPath = scriptMatch[1].startsWith("/") ? scriptMatch[1] : `/${scriptMatch[1]}`;
        const assetRes = await anon.get(assetPath, { rawText: true, noAuth: true });
        assert.equal(assetRes.status, 200, `SPA entry bundle ${assetPath} returned HTTP ${assetRes.status}`);
        assert(
          !assetRes.text.includes("forooshyar_demo_token"),
          `Live bundle ${assetPath} was built with VITE_DEMO_MODE=true (contains forooshyar_demo_token); rebuild with VITE_DEMO_MODE=false`,
        );
      }

      if (ctx.browser) {
        const cdp = await runCdpViewportSmoke(ctx.baseUrl, ["/login", "/dashboard", "/orders"]);
        assert(cdp.available, `Browser mode requested but CDP unavailable: ${cdp.reason}`);
        assert.equal(cdp.exceptions.length, 0, `Browser runtime exceptions: ${cdp.exceptions.join("; ")}`);
        for (const check of cdp.checks) {
          assert.equal(check.dir, "rtl", `Viewport ${check.viewport} ${check.route} lost RTL dir`);
          assert(
            check.scrollWidth <= check.innerWidth + 2,
            `Horizontal overflow on ${check.viewport} ${check.route}: scrollWidth=${check.scrollWidth} > innerWidth=${check.innerWidth}`,
          );
        }
      }
    },
  },
  {
    id: "T4-P4",
    tier: 4,
    feature: "Pilot: Executive Morning Briefing & Controlled Demo Walkthrough",
    name: "Executive demo flow verifies healthz, readyz, Morning Briefing, reports, alerts, and Hydra readiness",
    async run(ctx) {
      const anon = new ApiClient({ baseUrl: ctx.baseUrl });
      const [hz, rz] = await Promise.all([
        anon.get("/api/healthz", { noAuth: true }),
        anon.get("/api/readyz", { noAuth: true }),
      ]);
      assert.equal(hz.status, 200);
      assert.equal(hz.data.status, "ok");
      assert.equal(rz.status, 200);
      assert.equal(rz.data.status, "ok");

      const endpoints = [
        "/api/dashboard/morning-briefing",
        "/api/dashboard/summary",
        "/api/dashboard/sales-chart",
        "/api/alerts/summary",
        "/api/reports/sales",
        "/api/reports/visits",
        "/api/reports/performance",
        "/api/hydra/health",
      ];
      for (const ep of endpoints) {
        const res = await ctx.ceoClient.get(ep);
        assert.equal(res.status, 200, `Demo endpoint ${ep} returned HTTP ${res.status}`);
        assert(!JSON.stringify(res.data).includes("NaN"), `Demo endpoint ${ep} returned NaN`);
      }
    },
  },
  {
    id: "T4-P5",
    tier: 4,
    feature: "Pilot: Cross-Tier Financial & Stock Zero-Drift Audit",
    name: "Post-suite audit confirms pilot seed fixtures intact, NG-004 stock=0, and verify-integrity passes",
    async run(ctx) {
      // Ensure all 6 seeded pilot usernames exist
      const usersRes = await ctx.ceoClient.get("/api/users");
      assert.equal(usersRes.status, 200);
      for (const pUser of PILOT_USERS) {
        assert(
          usersRes.data.some((u) => u.username === pUser.username),
          `Seeded pilot user '${pUser.username}' missing from active users`,
        );
      }

      const prdsRes = await ctx.ceoClient.get("/api/products");
      assert.equal(prdsRes.status, 200);
      const ng004 = prdsRes.data.find((p) => p.code === "NG-004");
      assert(ng004 && ng004.stock === 0, "Pilot fixture NG-004 must retain stock=0");

      const intRes = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
      assert.equal(intRes.missing, false);
      assert.equal(intRes.exitCode, 0, intRes.combined);
    },
  },
];
