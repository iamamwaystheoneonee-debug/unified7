FROM node:22-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm pkg delete scripts.postinstall && npm ci
COPY . .
RUN npm run build \
 && ./node_modules/.bin/esbuild ops/portable/ledger-tool.ts --bundle --platform=node --format=cjs --outfile=dist/ledger-tool.cjs \
 && npm prune --omit=dev --ignore-scripts
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=10000
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/start.cjs ./start.cjs
COPY --from=build --chown=node:node /app/ops/portable/backup-worker.mjs ./ops/portable/backup-worker.mjs
COPY --from=build --chown=node:node /app/config ./config
RUN mkdir /data && chown node:node /data
RUN mkdir /archives && chown node:node /archives
USER node
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD node -e "fetch('http://127.0.0.1:10000/api/health',{signal:AbortSignal.timeout(4000)}).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","start.cjs"]
