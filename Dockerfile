# Build stage
FROM node:22 AS builder
WORKDIR /app
ENV NODE_OPTIONS="--max-old-space-size=4096"

COPY package*.json ./
RUN npm pkg delete scripts.postinstall && npm_config_build_from_source=true npm ci

COPY . .
RUN node --test ops/test-finance-runtime-selection.mjs
RUN npm run build
RUN node_modules/.bin/esbuild ops/verify-existing-account.cjs.js --bundle --platform=node --format=cjs --outfile=dist/account-check.cjs && node ops/test-existing-account.cjs
RUN node_modules/.bin/esbuild ops/portable/ledger-tool.ts --bundle --platform=node --format=cjs --outfile=dist/ledger-tool.cjs
# Preserve only frontend artifacts for Express static hosting.
RUN node -e "require('node:fs').cpSync('dist','web',{recursive:true,filter:p=>!p.endsWith('.cjs')&&!p.endsWith('.map')})" && test -s web/index.html && test -s dist/server.cjs
RUN node_modules/.bin/esbuild ops/public-recovery.tsx --bundle --minify --outfile=dist/recovery.js && cp ops/recovery.cjs ops/recovery.css dist/ && node ops/test-public-recovery.mjs
RUN npm prune --omit=dev --ignore-scripts

# Production runtime stage
FROM node:22 AS avery-source
WORKDIR /studio
COPY ops/avery-studio/package*.json ./
RUN npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund
COPY ops/avery-studio/ ./
FROM avery-source AS avery-studio
RUN npm run build && mv dist studio && node test.cjs --built
FROM avery-source AS avery-nested
RUN ./node_modules/.bin/vite build . --base=/avery/ && grep -q '/avery/assets/' dist/index.html

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=10000

# Install dumb-init for proper signal handling
RUN apt-get update && apt-get install -y --no-install-recommends \
    dumb-init \
    ca-certificates \
    postgresql-client \
    && test -x /usr/bin/dumb-init \
    && command -v psql \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./runtime
COPY --from=builder /app/web ./dist
COPY --from=avery-nested /studio/dist ./dist/avery
COPY --from=avery-nested /studio/dist/src/assets ./dist/src/assets
COPY --from=builder /app/public ./public
COPY --from=avery-studio /studio/studio ./avery/studio
COPY --from=avery-studio /studio/server.cjs ./avery/server.cjs

RUN test -s dist/index.html && test -s dist/avery/index.html && test ! -e dist/server.cjs && node --check runtime/server.cjs && node --check runtime/account-check.cjs && node --check runtime/ledger-tool.cjs
EXPOSE 10000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||10000)+'/api/healthz', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

# Use dumb-init to handle signals properly
ENTRYPOINT ["/usr/bin/dumb-init", "--"]

CMD ["sh","-c","if [ \"$UNIFIED7_PUBLIC_RECOVERY\" = true ]; then exec node runtime/recovery.cjs; elif [ \"$UNIFIED7_RUNTIME\" = finance ]; then if [ \"$UNIFIED7_PUBLIC_RECOVERY\" != false ] || [ \"$PAYOUT_QUEUE_WORKER_ENABLED\" != false ]; then echo \"Finance activation requires explicit recovery release and disabled automatic payout queue for initial validation.\" >&2; exit 1; fi; node -e 'require(\"./runtime/account-check.cjs\").checkRuntime()' && exec node runtime/server.cjs; elif [ \"$RENDER_SERVICE_ID\" = srv-dandh86gekts738k9tpg ]; then exec node avery/server.cjs; else exec node runtime/recovery.cjs; fi"]
