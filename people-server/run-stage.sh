#!/bin/bash
# Сервер друзей витрины, СТЕЙДЖ. Наружу порт не открыт: ходит только nginx витрины по сети client_default.
docker rm -f crownville-survivors-people-stage >/dev/null 2>&1
docker run -d --name crownville-survivors-people-stage --restart unless-stopped --network client_default --network-alias surv-people \
  --user node --memory 128m --log-opt max-size=5m --log-opt max-file=2 -e BOT_IDS=9077332444,8895618585,8944887746 -e HERO_FILE=/heroes/heroes.json -e ONLINE_FILE=/online/online.json -e MR_AUTH=https://memberrewards.pro/api/survivors/ref/me \
  -v /root/projects/crownville/survivors/people-server/server.mjs:/app/server.mjs:ro \
  -v /root/projects/crownville/survivors/people-server/heroes:/heroes:ro \
  -v /root/projects/crownville/survivors/people-server/online:/online:ro \
  -v /root/projects/crownville/survivors/people-server/data-stage:/data node:20-alpine node /app/server.mjs
