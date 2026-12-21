# syntax=docker/dockerfile:1
# Một Dockerfile duy nhất cho app monolith (BE/services/standalone + 6 miền + @phucvi/database).
# Ngữ cảnh build là GỐC repo: docker build -f BE/infra/docker/Dockerfile .

FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /app

# ───────── build: cài dependency và sinh Prisma client chung (@phucvi/database) ─────────
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY FE/package.json FE/package.json
COPY BE/packages/database/package.json BE/packages/database/package.json
COPY BE/packages/shared-library/package.json BE/packages/shared-library/package.json
COPY BE/services/user/package.json BE/services/user/package.json
COPY BE/services/catalog/package.json BE/services/catalog/package.json
COPY BE/services/ordering/package.json BE/services/ordering/package.json
COPY BE/services/customer/package.json BE/services/customer/package.json
COPY BE/services/affiliate/package.json BE/services/affiliate/package.json
COPY BE/services/tracking/package.json BE/services/tracking/package.json
COPY BE/services/gateway/package.json BE/services/gateway/package.json
COPY BE/services/standalone/package.json BE/services/standalone/package.json
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "!figma-make-app"

COPY BE/packages BE/packages
COPY BE/services BE/services
RUN cd BE/packages/database \
    && DATABASE_URL="mysql://build:build@localhost:3306/build" \
       node node_modules/prisma/build/index.js generate

# ───────── runtime ─────────
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
COPY --chown=node:node BE/infra/docker/entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh
RUN mkdir -p /data/uploads /data/private && chown node:node /data/uploads /data/private
USER node
ENTRYPOINT ["/entrypoint.sh"]
