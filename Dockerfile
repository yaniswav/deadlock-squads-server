FROM oven/bun:1.4.4 AS deps

WORKDIR /usr/src/app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts

FROM oven/bun:1.4.4-slim AS runtime

RUN groupadd -r appuser && useradd -r -g appuser appuser && \
    mkdir -p /data /usr/src/app && \
    chown appuser:appuser /data /usr/src/app

WORKDIR /usr/src/app

COPY --chown=appuser:appuser --from=deps /usr/src/app/node_modules ./node_modules
COPY --chown=appuser:appuser package.json tsconfig.json ./
COPY --chown=appuser:appuser src ./src

USER appuser

ENV PORT=3010
ENV DB_PATH=/data/sync.db
VOLUME /data
EXPOSE 3010

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD bun -e "fetch('http://localhost:' + process.env.PORT + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

ENTRYPOINT ["bun", "run", "src/index.ts"]
