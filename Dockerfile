FROM oven/bun:1.4.4 AS builder

WORKDIR /usr/src/app

RUN apt-get -y update && \
    apt-get -y install curl && \
    rm -rf /var/lib/apt/lists/*

ARG NODE_VERSION=24.22.1
RUN curl -L https://raw.githubusercontent.com/tj/n/master/bin/n -o n && \
    bash n $NODE_VERSION && \
    rm n && \
    npm install -g n && \
    corepack enable && \
    corepack prepare pnpm@11.18.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .pnpmfile.mjs turbo.json ./
COPY packages ./packages
COPY tools ./tools
COPY scripts ./scripts
COPY apps/sync-server ./apps/sync-server

RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter @deadlock-mods/sync-server...

FROM oven/bun:1.4.4-slim AS runtime

RUN groupadd -r appuser && useradd -r -g appuser appuser && \
    mkdir -p /data /usr/src/app && \
    chown appuser:appuser /data /usr/src/app

WORKDIR /usr/src/app

COPY --chown=appuser:appuser --from=builder /usr/src/app ./

USER appuser

ENV PORT=3010
ENV DB_PATH=/data/sync.db
VOLUME /data
EXPOSE 3010

WORKDIR /usr/src/app/apps/sync-server

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD bun -e "fetch('http://localhost:' + process.env.PORT + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

ENTRYPOINT ["bun", "run", "src/index.ts"]
