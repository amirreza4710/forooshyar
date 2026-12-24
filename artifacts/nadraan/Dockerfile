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
RUN VITE_DEMO_MODE=${VITE_DEMO_MODE} pnpm --filter @workspace/nadraan run build \
  && if [ "${VITE_DEMO_MODE}" = "false" ]; then \
       test -d artifacts/nadraan/dist/public/assets \
       && if grep -rnq --include='*.js' "forooshyar_demo_token" artifacts/nadraan/dist/public/assets/; then \
            echo "ERROR: Live web build unexpectedly contains forooshyar_demo_token" >&2; \
            exit 1; \
          fi; \
     fi

# ---- Runner Stage ----
FROM nginx:alpine AS runner
COPY --from=builder /app/artifacts/nadraan/dist/public /usr/share/nginx/html
COPY artifacts/nadraan/nginx/default.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
