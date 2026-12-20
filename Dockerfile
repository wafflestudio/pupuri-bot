FROM oven/bun:1.3.3-slim as builder

WORKDIR /app

COPY . .
RUN bun install --frozen-lockfile
RUN bun run build

FROM oven/bun:1.3.3-slim as runner

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/dist /app/dist
COPY --from=builder /app/package.json /app/package.json

EXPOSE 3000

CMD ["bun", "start:server"]
