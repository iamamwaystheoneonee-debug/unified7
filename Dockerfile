# Build and runtime use the same Debian release for native module compatibility.
FROM node:22-bookworm AS builder
WORKDIR /app
ENV NODE_OPTIONS="--max-old-space-size=4096"

COPY package*.json ./
RUN npm pkg delete scripts.postinstall && npm_config_build_from_source=true npm ci

COPY . .
RUN npm run build
RUN npm prune --omit=dev --ignore-scripts

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=10000

RUN apt-get update && apt-get install -y --no-install-recommends \
    dumb-init \
    ca-certificates \
    libstdc++6 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/package-lock.json ./package-lock.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/start.cjs ./start.cjs

RUN test -s dist/server.cjs && test -s dist/index.html && node --check start.cjs

EXPOSE 10000

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "const q=require('http').get({hostname:'127.0.0.1',port:process.env.PORT||10000,path:'/api/health'},r=>{r.resume();if(r.statusCode!==200)process.exitCode=1});q.on('error',()=>{process.exitCode=1});q.setTimeout(8000,()=>q.destroy())"

ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["node", "start.cjs"]
