FROM node:20-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000 \
    STATIC_DIR=/app/public

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY backend/server.js ./
COPY frontend/ ./public/

RUN mkdir -p /app/data && chown -R node:node /app

USER node

EXPOSE 4000

CMD ["node", "server.js"]
