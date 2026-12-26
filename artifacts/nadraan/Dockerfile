# syntax=docker/dockerfile:1

# ---- Dependencies Stage ----
FROM node:22-slim AS deps
RUN npm install -g pnpm@11.21.0
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY artifacts/nadraan/package.json ./artifacts/nadraan/package.json
COPY lib/api-client-react/package.json ./lib/api-client-react/package.json
COPY lib/api-zod/package.json ./lib/api-zod/package.json
RUN pnpm install --frozen-lockfile --filter "@workspace/nadraan..."

# ---- Build Stage ----
FROM deps AS builder
COPY tsconfig.base.json tsconfig.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY lib/api-client-react ./lib/api-client-react
COPY lib/api-zod ./lib/api-zod
COPY artifacts/nadraan ./artifacts/nadraan
COPY --from=deps /app/lib/api-client-react/node_modules ./lib/api-client-react/node_modules
COPY --from=deps /app/lib/api-zod/node_modules ./lib/api-zod/node_modules
COPY --from=deps /app/artifacts/nadraan/node_modules ./artifacts/nadraan/node_modules
ARG VITE_DEMO_MODE=false
RUN set -eu; \
    case "${VITE_DEMO_MODE}" in \
      true|false) ;; \
      *) echo "ERROR: VITE_DEMO_MODE must be true or false" >&2; exit 1 ;; \
    esac; \
    VITE_DEMO_MODE="${VITE_DEMO_MODE}" pnpm --filter @workspace/nadraan run build; \
    if [ "${VITE_DEMO_MODE}" = "false" ]; then \
      node -e ' \
        const fs = require("node:fs"); \
        const path = require("node:path"); \
        const root = "artifacts/nadraan/dist/public/assets"; \
        let count = 0; \
        function scan(dir) { \
          if (!fs.lstatSync(dir).isDirectory()) throw new Error("Expected assets directory: " + dir); \
          for (const name of fs.readdirSync(dir)) { \
            const file = path.join(dir, name); \
            const stat = fs.lstatSync(file); \
            if (stat.isDirectory()) scan(file); \
            else if (!stat.isFile()) throw new Error("Unexpected asset type: " + file); \
            else if (name.endsWith(".js")) { \
              count++; \
              if (fs.readFileSync(file).includes("forooshyar_demo_token")) { \
                throw new Error("Live web build unexpectedly contains forooshyar_demo_token: " + file); \
              } \
            } \
          } \
        } \
        scan(root); \
        if (count === 0) throw new Error("Live web build contains no JavaScript assets"); \
      '; \
    fi

# ---- Runner Stage ----
FROM nginx:alpine AS runner
COPY --from=builder /app/artifacts/nadraan/dist/public /usr/share/nginx/html
COPY artifacts/nadraan/nginx/default.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
