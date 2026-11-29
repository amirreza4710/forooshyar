// scripts/tunnel-watchdog.mjs
// Real-time health watchdog and connectivity monitor for Kiri Cloud tunnel & preview server

const LOCAL_HEALTH_URL = "http://127.0.0.1:3300/api/healthz";
const CLOUD_TUNNEL_URL = "https://forooshyar.runkiri.cloud/api/healthz";

async function pingEndpoint(url, label) {
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "Forooshyar-Watchdog/1.0",
      },
    });
    clearTimeout(timeout);

    const latency = Date.now() - start;
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: true, status: res.status, latency, uptime: data.uptime || null };
    } else {
      return { ok: false, status: res.status, latency, error: `HTTP ${res.status}` };
    }
  } catch (err) {
    return { ok: false, status: 0, latency: Date.now() - start, error: err.message };
  }
}

async function runWatchdogCheck() {
  const now = new Date().toISOString();
  console.log(`\n==================================================`);
  console.log(`[WATCHDOG] Checking system health at ${now}`);
  console.log(`==================================================`);

  const [localRes, cloudRes] = await Promise.all([
    pingEndpoint(LOCAL_HEALTH_URL, "Local Server"),
    pingEndpoint(CLOUD_TUNNEL_URL, "Kiri Cloud Tunnel"),
  ]);

  console.log(
    `1. Local Server (127.0.0.1:3300): ${
      localRes.ok ? `🟢 UP (Latency: ${localRes.latency}ms, Uptime: ${localRes.uptime}s)` : `🔴 DOWN (${localRes.error})`
    }`
  );

  console.log(
    `2. Kiri Cloud Tunnel (forooshyar.runkiri.cloud): ${
      cloudRes.ok
        ? `🟢 LIVE & REACHABLE (Latency: ${cloudRes.latency}ms)`
        : `🔴 UNREACHABLE (${cloudRes.error})`
    }`
  );

  if (localRes.ok && cloudRes.ok) {
    console.log(`\n✅ STATUS: HEALTHY — Both local fullstack server and public Kiri Cloud tunnel are responsive.`);
    return true;
  } else {
    console.error(`\n⚠️ STATUS: DEGRADED — Please check if background tasks are running.`);
    return false;
  }
}

async function main() {
  const isWatch = process.argv.includes("--watch");
  if (isWatch) {
    console.log("[WATCHDOG] Running in continuous watch mode (every 30 seconds)...");
    await runWatchdogCheck();
    setInterval(runWatchdogCheck, 30000);
  } else {
    const isHealthy = await runWatchdogCheck();
    process.exit(isHealthy ? 0 : 1);
  }
}

main();
