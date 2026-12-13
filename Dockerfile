# Build stage
FROM node:22 AS builder
WORKDIR /app
ENV NODE_OPTIONS="--max-old-space-size=4096"

COPY package*.json ./
RUN npm pkg delete scripts.postinstall && npm_config_build_from_source=true npm ci

COPY . .
RUN npm run build
RUN npm prune --omit=dev --ignore-scripts

# Production runtime stage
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

EXPOSE 10000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:10000/api/healthz', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

# Use dumb-init to handle signals properly
ENTRYPOINT ["/usr/bin/dumb-init", "--"]

CMD ["node", "dist/server.cjs"]
