# syntax=docker/dockerfile:1

# ---- Dependencies Stage ----
# Installs the full pnpm workspace (all packages) with a frozen lockfile so
# the build is reproducible on any host (Docker Desktop or a Linux VPS),
# independent of whatever happens to be in the host's node_modules.
FROM node:22-slim AS deps
RUN npm install -g pnpm@11.21.0
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY artifacts/api-server/package.json ./artifacts/api-server/package.json
COPY artifacts/nadraan/package.json ./artifacts/nadraan/package.json
COPY lib/db/package.json ./lib/db/package.json
COPY lib/api-zod/package.json ./lib/api-zod/package.json
COPY lib/api-client-react/package.json ./lib/api-client-react/package.json
COPY scripts/package.json ./scripts/package.json
RUN pnpm install --frozen-lockfile --prod=false --filter "@workspace/api-server..." --filter "@workspace/nadraan..." --filter "@workspace/scripts..."

# ---- Build Stage ----
FROM deps AS builder
COPY tsconfig.base.json tsconfig.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY lib/db ./lib/db
COPY lib/api-zod ./lib/api-zod
COPY lib/api-client-react ./lib/api-client-react
COPY artifacts/api-server ./artifacts/api-server
COPY artifacts/nadraan ./artifacts/nadraan
COPY scripts ./scripts
COPY --from=deps /app/lib/db/node_modules ./lib/db/node_modules
COPY --from=deps /app/lib/api-zod/node_modules ./lib/api-zod/node_modules
COPY --from=deps /app/lib/api-client-react/node_modules ./lib/api-client-react/node_modules
COPY --from=deps /app/artifacts/api-server/node_modules ./artifacts/api-server/node_modules
COPY --from=deps /app/artifacts/nadraan/node_modules ./artifacts/nadraan/node_modules
COPY --from=deps /app/scripts/node_modules ./scripts/node_modules
RUN pnpm --filter @workspace/api-server run build

# Build the frontend for a live (non-demo) bundle: VITE_DEMO_MODE defaults to
# "true" and would bake the demo token into the bundle, so it must be false
# here (Deployment.md step 3). The output lands in
# artifacts/nadraan/dist/public, which app.ts serves when it exists.
RUN VITE_DEMO_MODE=false pnpm --filter @workspace/nadraan run build

# Bundle the pilot seed (scripts/src/seed.ts) into a single file the runner
# image can execute with plain node — the runner has no pnpm/tsx. Every
# insert in the seed uses onConflictDoNothing on a unique code, so running it
# more than once is a no-op. CJS format: the ESM bundle crashes on pg's
# dynamic require() of node builtins, CJS does not.
RUN ./artifacts/api-server/node_modules/.bin/esbuild scripts/src/seed.ts --bundle --platform=node --format=cjs --outfile=/app/migrate/seed.cjs --external:*.node --log-level=info

# ---- Tester Stage (for GATE-1.7-03 — runs the real vitest suite) ----
FROM builder AS tester
WORKDIR /app/artifacts/api-server
CMD ["pnpm", "test"]

# ---- Runner Stage (Production Runtime) ----
FROM node:22-slim AS runner
# esbuild-plugin-pino bakes absolute paths for its worker files (pino-pretty,
# thread-stream) at build time, so the runtime path must be identical to the build
# path. Copying dist/ to /app instead makes the logger crash on startup.
WORKDIR /app/artifacts/api-server
ENV NODE_ENV=production
COPY --from=builder /app/artifacts/api-server/dist ./dist

# Frontend static assets (built in the builder stage). app.ts serves them
# when artifacts/nadraan/dist/public exists next to the api dist — without
# this copy, GET / answers 404 "Cannot GET /" (seen on Gerdoo before this fix).
COPY --from=builder /app/artifacts/nadraan/dist/public /app/artifacts/nadraan/dist/public

# Migration tooling: the Drizzle schema + config, and the exact drizzle-kit /
# drizzle-orm / pg versions from the lockfile, installed locally so the
# entrypoint can run `drizzle-kit push` at startup. npm is used here only to
# install this tooling (same as the `npm install -g pnpm` in the deps stage);
# the app itself is installed with pnpm.
# drizzle-zod + zod MUST be here too: every schema file imports
# `createInsertSchema` from drizzle-zod and `z` from "zod/v4", and
# drizzle-zod 0.8.3 peers on zod ^4.6.6 — without them `drizzle-kit push`
# dies with "Cannot find module 'drizzle-zod'" and no table is ever created
# (seen on Gerdoo: login then 500s with `relation "users" does not exist`).
# Versions pinned to the lockfile resolution (drizzle-zod 0.8.3, zod 4.6.7).
COPY --from=builder /app/lib/db/src ./migrate/src
COPY --from=builder /app/lib/db/drizzle.config.ts ./migrate/drizzle.config.ts
RUN npm install --prefix /app/artifacts/api-server/migrate drizzle-kit@0.31.10 drizzle-orm@0.45.2 pg@8.22.0 drizzle-zod@0.8.3 zod@4.6.7 --no-audit --no-fund --no-save

# Pilot seed bundle (built in the builder stage) + entrypoint. The entrypoint
# applies the schema, runs the idempotent seed, then starts the server.
# On migration/seed failure it exits non-zero instead of starting a broken
# server (fail-fast: a crash loop with a clear ERROR beats a healthy-looking
# /api/healthz with every login 500ing on missing tables).
COPY --from=builder /app/migrate/seed.cjs ./migrate/seed.cjs
COPY --from=builder /app/artifacts/api-server/docker-entrypoint.mjs ./docker-entrypoint.mjs
EXPOSE 3000
CMD ["node", "./docker-entrypoint.mjs"]
