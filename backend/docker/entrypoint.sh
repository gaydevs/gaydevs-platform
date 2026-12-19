#!/usr/bin/env bash
set -euo pipefail

cd /app

# Banco: usa o MySQL quando o serviço `mysql` (profile do Compose) está na rede;
# caso contrário, SQLite. Valores exportados valem só para este processo e para
# o comando final, e prevalecem sobre o .env do backend.
if getent hosts mysql >/dev/null 2>&1; then
    export DB_CONNECTION=mysql
    export DB_HOST=mysql
    export DB_PORT=3306
    export DB_DATABASE="${MYSQL_DATABASE:?}"
    export DB_USERNAME="${MYSQL_USER:?}"
    export DB_PASSWORD="${MYSQL_PASSWORD:?}"
    echo "[docker] Banco: MySQL (serviço mysql)"
else
    export DB_CONNECTION=sqlite
    unset DB_HOST DB_PORT DB_DATABASE DB_USERNAME DB_PASSWORD
    echo "[docker] Banco: SQLite (database/database.sqlite)"
fi

# Só o serviço principal prepara o projeto; os demais apenas herdam o resultado.
if [ "${APP_BOOTSTRAP:-0}" = "1" ]; then
    [ -f .env ] || cp .env.example .env
    [ -f vendor/autoload.php ] || composer install --no-interaction --prefer-dist
    grep -q '^APP_KEY=.\+' .env || php artisan key:generate --ansi
    if [ "$DB_CONNECTION" = "sqlite" ]; then
        touch database/database.sqlite
    fi
    php artisan migrate --seed --force
fi

exec "$@"
