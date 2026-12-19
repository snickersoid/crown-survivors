FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.mjs crown-gold.mjs enemy-sim.mjs new-lands.mjs ./
EXPOSE 3080
CMD ["node","server.mjs"]
