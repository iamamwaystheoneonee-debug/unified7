# Build stage
FROM node:22 AS builder
WORKDIR /app
ENV NODE_OPTIONS="--max-old-space-size=4096"

COPY package*.json ./
RUN npm pkg delete scripts.postinstall && npm_config_build_from_source=true npm ci

COPY . .
RUN npm run build
RUN node_modules/.bin/esbuild ops/verify-existing-account.cjs.js --bundle --platform=node --format=cjs --outfile=dist/account-check.cjs && node ops/test-existing-account.cjs
RUN node_modules/.bin/esbuild ops/public-recovery.tsx --bundle --minify --outfile=dist/recovery.js && cp ops/recovery.cjs ops/recovery.css dist/ && node ops/test-public-recovery.mjs
RUN npm prune --omit=dev --ignore-scripts

# Production runtime stage
FROM node:22 AS avery-studio
WORKDIR /studio
COPY ops/avery-studio/package*.json ./
RUN npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund
COPY ops/avery-studio/ ./
RUN npm run build && mv dist studio && node test.cjs --built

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
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=avery-studio /studio/studio ./avery/studio
COPY --from=avery-studio /studio/server.cjs ./avery/server.cjs

EXPOSE 10000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||10000)+'/api/healthz', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

# Use dumb-init to handle signals properly
ENTRYPOINT ["/usr/bin/dumb-init", "--"]

CMD ["sh","-c","if [ \"$UNIFIED7_RUNTIME\" = account ]; then node -e 'require(\"./dist/account-check.cjs\").checkRuntime()' && exec node dist/server.cjs; elif [ \"$RENDER_SERVICE_ID\" = srv-dandh86gekts738k9tpg ]; then exec node avery/server.cjs; else exec node dist/recovery.cjs; fi"]
