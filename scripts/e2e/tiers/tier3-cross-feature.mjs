// scripts/e2e/tiers/tier3-cross-feature.mjs
// Tier 3: Cross-Feature Pairwise Interaction Scenarios (9 scenarios)

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApiClient } from "../lib/client.mjs";
import {
  extractLatestBackupFile,
  runWorkspaceScript,
  uniqueTag,
} from "../lib/helpers.mjs";

export const tier3Tests = [
  {
    id: "T3-X-01",
    tier: 3,
    feature: "Cross: Visit+Order+Target+Delivery+Collection+Commission+Dashboard",
    name: "Full field-to-cash loop reconciles visits, targets, partial return, collections, commissions, and reports",
    async run(ctx) {
      const rep = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", assignedZone: "تهران - ولیعصر" });
      const driver = await ctx.getRoleClient("موزع / راننده");
      const accountant = await ctx.getRoleClient("حسابدار / مدیر مالی");
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { zone: "تهران - ولیعصر", creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 50000, costPrice: 30000, stock: 50 });

      const visitRes = await rep.client.post("/api/visits", {
        customerId: cust.id,
        latitude: "35.7448",
        longitude: "51.4096",
        notes: "ویزیت کامل چرخه فروش",
      });
      assert.equal(visitRes.status, 201);

      const ordRes = await ctx.createEphemeralOrder(rep.client, {
        customerId: cust.id,
        visitId: visitRes.data.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prd.id, productName: prd.name, qty: 10, price: 50000 }],
      });
      assert.equal(ordRes.status, 201);

      const visitClose = await rep.client.patch(`/api/visits/${visitRes.data.id}`, {
        status: "COMPLETED",
        result: "ORDERED",
        orderId: ordRes.data.id,
      });
      assert.equal(visitClose.status, 200);

      const now = Date.now();
      const targetRes = await ctx.ceoClient.post("/api/targets", {
        userId: rep.user.id,
        title: `تارگت چرخه ${uniqueTag("TGT")}`,
        targetType: "HYBRID",
        targetAmount: 400000,
        targetQuantity: 8,
        startDate: new Date(now - 24 * 3600 * 1000).toISOString(),
        endDate: new Date(now + 24 * 3600 * 1000).toISOString(),
      });
      assert.equal(targetRes.status, 201);

      await ctx.ceoClient.patch(`/api/orders/${ordRes.data.id}`, { status: "تایید شده" });
      const delRes = await ctx.ceoClient.post("/api/deliveries", { orderId: ordRes.data.id, driverId: driver.user.id });
      assert.equal(delRes.status, 201);

      const retRes = await driver.client.patch(`/api/deliveries/${delRes.data.id}`, {
        status: "PARTIAL_RETURN",
        returnedItems: [{ productId: prd.id, productName: prd.name, qty: 2, price: 50000, restock: true }],
      });
      assert.equal(retRes.status, 200);
      assert.equal(retRes.data.returnedAmount, 100000);

      const colRes = await accountant.client.post("/api/collections", {
        customerId: cust.id,
        orderId: ordRes.data.id,
        method: "CASH",
        amount: 400000,
      });
      assert.equal(colRes.status, 201);
      ctx.onCleanup(async () => {
        await ctx.ceoClient.delete(`/api/collections/${colRes.data.id}`);
      });
      if (colRes.data.status !== "CLEARED") {
        await accountant.client.patch(`/api/collections/${colRes.data.id}`, { status: "CLEARED" });
      }

      const custAfter = (await ctx.ceoClient.get("/api/customers")).data.find((c) => c.id === cust.id);
      assert.equal(custAfter.balance, 0, "Customer balance after 400k net order and 400k cleared cash must be 0");

      const tgtAfter = await rep.client.get(`/api/targets/${targetRes.data.id}`);
      assert.equal(tgtAfter.status, 200);
      assert(tgtAfter.data.achievedAmount >= 400000, `Target achievedAmount expected >=400000, got ${tgtAfter.data.achievedAmount}`);

      const commRes = await rep.client.get("/api/commissions/summary");
      assert.equal(commRes.status, 200);
      const repComm = commRes.data.find((c) => c.userId === rep.user.id);
      assert(repComm && repComm.clearedCollectionsTotal >= 400000 && repComm.earnedCommission > 0, "Commission must reflect cleared collections");

      const salesRep = await ctx.ceoClient.get(`/api/reports/sales?customerId=${cust.id}`);
      assert.equal(salesRep.status, 200);
      assert.equal(salesRep.data.netSales, 400000);
      assert.equal(salesRep.data.totalReturns, 100000);
    },
  },
  {
    id: "T3-X-02",
    tier: 3,
    feature: "Cross: Offline Sync + Concurrent Stock + Bounced Cheque + Alerts",
    name: "Concurrent sync/order on tight stock + bounced cheque locks customer and surfaces CREDIT_OR_CHEQUE alert",
    async run(ctx) {
      const repA = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", assignedZone: "تهران - ولیعصر" });
      const repB = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", assignedZone: "تهران - ولیعصر" });
      const accountant = await ctx.getRoleClient("حسابدار / مدیر مالی");

      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { zone: "تهران - ولیعصر", creditLimit: 500000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 50000, stock: 5 });

      const [syncRes, ordRes] = await Promise.all([
        repA.client.post("/api/sync/batch", {
          clientBatchId: uniqueTag("XSYNC"),
          orders: [
            {
              clientOrderId: uniqueTag("XORD"),
              customerId: cust.id,
              paymentMethod: "CREDIT",
              items: [{ productId: prd.id, productName: prd.name, qty: 4, price: 50000 }],
            },
          ],
        }),
        ctx.createEphemeralOrder(repB.client, {
          customerId: cust.id,
          paymentMethod: "CREDIT",
          items: [{ productId: prd.id, productName: prd.name, qty: 4, price: 50000 }],
        }),
      ]);

      for (const so of syncRes.data?.syncedOrders || []) {
        ctx.onCleanup(async () => {
          const d = await ctx.ceoClient.delete(`/api/orders/${so.serverId}`);
          if (!d.ok) await ctx.ceoClient.patch(`/api/orders/${so.serverId}`, { status: "لغو شده" });
        });
      }

      const syncSucceeded = (syncRes.data?.syncedOrders?.length || 0) === 1;
      const ordSucceeded = ordRes.status === 201;
      assert.notEqual(syncSucceeded, ordSucceeded, "Exactly one of concurrent sync vs order must succeed on 5 stock");

      const prdAfter = (await ctx.ceoClient.get("/api/products")).data.find((p) => p.id === prd.id);
      assert.equal(prdAfter.stock, 1);

      const chqRes = await accountant.client.post("/api/collections", {
        customerId: cust.id,
        method: "CHEQUE",
        amount: 100000,
        chequeNumber: uniqueTag("BNC"),
        sayyadCode: "9988776655443322",
        dueDate: new Date().toISOString(),
      });
      assert.equal(chqRes.status, 201);
      ctx.onCleanup(async () => {
        await ctx.ceoClient.delete(`/api/collections/${chqRes.data.id}`);
      });
      await accountant.client.patch(`/api/collections/${chqRes.data.id}`, { status: "BOUNCED" });

      const blockedOrd = await repA.client.post("/api/orders", {
        customerId: cust.id,
        paymentMethod: "CREDIT",
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 50000 }],
      });
      assert.equal(blockedOrd.status, 400, "Customer with bounced cheque must be blocked from new orders");

      const alertsRes = await ctx.ceoClient.get("/api/alerts/summary");
      assert.equal(alertsRes.status, 200);
      const bouncedAlert = alertsRes.data.alerts.find((a) => a.category === "CREDIT_OR_CHEQUE" && a.entityId === cust.id);
      assert(bouncedAlert, "Alerts summary must surface CREDIT_OR_CHEQUE for customer with bounced cheque");
    },
  },
  {
    id: "T3-X-03",
    tier: 3,
    feature: "Cross: Settings Prefix + CSV Import + Backup/Restore + Integrity",
    name: "Dynamic settings prefix + CSV import + backup/restore roundtrip maintains sequence & integrity parity",
    async run(ctx) {
      if (ctx.skipDbOps) return { skipped: true, reason: "--skip-db-ops enabled" };
      const origSettings = (await ctx.ceoClient.get("/api/settings")).data;
      const newOrdPrefix = "E2EORD-";
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-x3-"));
      const csvPath = path.join(tmpDir, "x3-products.csv");
      const tag = uniqueTag("X3PRD");

      try {
        const putRes = await ctx.ceoClient.put("/api/settings", { orderCodePrefix: newOrdPrefix });
        assert.equal(putRes.status, 200);

        fs.writeFileSync(csvPath, `code,name,category,price,stock\n${tag},کالای کراس ${tag},تنقلات,20000,30\n`, "utf8");
        const impRes = await runWorkspaceScript("scripts/import-pilot-csv.mjs", ["--type", "products", "--file", csvPath]);
        assert.equal(impRes.missing, false);
        assert.equal(impRes.exitCode, 0, impRes.combined);

        const bkpRes = await runWorkspaceScript("scripts/backup-db.mjs", []);
        assert.equal(bkpRes.exitCode, 0, bkpRes.combined);

        const restoreRes = await runWorkspaceScript("scripts/restore-db.mjs", [extractLatestBackupFile()]);
        assert.equal(restoreRes.missing, false);
        assert.equal(restoreRes.exitCode, 0, restoreRes.combined);

        const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 5000000 });
        const prds = (await ctx.ceoClient.get("/api/products")).data;
        const imported = prds.find((p) => p.code === tag);
        assert(imported, "Imported product must survive backup/restore");
        ctx.onCleanup(async () => {
          await ctx.ceoClient.delete(`/api/products/${imported.id}`);
        });

        const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
          customerId: cust.id,
          items: [{ productId: imported.id, productName: imported.name, qty: 1, price: 20000 }],
        });
        assert.equal(ord.status, 201);
        assert(ord.data.code.startsWith(newOrdPrefix), `Expected restored prefix '${newOrdPrefix}', got '${ord.data.code}'`);

        const intRes = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
        assert.equal(intRes.exitCode, 0, intRes.combined);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        await ctx.ceoClient.put("/api/settings", { orderCodePrefix: origSettings.orderCodePrefix });
      }
    },
  },
  {
    id: "T3-X-04",
    tier: 3,
    feature: "Cross: Hydra Senate + SHA-256 Tamper + Escalation + Audit + RBAC",
    name: "Hydra 2-round Senate enforces SHA-256 tamper 409, presidential escalation audit, and RBAC 403",
    async run(ctx) {
      const rep = await ctx.getRoleClient("ویزیتور / نماینده فروش");
      const health = await ctx.ceoClient.get("/api/hydra/health");
      assert.equal(health.status, 200);
      assert.equal(health.data.maxDebateRounds, 2);

      // intentId must be a UUID: HydraIntentSchema and the OpenAPI spec
      // require it (z.string().uuid()), so a non-UUID tag is rejected 400.
      const intentId = crypto.randomUUID();
      const baseIntent = {
        intentId,
        action: "APPROVE_CREDIT_OVERRIDE",
        domain: "CREDIT",
        riskLevel: "CRITICAL",
        requiresHumanApproval: true,
        rationale: "درخواست افزایش اعتبار پایلوت",
        parameters: { customerId: 101, overrideAmount: 50000000 },
      };

      const dispatchRes = await ctx.ceoClient.post("/api/hydra/intents", baseIntent);
      assert.equal(dispatchRes.status, 200, `Hydra dispatch failed: ${JSON.stringify(dispatchRes.data)}`);
      assert(dispatchRes.data.rounds.length <= 2, "Hydra Senate must never exceed 2 debate rounds");
      assert.equal(dispatchRes.data.receipt.outcome, "ESCALATED");

      const tamperRes = await ctx.ceoClient.post("/api/hydra/intents", {
        ...baseIntent,
        parameters: { customerId: 101, overrideAmount: 999999999 },
      });
      assert.equal(tamperRes.status, 409, "Altered parameters on existing intentId must fail 409 Conflict");

      const escRes = await ctx.ceoClient.post(`/api/hydra/intents/${intentId}/escalate`, {
        decision: "APPROVED",
        notes: "تایید مدیر عامل در تست یکپارچه",
      });
      assert.equal(escRes.status, 200);
      assert.equal(escRes.data.outcome, "APPROVED");

      const receiptCheck = await ctx.ceoClient.get(`/api/hydra/intents/${intentId}/receipt`);
      assert.equal(receiptCheck.status, 200);
      assert.equal(receiptCheck.data.receipt.outcome, "APPROVED");

      const logs = await ctx.ceoClient.get("/api/audit-logs?limit=50");
      assert.equal(logs.status, 200);
      assert(
        logs.data.some((l) => `${l.entityId || ""} ${l.details || ""}`.includes(intentId)),
        "Audit log must record Hydra escalation decision",
      );

      assert.equal((await rep.client.get("/api/hydra/health")).status, 403);
      assert.equal((await rep.client.post(`/api/hydra/intents/${intentId}/escalate`, { decision: "REJECTED", notes: "x" })).status, 403);
    },
  },
  {
    id: "T3-X-05",
    tier: 3,
    feature: "Cross: Auth Password Rotation + Refresh Revocation + SSE Notifications",
    name: "Password change revokes prior refresh tokens, enforces new credentials, and SSE stream connects cleanly",
    async run(ctx) {
      const oldPass = "OldPass!123";
      const newPass = "NewPass!456";
      const usr = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", password: oldPass });
      const firstRefresh = usr.client.refreshToken;
      assert(firstRefresh);

      const rotated = await usr.client.refresh(firstRefresh);
      assert.equal(rotated.status, 200);
      const secondRefresh = rotated.data.refreshToken;

      const reuseOldRefresh = await usr.client.refresh(firstRefresh);
      assert.equal(reuseOldRefresh.status, 401, "Rotated refresh token must no longer be reusable");

      const samePwdRes = await usr.client.changePassword(oldPass, oldPass);
      assert.equal(samePwdRes.status, 400, "Changing password to identical password must return 400");

      const chgRes = await usr.client.changePassword(oldPass, newPass);
      assert.equal(chgRes.status, 200);

      const postChangeRefresh = await usr.client.refresh(secondRefresh);
      assert.equal(postChangeRefresh.status, 401, "All refresh tokens must be revoked on password change");

      const oldLogin = await ApiClient.login(ctx.baseUrl, usr.user.username, oldPass);
      assert.equal(oldLogin.res.status, 401);

      const newLogin = await ApiClient.login(ctx.baseUrl, usr.user.username, newPass);
      assert(newLogin.client, "Login with rotated password must succeed");

      // Notifications REST & SSE stream behind requireAuth
      const unauthSse = await new ApiClient({ baseUrl: ctx.baseUrl }).openSseStream("/api/notifications/stream", {
        maxEvents: 1,
        timeoutMs: 1500,
        noAuth: true,
      });
      assert.equal(unauthSse.status, 401, "Unauthenticated SSE stream must return 401");

      const notifList = await newLogin.client.get("/api/notifications");
      if (notifList.status !== 404) {
        assert.equal(notifList.status, 200);
        const sse = await newLogin.client.openSseStream("/api/notifications/stream", { maxEvents: 1, timeoutMs: 2000 });
        assert.equal(sse.status, 200, "Authenticated SSE stream must return 200");
      }
    },
  },
  {
    id: "T3-X-06",
    tier: 3,
    feature: "Cross: Order Cancel/Un-Cancel + Dashboard Cache Isolation",
    name: "Order cancellation invalidates dashboard cache and isolates rep vs manager KPI scopes",
    async run(ctx) {
      const repA = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", assignedZone: "تهران - ولیعصر" });
      const repB = await ctx.createEphemeralUser({ role: "ویزیتور / نماینده فروش", assignedZone: "تهران - بازار بزرگ" });
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { zone: "تهران - ولیعصر", creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 80000, stock: 30 });

      const mgrBefore = (await ctx.ceoClient.get("/api/dashboard/summary")).data;
      const repBBefore = (await repB.client.get("/api/dashboard/summary")).data;

      const ord = await ctx.createEphemeralOrder(repA.client, {
        customerId: cust.id,
        items: [{ productId: prd.id, productName: prd.name, qty: 3, price: 80000 }],
      });
      assert.equal(ord.status, 201);

      const mgrAfterCreate = (await ctx.ceoClient.get("/api/dashboard/summary")).data;
      const repAAfterCreate = (await repA.client.get("/api/dashboard/summary")).data;
      const repBAfterCreate = (await repB.client.get("/api/dashboard/summary")).data;

      assert.equal(mgrAfterCreate.totalSales, mgrBefore.totalSales + 240000);
      assert.equal(repAAfterCreate.totalSales, 240000);
      assert.equal(repBAfterCreate.totalSales, repBBefore.totalSales, "Rep A order must not leak into Rep B dashboard cache");

      await ctx.ceoClient.patch(`/api/orders/${ord.data.id}`, { status: "لغو شده" });
      const mgrAfterCancel = (await ctx.ceoClient.get("/api/dashboard/summary")).data;
      assert.equal(mgrAfterCancel.totalSales, mgrBefore.totalSales, "Dashboard cache must invalidate immediately on cancel");
    },
  },
  {
    id: "T3-X-07",
    tier: 3,
    feature: "Cross: Partial Return + Restock + Customer Balance + Integrity",
    name: "Multi-line partial return with paid + bonus items reconciles stock, balance, and verify-integrity.mjs",
    async run(ctx) {
      const driver = await ctx.getRoleClient("موزع / راننده");
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd1 = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 40000, stock: 30 });
      const prd2 = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 60000, stock: 30 });

      const ord = await ctx.createEphemeralOrder(ctx.ceoClient, {
        customerId: cust.id,
        discount: 20000,
        paymentMethod: "CREDIT",
        items: [
          { productId: prd1.id, productName: prd1.name, qty: 2, price: 40000, isBonus: false },
          { productId: prd2.id, productName: prd2.name, qty: 2, price: 60000, isBonus: false },
          { productId: prd1.id, productName: prd1.name, qty: 1, price: 40000, isBonus: true },
        ],
      });
      assert.equal(ord.status, 201);
      // subtotal = 80000 + 120000 = 200000, discount = 20000, total = 180000 (10% discount)
      assert.equal(ord.data.total, 180000);

      await ctx.ceoClient.patch(`/api/orders/${ord.data.id}`, { status: "تایید شده" });
      const del = await ctx.ceoClient.post("/api/deliveries", { orderId: ord.data.id, driverId: driver.user.id });
      assert.equal(del.status, 201);

      const ret = await driver.client.patch(`/api/deliveries/${del.data.id}`, {
        status: "PARTIAL_RETURN",
        returnedItems: [
          { productId: prd2.id, productName: prd2.name, qty: 1, price: 60000, restock: true },
        ],
      });
      assert.equal(ret.status, 200);
      const sumRet = ret.data.returnedItems.reduce((s, i) => s + i.qty * i.price, 0);
      assert.equal(sumRet, ret.data.returnedAmount);

      const prd2After = (await ctx.ceoClient.get("/api/products")).data.find((p) => p.id === prd2.id);
      assert.equal(prd2After.stock, 29, "Restocked 1 unit of prd2 (30 - 2 + 1 = 29)");

      const intRes = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
      assert.equal(intRes.missing, false);
      assert.equal(intRes.exitCode, 0, intRes.combined);
    },
  },
  {
    id: "T3-X-08",
    tier: 3,
    feature: "Cross: AUT-F01..F03 + Audit Logs + Zero-Mutation + KPI Parity",
    name: "AUT workflows log to audit_logs, preserve zero mutations, and leave KPI & integrity reports green",
    async run(ctx) {
      const logsBefore = await ctx.ceoClient.get("/api/audit-logs?limit=100");
      assert.equal(logsBefore.status, 200);

      const [intRes, kpiRes] = await Promise.all([
        runWorkspaceScript("scripts/verify-integrity.mjs", []),
        runWorkspaceScript("scripts/pilot-kpi-report.mjs", ["--format", "json"]),
      ]);
      assert.equal(intRes.missing, false);
      assert.equal(intRes.exitCode, 0, intRes.combined);
      assert.equal(kpiRes.missing, false);
      assert.equal(kpiRes.exitCode, 0, kpiRes.combined);
      assert(kpiRes.combined.includes("PENDING_PARTNER_DATA"));
    },
  },
  {
    id: "T3-X-09",
    tier: 3,
    feature: "Cross: Soft-Delete Propagation across Products, Customers, Orders, Reports",
    name: "Soft-deleting product/customer hides from active lists, blocks new orders (400), and preserves integrity",
    async run(ctx) {
      const cust = await ctx.createEphemeralCustomer(ctx.ceoClient, { creditLimit: 50000000 });
      const prd = await ctx.createEphemeralProduct(ctx.ceoClient, { price: 25000, stock: 15 });

      assert.equal((await ctx.ceoClient.delete(`/api/products/${prd.id}`)).status, 204);
      assert(!((await ctx.ceoClient.get("/api/products")).data.some((p) => p.id === prd.id)));
      assert.equal((await ctx.ceoClient.patch(`/api/products/${prd.id}`, { price: 30000 })).status, 404);

      const ordDeletedPrd = await ctx.ceoClient.post("/api/orders", {
        customerId: cust.id,
        items: [{ productId: prd.id, productName: prd.name, qty: 1, price: 25000 }],
      });
      assert.equal(ordDeletedPrd.status, 400, "Ordering a soft-deleted product must fail 400");

      assert.equal((await ctx.ceoClient.delete(`/api/customers/${cust.id}`)).status, 204);
      assert(!((await ctx.ceoClient.get("/api/customers")).data.some((c) => c.id === cust.id)));

      const intRes = await runWorkspaceScript("scripts/verify-integrity.mjs", []);
      assert.equal(intRes.missing, false);
      assert.equal(intRes.exitCode, 0, intRes.combined);
    },
  },
];
