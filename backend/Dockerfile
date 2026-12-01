FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY migrations ./migrations
COPY src ./src
# Photo reports MVP writes here (storage.ts); must exist before USER node.
RUN mkdir -p /app/uploads/photos && chown -R node:node /app/uploads
ENV NODE_ENV=production PORT=4000
EXPOSE 4000
USER node
CMD ["npx", "tsx", "src/index.ts"]
