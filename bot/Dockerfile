FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund 2>/dev/null || true
COPY bot.mjs start-*.jpg start-i18n.json ./
CMD ["node", "bot.mjs"]
