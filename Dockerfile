# syntax=docker/dockerfile:1.7

FROM node:24.19.0-alpine AS tooling

RUN npm install --global pnpm@10.34.5 \
    && mkdir -p /pnpm/store

ENV PNPM_HOME=/pnpm
ENV PNPM_STORE_DIR=/pnpm/store
ENV npm_config_store_dir=/pnpm/store
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /workspace

FROM tooling AS development

EXPOSE 5173

CMD ["sh", "-c", "pnpm install --store-dir /pnpm/store --frozen-lockfile=false && pnpm dev --host 0.0.0.0"]

FROM tooling AS build

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

FROM nginx:1.29-alpine AS production

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/dist /usr/share/nginx/html

EXPOSE 80
