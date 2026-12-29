# syntax=docker/dockerfile:1
# The website, built from the repository root:
#   docker build -f frontend/Dockerfile -t tempsdarret/frontend .

FROM node:24-alpine AS build
WORKDIR /app
RUN npm install --global pnpm@10.34.5
COPY . .
# --ignore-scripts: the root "prepare" script sets up git hooks, not needed here
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm config set store-dir /pnpm-store && \
    pnpm install --frozen-lockfile --ignore-scripts --filter @tempsdarret/frontend && \
    cd frontend && pnpm exec svelte-kit sync && pnpm run build

# The build bundles its dependencies, so nothing else is needed to run it
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/frontend/build ./build
COPY --from=build /app/frontend/package.json ./
USER node
CMD ["node", "build"]
