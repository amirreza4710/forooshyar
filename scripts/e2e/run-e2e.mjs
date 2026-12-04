#!/usr/bin/env node
// scripts/e2e/run-e2e.mjs
// Opaque-Box Tier 1-4 E2E Test Runner for Forooshyar Plus (Node v24+ built-ins)

import { parseArgs } from "node:util";
import { ApiClient, PreconditionError, bootstrapCeoClient } from "./lib/client.mjs";
import { createRunContext } from "./lib/helpers.mjs";
import { tier1Tests } from "./tiers/tier1-feature-coverage.mjs";
import { tier2Tests } from "./tiers/tier2-boundary-corner.mjs";
import { tier3Tests } from "./tiers/tier3-cross-feature.mjs";
import { tier4Tests } from "./tiers/tier4-pilot-smoke.mjs";

const ALL_TESTS = [...tier1Tests, ...tier2Tests, ...tier3Tests, ...tier4Tests];
const VALID_TIERS = new Set([1, 2, 3, 4]);
const VALID_FORMATS = new Set(["summary", "dot", "json"]);

function printHelp() {
  console.log(`Forooshyar Plus — Opaque-Box Tier 1-4 E2E Runner

Usage:
  node scripts/e2e/run-e2e.mjs [options]

Options:
  --tier=<1|2|3|4>        Select tier(s) to run (repeatable or comma-separated, e.g. --tier=1,2)
  --all                   Run all tiers (1, 2, 3, 4)
  --base-url=<url>        Target server base URL (default: E2E_BASE_URL or http://127.0.0.1:3300)
  --dry-run               List registered test IDs, tiers, and feature tags without live calls/mutations
  --skip-db-ops           Skip destructive DB restore/perturbation tests (for shared/read-only previews)
  --include-cloud-tunnel  Include external https://forooshyar.runkiri.cloud tunnel check in Tier 4
  --browser               Enable headless Edge/Chromium CDP viewport smoke (1440x900 & 390x844) in Tier 4
  --format=<fmt>          Output format: summary | dot | json (default: summary)
  -h, --help              Show this help message and exit 0

Exit Codes:
  0  All selected tests passed (or dry-run / help succeeded)
  1  One or more test assertions failed
  2  Invalid CLI arguments or missing preconditions (unreachable server / missing CEO auth)
`);
}

function parseCliArgs(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        tier: { type: "string", multiple: true },
        all: { type: "boolean", default: false },
        "base-url": { type: "string" },
        "dry-run": { type: "boolean", default: false },
        "skip-db-ops": { type: "boolean", default: false },
        "include-cloud-tunnel": { type: "boolean", default: false },
        browser: { type: "boolean", default: false },
        format: { type: "string", default: "summary" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (err) {
    return { error: err.message };
  }

  const opts = parsed.values;
  if (opts.help) {
    return { help: true };
  }

  if (!VALID_FORMATS.has(opts.format)) {
    return { error: `Invalid --format '${opts.format}'. Expected one of: summary, dot, json.` };
  }

  const baseUrlRaw = opts["base-url"] || process.env.E2E_BASE_URL || "http://127.0.0.1:3300";
  let baseUrl;
  try {
    const u = new URL(baseUrlRaw);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      return { error: `Invalid --base-url protocol '${u.protocol}'. Must be http: or https:.` };
    }
    baseUrl = u.toString().replace(/\/+$/, "");
  } catch {
    return { error: `Invalid --base-url '${baseUrlRaw}'.` };
  }

  const selectedTiers = new Set();
  if (opts.all) {
    for (const t of VALID_TIERS) selectedTiers.add(t);
  }
  if (opts.tier && opts.tier.length > 0) {
    for (const raw of opts.tier) {
      for (const part of raw.split(",")) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const num = Number(trimmed);
        if (!Number.isInteger(num) || !VALID_TIERS.has(num)) {
          return { error: `Invalid --tier value '${trimmed}'. Expected integer in 1..4.` };
        }
        selectedTiers.add(num);
      }
    }
  }

  if (selectedTiers.size === 0) {
    for (const t of VALID_TIERS) selectedTiers.add(t);
  }

  return {
    help: false,
    tiers: [...selectedTiers].sort((a, b) => a - b),
    baseUrl,
    dryRun: opts["dry-run"],
    skipDbOps: opts["skip-db-ops"],
    includeCloudTunnel: opts["include-cloud-tunnel"],
    browser: opts.browser,
    format: opts.format,
  };
}

function validateRegistry(tests) {
  const seenIds = new Set();
  for (const t of tests) {
    if (!t.id || !t.tier || !t.feature || !t.name || typeof t.run !== "function") {
      throw new Error(`Malformed test registration: ${JSON.stringify(t)}`);
    }
    if (seenIds.has(t.id)) {
      throw new Error(`Duplicate test ID detected: ${t.id}`);
    }
    seenIds.add(t.id);
  }
}

function summarizeByTier(results) {
  const byTier = {};
  for (const t of [1, 2, 3, 4]) {
    const items = results.filter((r) => r.tier === t);
    if (items.length === 0) continue;
    byTier[`tier${t}`] = {
      total: items.length,
      passed: items.filter((r) => r.status === "passed").length,
      failed: items.filter((r) => r.status === "failed").length,
      skipped: items.filter((r) => r.status === "skipped").length,
      dryRun: items.filter((r) => r.status === "dry-run").length,
    };
  }
  return byTier;
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.error) {
    console.error(`[E2E] CLI Error: ${cli.error}`);
    console.error("Run with --help for usage.");
    process.exitCode = 2;
    return;
  }
  if (cli.help) {
    printHelp();
    process.exitCode = 0;
    return;
  }

  validateRegistry(ALL_TESTS);
  const selectedTests = ALL_TESTS.filter((t) => cli.tiers.includes(t.tier));

  if (cli.dryRun) {
    const dryResults = selectedTests.map((t) => ({
      id: t.id,
      tier: t.tier,
      feature: t.feature,
      name: t.name,
      status: "dry-run",
      durationMs: 0,
    }));
    const payload = {
      mode: "dry-run",
      baseUrl: cli.baseUrl,
      tiers: cli.tiers,
      skipDbOps: cli.skipDbOps,
      includeCloudTunnel: cli.includeCloudTunnel,
      browser: cli.browser,
      total: dryResults.length,
      byTier: summarizeByTier(dryResults),
      tests: dryResults,
    };

    if (cli.format === "json") {
      console.log(JSON.stringify(payload, null, 2));
    } else if (cli.format === "dot") {
      console.log(`DRY-RUN: ${dryResults.map(() => ".").join("")} (${dryResults.length} registered tests)`);
    } else {
      console.log(`[E2E DRY-RUN] Base URL: ${cli.baseUrl} | Tiers: ${cli.tiers.join(",")} | Total: ${dryResults.length}`);
      for (const [tierKey, stats] of Object.entries(payload.byTier)) {
        console.log(`  - ${tierKey}: ${stats.total} tests`);
      }
      for (const t of dryResults) {
        console.log(`  [T${t.tier}] ${t.id} (${t.feature}): ${t.name}`);
      }
    }
    process.exitCode = 0;
    return;
  }

  // Live Precondition 1: Reachability check on /api/healthz
  const probe = new ApiClient({ baseUrl: cli.baseUrl, timeoutMs: 8000 });
  let healthRes;
  try {
    healthRes = await probe.get("/api/healthz", { noAuth: true });
  } catch (err) {
    console.error(`[E2E] Precondition failed: Target server ${cli.baseUrl} is unreachable (${err.message}).`);
    process.exitCode = 2;
    return;
  }
  if (!healthRes.ok) {
    console.error(`[E2E] Precondition failed: GET ${cli.baseUrl}/api/healthz returned HTTP ${healthRes.status}.`);
    process.exitCode = 2;
    return;
  }

  // Live Precondition 2: Bootstrap Level-1 CEO client
  let ceoBootstrap;
  try {
    ceoBootstrap = await bootstrapCeoClient(cli.baseUrl);
  } catch (err) {
    const msg = err instanceof PreconditionError ? err.message : String(err);
    console.error(`[E2E] Precondition failed: ${msg}`);
    process.exitCode = 2;
    return;
  }

  const sharedRoleClients = new Map();
  const suiteCleanups = [];
  const results = [];
  const suiteStart = performance.now();

  if (cli.format === "summary") {
    console.log(
      `[E2E] Starting live suite against ${cli.baseUrl} (CEO auth: ${ceoBootstrap.method}, tiers: ${cli.tiers.join(",")}, tests: ${selectedTests.length})`,
    );
  }

  try {
    for (const test of selectedTests) {
      const testCtx = createRunContext({
        baseUrl: cli.baseUrl,
        ceoClient: ceoBootstrap.client,
        skipDbOps: cli.skipDbOps,
        includeCloudTunnel: cli.includeCloudTunnel,
        browser: cli.browser,
        dryRun: false,
      });

      // Share cached role actor clients cleanly across tests while keeping per-test entity cleanup isolated
      const origGetRoleClient = testCtx.getRoleClient;
      testCtx.getRoleClient = async (role) => {
        if (role === "مدیر عامل") return { client: ceoBootstrap.client, user: ceoBootstrap.client.user };
        if (sharedRoleClients.has(role)) return sharedRoleClients.get(role);
        const holder = createRunContext({
          baseUrl: cli.baseUrl,
          ceoClient: ceoBootstrap.client,
          skipDbOps: cli.skipDbOps,
        });
        const created = await holder.createEphemeralUser({ role });
        sharedRoleClients.set(role, created);
        suiteCleanups.push(() => holder.cleanup());
        return created;
      };
      void origGetRoleClient;

      const t0 = performance.now();
      let status = "passed";
      let errorMsg = null;
      let skipReason = null;

      try {
        const ret = await test.run(testCtx);
        if (ret && ret.skipped) {
          status = "skipped";
          skipReason = ret.reason || "skipped";
        }
      } catch (err) {
        status = "failed";
        errorMsg = err?.stack || err?.message || String(err);
      } finally {
        await testCtx.cleanup();
      }

      const durationMs = Math.round(performance.now() - t0);
      results.push({
        id: test.id,
        tier: test.tier,
        feature: test.feature,
        name: test.name,
        status,
        durationMs,
        ...(skipReason ? { reason: skipReason } : {}),
        ...(errorMsg ? { error: errorMsg } : {}),
      });

      if (cli.format === "dot") {
        process.stdout.write(status === "passed" ? "." : status === "skipped" ? "s" : "F");
      } else if (cli.format === "summary") {
        const badge = status === "passed" ? "PASS" : status === "skipped" ? "SKIP" : "FAIL";
        console.log(`  [${badge}] ${test.id} (${durationMs}ms) — ${test.name}`);
        if (status === "failed") {
          console.error(`         ${errorMsg.split("\n")[0]}`);
        }
      }
    }
  } finally {
    while (suiteCleanups.length > 0) {
      const fn = suiteCleanups.pop();
      try {
        await fn();
      } catch {
        // ignore cleanup errors
      }
    }
  }

  if (cli.format === "dot") {
    process.stdout.write("\n");
  }

  const totalDurationMs = Math.round(performance.now() - suiteStart);
  const passed = results.filter((r) => r.status === "passed").length;
  const failed = results.filter((r) => r.status === "failed").length;
  const skipped = results.filter((r) => r.status === "skipped").length;

  const summary = {
    mode: "live",
    baseUrl: cli.baseUrl,
    ceoAuthMethod: ceoBootstrap.method,
    tiers: cli.tiers,
    total: results.length,
    passed,
    failed,
    skipped,
    durationMs: totalDurationMs,
    byTier: summarizeByTier(results),
    results,
  };

  if (cli.format === "json") {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `\n[E2E RESULT] Total: ${results.length} | Passed: ${passed} | Failed: ${failed} | Skipped: ${skipped} | Duration: ${totalDurationMs}ms`,
    );
    if (failed > 0 && cli.format === "dot") {
      for (const f of results.filter((r) => r.status === "failed")) {
        console.error(`\nFAIL ${f.id} (${f.name}):\n${f.error}`);
      }
    }
  }

  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((err) => {
  console.error("[E2E] Unexpected runner error:", err);
  process.exitCode = 2;
});
