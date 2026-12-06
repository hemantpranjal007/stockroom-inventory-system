# ---- build client ----
FROM node:20-alpine AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci || npm install
COPY client/ ./
RUN npm run build

# ---- server deps (pure-JS pg driver; no native build toolchain needed) ----
FROM node:20-alpine AS deps
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# ---- runtime ----
FROM node:20-alpine

# DATABASE_URL is required at runtime; pass it via docker run -e or docker-compose env.
# JWT_SECRET and ADMIN_PASSWORD are secrets — supply them the same way, never bake them in.
ENV NODE_ENV=production PORT=4000

WORKDIR /app
COPY --from=deps /app/server/node_modules server/node_modules
COPY server/ server/
COPY --from=client /app/client/dist client/dist

RUN chown -R node:node /app
USER node

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:4000/healthz || exit 1

WORKDIR /app/server
CMD ["node", "src/index.js"]
