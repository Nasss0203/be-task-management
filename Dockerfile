FROM node:22-bookworm-slim AS deps
WORKDIR /app

COPY package*.json ./
RUN npm install -g npm@11.19.0 \
  && npm ci \
  && npm install @css-inline/css-inline-linux-x64-gnu@0.20.0 --no-save

FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS tools
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates postgresql-common \
  && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
  && apt-get install -y --no-install-recommends postgresql-client-18 \
  && rm -rf /var/lib/apt/lists/*

COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS prod-deps
WORKDIR /app


ENV NODE_ENV=production
COPY package*.json ./
RUN npm install -g npm@11.19.0 \
  && npm ci --omit=dev \
  && npm install @css-inline/css-inline-linux-x64-gnu@0.20.0 --omit=dev --no-save \
  && npm cache clean --force

FROM node:22-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY --from=prod-deps /app/node_modules ./node_modules
RUN node_modules/.bin/playwright install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/dist ./dist
COPY package*.json ./

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/v1/health').then((response) => process.exit(response.ok ? 0 : 1), () => process.exit(1))"

CMD ["node", "dist/main.js"]
