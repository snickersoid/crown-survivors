#!/usr/bin/env bash
# Рендер набора витрин: ps-run.sh pack1:shot pack2:shot ...
cp /tmp/packshots/render.html /tmp/packshots/www/render.html
curl -s -o /dev/null -w "сервер сцены: %{http_code}\n" http://127.0.0.1:8765/render.html || true
if ! curl -s -o /dev/null http://127.0.0.1:8765/render.html; then (cd /tmp/packshots/www && setsid nohup python3 -m http.server 8765 --bind 127.0.0.1 >/tmp/packshots/http.log 2>&1 < /dev/null &); sleep 1; fi
cd /tmp/nl-chain
for a in "$@"; do timeout 400 node /tmp/packshots/packshot.mjs ${a%%:*} ${a##*:}; done
