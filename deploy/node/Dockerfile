FROM scratch AS ocr-wheels
COPY backend/runtime/node/ocr/requirements.txt /requirements.txt

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS api
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY backend/runtime/node/ocr/requirements.txt /tmp/ocr-requirements.txt
ARG OCR_OFFLINE=false
RUN --mount=type=bind,from=ocr-wheels,target=/wheels \
    python3 -m venv /opt/ocr \
    && PIP_NO_INDEX=$OCR_OFFLINE /opt/ocr/bin/pip install --no-cache-dir --find-links=/wheels -r /tmp/ocr-requirements.txt
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY backend ./backend
COPY packages ./packages
RUN mkdir /app/data && chown node:node /app/data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 OCR_PYTHON=/opt/ocr/bin/python NODE_DATABASE_PATH=/app/data/ntouer.sqlite
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:8787/api/v1/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "backend/runtime/node/main.ts"]

FROM api AS api-dev
USER root
RUN chown -R node:node /app/backend /app/packages
USER node

FROM node:24-bookworm-slim AS vite-dev
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && chown -R node:node /app
COPY --chown=node:node src ./src
COPY --chown=node:node packages ./packages
COPY --chown=node:node public ./public
COPY --chown=node:node index.html vite.config.ts tsconfig.json ./
USER node
EXPOSE 5173
CMD ["node", "node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]

FROM caddy:2 AS web-dev
COPY deploy/node/Caddyfile.dev /etc/caddy/Caddyfile
COPY deploy/node/dev-sw.js /srv/sw.js

FROM caddy:2 AS web
COPY --from=build /app/dist /srv
COPY deploy/node/Caddyfile /etc/caddy/Caddyfile
