FROM node:22-bookworm-slim

WORKDIR /app

RUN sed -i 's/deb.debian.org/mirrors.cloud.tencent.com/g; s/security.debian.org/mirrors.cloud.tencent.com/g' /etc/apt/sources.list.d/debian.sources \
  && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --registry=https://registry.npmmirror.com

COPY prisma ./prisma
COPY nest-cli.json tsconfig.json ./
COPY src ./src
RUN npx prisma generate && npm run build && npm prune --omit=dev

ENV NODE_ENV=production
EXPOSE 3100
CMD ["node", "dist/main.js"]
