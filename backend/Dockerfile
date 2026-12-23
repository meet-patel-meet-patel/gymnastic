# syntax=docker/dockerfile:1
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
# Run as an unprivileged user with a read-only filesystem (see docker-compose.yml).
RUN groupadd -r ossa && useradd -r -g ossa -s /usr/sbin/nologin ossa
COPY --from=build --chown=ossa:ossa /app/node_modules ./node_modules
COPY --from=build --chown=ossa:ossa /app/dist ./dist
COPY --chown=ossa:ossa package.json ./
USER ossa
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/server.js"]
