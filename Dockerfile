FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY health-units.js health-export.js export-types.json export-worker.js ./
COPY readings.js BrowserHealth.jsx index.html Setup.jsx main.jsx style.css local.js records.js health-types.json clock.js brief.js ./
COPY public public
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production DB_PATH=/data/forma.db PORT=3000
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY docker-start.js server.js callbacks.js clock.js brief.js health.js records.js health-types.json oauth.js package.json ./
RUN mkdir /data && chown node:node /data
EXPOSE 3000
CMD ["node","docker-start.js"]
