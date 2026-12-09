// Entrypoint for the Gerdoo api image.
//
// The image must serve the whole pilot by itself: the api Dockerfile builds
// the nadraan frontend into the image (app.ts serves it when
// artifacts/nadraan/dist/public exists), but the database schema and the
// pilot seed data are NOT in the image — they live in the managed Postgres.
// So, before starting the server, this entrypoint:
//   1. applies the Drizzle schema with `drizzle-kit push` (idempotent;
//      creates tables on a fresh DB, no-op when nothing changed),
//   2. runs the bundled pilot seed (idempotent — every insert uses
//      onConflictDoNothing on a unique code, so re-runs are no-ops).
//
// Neither step is allowed to kill the container: if the database is briefly
// unreachable the migration is retried a few times, a failure is logged as a
// warning, and the server still starts so /api/healthz can answer. Seed runs
// only when SEED_ON_STARTUP is not "false".
//
// Paths default to the layout the api Dockerfile builds
// (/app/artifacts/api-server/migrate/...) but can be overridden for local
// testing: DRIZZLE_CONFIG, DRIZZLE_KIT_BIN, SEED_SCRIPT, MIGRATE_ATTEMPTS.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const log = (msg) => console.log(`[entrypoint] ${msg}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function run(command, args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "inherit", "inherit"],
      timeout: timeoutMs,
      env: process.env,
    });
    child.on("error", (err) => resolve({ code: -1, error: err }));
    child.on("close", (code) => resolve({ code: code ?? -1 }));
  });
}

async function migrate() {
  const config =
    process.env.DRIZZLE_CONFIG ||
    path.join(here, "migrate", "drizzle.config.ts");
  const drizzleKit =
    process.env.DRIZZLE_KIT_BIN ||
    path.join(here, "migrate", "node_modules", ".bin", "drizzle-kit");
  const attempts = Number(process.env.MIGRATE_ATTEMPTS || 6);

  for (let attempt = 1; attempt <= attempts; attempt++) {
    log(`Applying database schema (attempt ${attempt}/${attempts})...`);
    const { code, error } = await run(
      drizzleKit,
      ["push", "--config", config],
      120_000,
    );
    if (code === 0) {
      log("Database schema is up to date.");
      return true;
    }
    log(
      `WARNING: drizzle-kit push failed (exit code ${code}` +
        (error ? `, ${error.message}` : "") +
        ").",
    );
    if (attempt < attempts) await sleep(5000);
  }
  log(
    "WARNING: schema migration did not succeed — starting the server anyway; check DATABASE_URL and the lines above.",
  );
  return false;
}

async function seed() {
  if (process.env.SEED_ON_STARTUP === "false") {
    log("Seed skipped (SEED_ON_STARTUP=false).");
    return;
  }
  const seedScript =
    process.env.SEED_SCRIPT || path.join(here, "migrate", "seed.cjs");
  log("Seeding pilot data (idempotent — existing rows are skipped)...");
  const { code, error } = await run(process.execPath, [seedScript], 180_000);
  if (code === 0) {
    log("Pilot seed finished.");
  } else {
    log(
      `WARNING: seed exited with code ${code}` +
        (error ? ` (${error.message})` : "") +
        " — starting the server anyway.",
    );
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    log("WARNING: DATABASE_URL is not set — skipping migration and seed.");
  } else {
    await migrate();
    await seed();
  }

  log("Starting the API server...");
  const server = spawn(
    process.execPath,
    ["--enable-source-maps", "./dist/index.mjs"],
    { stdio: "inherit", cwd: here, env: process.env },
  );
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => server.kill(signal));
  }
  server.on("close", (code) => process.exit(code ?? 1));
  server.on("error", (err) => {
    console.error("[entrypoint] Failed to start the server:", err);
    process.exit(1);
  });
}

main();
