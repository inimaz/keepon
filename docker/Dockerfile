# keepOn web UI and API (k serve). Tasks are stored in /data: mount a volume there.
FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN pnpm build && pnpm prune --prod

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production KEEPON_DIR=/data
COPY package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/lib ./lib
COPY web ./web
EXPOSE 3000
CMD ["node", "lib/index.js", "serve", "--host", "0.0.0.0", "--port", "3000"]
