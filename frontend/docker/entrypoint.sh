#!/usr/bin/env bash
set -euo pipefail

cd /app

# node_modules fica num volume nomeado (binários Linux, isolados do host). Reinstala
# quando o package-lock.json muda, comparando com o hash da última instalação.
stamp=node_modules/.docker-lock-hash
current="$(sha256sum package-lock.json | cut -d' ' -f1)"
if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$current" ]; then
    echo "[docker] npm ci"
    npm ci
    echo "$current" > "$stamp"
fi

exec "$@"
