# syntax=docker/dockerfile:1
# One image recipe for all six backend services (ADR-018).
#   docker build --build-arg SERVICE=user-service -t tempsdarret/user-service .

FROM node:24-alpine AS build
ARG SERVICE
WORKDIR /app
RUN npm install --global pnpm@10.34.5
COPY . .
# --ignore-scripts: the root "prepare" script sets up git hooks, not needed here
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm config set store-dir /pnpm-store && \
    pnpm install --frozen-lockfile --ignore-scripts --filter @tempsdarret/shared && \
    pnpm --filter @tempsdarret/shared build && \
    rm -rf node_modules packages/*/node_modules && \
    pnpm install --frozen-lockfile --ignore-scripts --prod \
      --filter tempsdarret-studio --filter "@tempsdarret/${SERVICE:?pass --build-arg SERVICE=<name>}..." && \
    mv "services/$SERVICE" /service && rm -rf services && mkdir services && mv /service "services/$SERVICE"

FROM node:24-alpine
ARG SERVICE
RUN if [ "$SERVICE" = "file-service" ]; then apk add --no-cache perl; fi
ENV NODE_ENV=production
WORKDIR /app/services/${SERVICE}
COPY --from=build /app /app
# Only the photo store is writable by the service
RUN mkdir -p /app/storage && chown node:node /app/storage
USER node
CMD ["node", "--import", "tsx", "src/main.ts"]
