FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm install
RUN (npm audit --omit=dev --json > /tmp/npm-audit.json || true) && cat /tmp/npm-audit.json
COPY tsconfig.json ./
COPY src ./src
COPY test ./test
RUN npm test && npm run build && npm prune --omit=dev
ENV NODE_ENV=production
EXPOSE 10000
CMD ["npm", "start"]