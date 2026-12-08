// scripts/e2e/lib/helpers.mjs
// Shared E2E helpers: ephemeral entity tracking/cleanup, workspace script runner,
// DB helper runner (tsx), doc discovery, and optional headless Chromium/Edge CDP smoke.

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ApiClient } from "./client.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const E2E_DIR = path.resolve(__dirname, "..");
export const SCRIPTS_DIR = path.resolve(E2E_DIR, "..");
export const ROOT_DIR = path.resolve(SCRIPTS_DIR, "..");
export const DOCS_DIR = path.join(ROOT_DIR, "docs");
export const BACKUPS_DIR = path.join(ROOT_DIR, "backups");

export const CANONICAL_ROLES = [
  { role: "مدیر عامل", level: 1, aliases: ["مدیر سیستم", "admin"] },
  { role: "مدیر فروش", level: 2, aliases: ["مدیر فروش / نماینده", "manager"] },
  { role: "سرپرست فروش", level: 3, aliases: ["سرپرست"] },
  { role: "حسابدار / مدیر مالی", level: 4, aliases: [] },
  { role: "انباردار", level: 5, aliases: [] },
  {
    role: "ویزیتور / نماینده فروش",
    level: 6,
    aliases: ["نماینده فروش", "ویزیتور"],
  },
  { role: "موزع / راننده", level: 7, aliases: [] },
];

export const ALL_SPA_ROUTES = [
  "/login",
  "/",
  "/dashboard",
  "/new-order",
  "/orders",
  "/collections",
  "/deliveries",
  "/commissions",
  "/alerts",
  "/hydra",
  "/reports",
  "/targets",
  "/visits",
  "/products",
  "/customers",
  "/users",
  "/profile",
];

export const PILOT_USERS = [
  {
    username: "امیررضا",
    role: "مدیر فروش / نماینده",
    zone: "مشهد - وکیل‌آباد",
  },
  { username: "امیرمحمد", role: "نماینده فروش", zone: "مشهد - احمدآباد" },
  { username: "حسام", role: "نماینده فروش", zone: "مشهد - قاسم‌آباد" },
  { username: "سارا", role: "نماینده فروش", zone: "تهران - ولیعصر" },
  { username: "کیانوش", role: "نماینده فروش", zone: "تهران - بازار بزرگ" },
  { username: "مهدی", role: "نماینده فروش", zone: "تهران - تهرانپارس" },
];

export function uniqueTag(prefix = "E2E") {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
}

export function createRunContext({
  baseUrl,
  ceoClient = null,
  skipDbOps = false,
  includeCloudTunnel = false,
  browser = false,
  dryRun = false,
}) {
  const runId = uniqueTag("E2E");
  const cleanups = [];
  const roleClients = new Map();

  function onCleanup(fn) {
    cleanups.push(fn);
  }

  async function cleanup() {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      try {
        await fn();
      } catch {
        // Best-effort cleanup so later cleanups still run
      }
    }
  }

  async function createEphemeralUser({
    role,
    assignedZone = "تهران - ولیعصر",
    password = `E2ePass!${crypto.randomInt(1000, 9999)}`,
    name,
  } = {}) {
    assert(ceoClient, "ceoClient is required to create ephemeral users");
    const tag = uniqueTag("usr")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_");
    const res = await ceoClient.post("/api/users", {
      username: tag,
      password,
      name: name || `کاربر تست ${tag}`,
      phone: `0912${String(crypto.randomInt(1000000, 9999999))}`,
      role,
      assignedZone,
    });
    assert.equal(
      res.status,
      201,
      `Failed creating ephemeral user (${role}): HTTP ${res.status} ${JSON.stringify(res.data)}`,
    );
    const user = res.data;
    onCleanup(async () => {
      await ceoClient.delete(`/api/users/${user.id}`);
    });
    const loginAttempt = await ApiClient.login(baseUrl, tag, password);
    assert(
      loginAttempt.client,
      `Ephemeral user ${tag} could not log in: HTTP ${loginAttempt.res.status}`,
    );
    return { user, password, client: loginAttempt.client };
  }

  async function getRoleClient(role) {
    if (role === "مدیر عامل" && ceoClient)
      return { client: ceoClient, user: ceoClient.user };
    if (roleClients.has(role)) return roleClients.get(role);
    const created = await createEphemeralUser({ role });
    roleClients.set(role, created);
    return created;
  }

  async function createEphemeralCustomer(client = ceoClient, overrides = {}) {
    const tag = uniqueTag("CUST");
    const res = await client.post("/api/customers", {
      name: `مشتری تست ${tag}`,
      phone: `0912${String(crypto.randomInt(1000000, 9999999))}`,
      address: "تهران، خیابان ولیعصر، پلاک تست",
      zone: "تهران - ولیعصر",
      latitude: "35.7448",
      longitude: "51.4096",
      creditLimit: 200000000,
      ...overrides,
    });
    assert.equal(
      res.status,
      201,
      `Failed creating customer: HTTP ${res.status} ${JSON.stringify(res.data)}`,
    );
    const customer = res.data;
    onCleanup(async () => {
      await ceoClient.delete(`/api/customers/${customer.id}`);
    });
    return customer;
  }

  async function createEphemeralProduct(client = ceoClient, overrides = {}) {
    const tag = uniqueTag("PRD");
    const res = await client.post("/api/products", {
      name: `کالای تست ${tag}`,
      category: "تنقلات",
      pack: "بسته 20 عددی",
      unitsPerPack: 20,
      price: 50000,
      costPrice: 35000,
      stock: 100,
      minStock: 10,
      image: "📦",
      ...overrides,
    });
    assert.equal(
      res.status,
      201,
      `Failed creating product: HTTP ${res.status} ${JSON.stringify(res.data)}`,
    );
    const product = res.data;
    onCleanup(async () => {
      await ceoClient.delete(`/api/products/${product.id}`);
    });
    return product;
  }

  async function createEphemeralOrder(
    client,
    payload,
    { cancelOnCleanup = true } = {},
  ) {
    const res = await client.post("/api/orders", payload);
    if (res.status === 201 && res.data?.id) {
      const orderId = res.data.id;
      if (cancelOnCleanup) {
        onCleanup(async () => {
          const delRes = await ceoClient.delete(`/api/orders/${orderId}`);
          if (!delRes.ok) {
            await ceoClient.patch(`/api/orders/${orderId}`, {
              status: "لغو شده",
            });
          }
        });
      }
    }
    return res;
  }

  return {
    runId,
    baseUrl,
    ceoClient,
    skipDbOps,
    includeCloudTunnel,
    browser,
    dryRun,
    onCleanup,
    cleanup,
    createEphemeralUser,
    getRoleClient,
    createEphemeralCustomer,
    createEphemeralProduct,
    createEphemeralOrder,
  };
}

export async function runWorkspaceScript(
  relScriptPath,
  args = [],
  { env = {}, timeoutMs = 90000, useTsx = true } = {},
) {
  const absPath = path.isAbsolute(relScriptPath)
    ? relScriptPath
    : path.join(ROOT_DIR, relScriptPath);
  if (!fs.existsSync(absPath)) {
    return {
      missing: true,
      exitCode: 127,
      stdout: "",
      stderr: `Script not found: ${absPath}`,
      combined: `Script not found: ${absPath}`,
    };
  }

  const tsxCli = path.join(
    SCRIPTS_DIR,
    "node_modules",
    "tsx",
    "dist",
    "cli.mjs",
  );
  const useDirectTsx = useTsx && fs.existsSync(tsxCli);

  const command = useDirectTsx
    ? process.execPath
    : useTsx
      ? process.platform === "win32"
        ? "pnpm.cmd"
        : "pnpm"
      : process.execPath;
  const cmdArgs = useDirectTsx
    ? [tsxCli, absPath, ...args]
    : useTsx
      ? ["--filter", "@workspace/scripts", "exec", "tsx", absPath, ...args]
      : [absPath, ...args];

  return new Promise((resolve) => {
    const child = spawn(command, cmdArgs, {
      cwd: ROOT_DIR,
      env: { ...process.env, ...env },
      shell: !useDirectTsx && useTsx && process.platform === "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutMs);

    child.stdout.on("data", (d) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString("utf8");
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const combined = `${stdout}\n${stderr}`.trim();
      resolve({
        missing: false,
        timedOut,
        exitCode: timedOut ? 124 : (code ?? 1),
        stdout,
        stderr,
        combined,
      });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        missing: false,
        timedOut: false,
        exitCode: 1,
        stdout,
        stderr: err.message,
        combined: `${stdout}\n${err.message}`.trim(),
      });
    });
  });
}

export async function runDbSnippet(
  tsSource,
  { env = {}, timeoutMs = 45000 } = {},
) {
  // Snippet must live inside the workspace so Node ESM resolution can find
  // the pnpm workspace links (e.g. @workspace/db in node_modules). A snippet
  // under os.tmpdir() fails with ERR_MODULE_NOT_FOUND for @workspace/db.
  const baseDir = path.join(
    ROOT_DIR,
    "artifacts",
    "api-server",
    ".e2e-snippets",
  );
  fs.mkdirSync(baseDir, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(baseDir, "forooshyar-e2e-db-"));
  const snippetPath = path.join(tmpDir, "snippet.mts");
  fs.writeFileSync(snippetPath, tsSource, "utf8");
  try {
    return await runWorkspaceScript(snippetPath, [], {
      env,
      timeoutMs,
      useTsx: true,
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function listMarkdownFiles(dir = DOCS_DIR) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listMarkdownFiles(full));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      results.push(full);
    }
  }
  return results;
}

export function findDocsByPattern(nameRegex, contentRegex = null) {
  const files = listMarkdownFiles(DOCS_DIR);
  return files.filter((f) => {
    const rel = path.relative(ROOT_DIR, f).replace(/\\/g, "/");
    if (nameRegex && nameRegex.test(rel)) return true;
    if (contentRegex) {
      const text = fs.readFileSync(f, "utf8");
      return contentRegex.test(text);
    }
    return false;
  });
}

export function extractLatestBackupFile() {
  if (!fs.existsSync(BACKUPS_DIR)) return null;
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith("backup-") && f.endsWith(".json"))
    .sort();
  return files.length > 0
    ? path.join(BACKUPS_DIR, files[files.length - 1])
    : null;
}

export function parseJsonLinesOrTail(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function findBrowserBinary() {
  const candidates = [];
  if (process.env.E2E_BROWSER_PATH)
    candidates.push(process.env.E2E_BROWSER_PATH);
  if (process.platform === "win32") {
    candidates.push(
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    );
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      const pwDir = path.join(localAppData, "ms-playwright");
      if (fs.existsSync(pwDir)) {
        for (const d of fs.readdirSync(pwDir)) {
          if (d.startsWith("chromium-")) {
            candidates.push(path.join(pwDir, d, "chrome-win", "chrome.exe"));
            candidates.push(path.join(pwDir, d, "chrome-win64", "chrome.exe"));
          }
        }
      }
    }
  } else {
    candidates.push(
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/usr/bin/google-chrome",
    );
  }
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

export async function runCdpViewportSmoke(
  baseUrl,
  routes = ["/login", "/"],
  viewports = [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ],
) {
  const bin = findBrowserBinary();
  if (!bin) {
    return {
      available: false,
      reason: "No Chromium/Edge binary found on host",
    };
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "forooshyar-cdp-"));
  const proc = spawn(
    bin,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  try {
    const devToolsPort = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for DevTools port")),
        10000,
      );
      const onData = (chunk) => {
        const match = chunk
          .toString("utf8")
          .match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
        if (match) {
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      };
      proc.stderr.on("data", onData);
      proc.stdout.on("data", onData);
      proc.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Browser exited prematurely with code ${code}`));
      });
    });

    const pagesRes = await fetch(`http://127.0.0.1:${devToolsPort}/json/list`);
    const pages = await pagesRes.json();
    const target = pages.find((p) => p.type === "page") || pages[0];
    assert(
      target?.webSocketDebuggerUrl,
      "CDP page target missing webSocketDebuggerUrl",
    );

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    const exceptions = [];
    ws.addEventListener("message", (evt) => {
      const payload = JSON.parse(String(evt.data));
      if (payload.id && pending.has(payload.id)) {
        const { resolve, reject } = pending.get(payload.id);
        pending.delete(payload.id);
        if (payload.error) reject(new Error(payload.error.message));
        else resolve(payload.result);
      } else if (payload.method === "Runtime.exceptionThrown") {
        exceptions.push(
          payload.params?.exceptionDetails?.text || "Runtime exception",
        );
      }
    });

    const cdp = (method, params = {}) => {
      const id = ++msgId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    };

    await cdp("Page.enable");
    await cdp("Runtime.enable");
    await cdp("Emulation.enable").catch(() => {});

    const checks = [];
    for (const vp of viewports) {
      await cdp("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width < 1024,
      });
      for (const route of routes) {
        const targetUrl = `${baseUrl.replace(/\/+$/, "")}${route}`;
        await cdp("Page.navigate", { url: targetUrl });
        await new Promise((r) => setTimeout(r, 900));
        const evalRes = await cdp("Runtime.evaluate", {
          returnByValue: true,
          expression: `({
            dir: document.documentElement.getAttribute('dir'),
            lang: document.documentElement.getAttribute('lang'),
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            hasRoot: Boolean(document.getElementById('root')),
            bodyLen: (document.body?.innerText || '').trim().length
          })`,
        });
        checks.push({ viewport: vp.name, route, ...evalRes.result?.value });
      }
    }

    ws.close();
    return { available: true, binary: bin, checks, exceptions };
  } finally {
    try {
      proc.kill("SIGTERM");
    } catch {
      // ignore
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

export function checkScriptHelpAndFlags(scriptPath) {
  const abs = path.isAbsolute(scriptPath)
    ? scriptPath
    : path.join(ROOT_DIR, scriptPath);
  if (!fs.existsSync(abs)) return { exists: false, content: "" };
  const res = spawnSync(process.execPath, [abs, "--help"], {
    encoding: "utf8",
    timeout: 10000,
  });
  return {
    exists: true,
    content: fs.readFileSync(abs, "utf8"),
    helpStdout: res.stdout || "",
    helpStderr: res.stderr || "",
    helpExit: res.status,
  };
}
