# API Amane v2 — image de production (Node 20, npm workspaces).
# Construire depuis la RACINE du dépôt :  docker build -f apps/api/Dockerfile -t amane-api .

# 1. Le back-office React (servi sur /app), construit dans l'image : le dossier apps/web/dist
#    n'est pas dans le dépôt. S'il ne se construit pas, l'image part quand même, sans /app
#    (le CRM, l'API et le WebSocket n'en dépendent pas).
FROM node:20-alpine AS web
WORKDIR /srv
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN (npm ci --workspace packages/shared --workspace apps/web --no-audit --no-fund --legacy-peer-deps \
      || npm install --workspace packages/shared --workspace apps/web --no-audit --no-fund --legacy-peer-deps) \
 && (npm run build --workspace apps/web || (cd apps/web && npx vite build)) \
 || (echo "Back-office non construit : /app absent" && rm -rf apps/web/dist && mkdir -p apps/web/dist)

# 2. L'API.
FROM node:20-alpine AS base
WORKDIR /srv
ENV NODE_ENV=production

# Manifestes d'abord (cache des dépendances).
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN npm ci --omit=dev --workspace packages/shared --workspace apps/api --no-audit --no-fund --legacy-peer-deps \
 || npm install --omit=dev --workspace packages/shared --workspace apps/api --no-audit --no-fund --legacy-peer-deps

# Code : paquet partagé, API, et ce que l'API sert en statique (back-office construit, CRM historique, site).
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY crm crm
COPY site site
COPY --from=web /srv/apps/web/dist apps/web/dist

ENV PORT=3000 HOST=0.0.0.0
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "apps/api/src/server.js"]
