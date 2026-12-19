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
    unset DB_HOST DB_PORT DB_USERNAME DB_PASSWORD
    if [ -n "${SQLITE_DATABASE:-}" ]; then
        export DB_DATABASE="$SQLITE_DATABASE"
    else
        unset DB_DATABASE
    fi
    echo "[docker] Banco: SQLite (${SQLITE_DATABASE:-database/database.sqlite})"
fi

# E-mail: com o serviço `mailpit` na rede, o app envia por SMTP para ele (interface web em
# :8025). Sem ele, vale o MAIL_MAILER do ambiente (log, em storage/logs/laravel.log).
if getent hosts mailpit >/dev/null 2>&1; then
    export MAIL_MAILER=smtp MAIL_HOST=mailpit MAIL_PORT=1025
    export MAIL_SCHEME=null MAIL_USERNAME=null MAIL_PASSWORD=null
    echo "[docker] E-mail: Mailpit (http://localhost:8025)"
else
    echo "[docker] E-mail: ${MAIL_MAILER:-log}"
fi

# Acesso pela rede: cada host de LAN_HOSTS passa a ser stateful para o Sanctum (cookies de sessão
# por HTTP), com e sem a porta do Vite. A lista base vem do .env do backend, se houver.
if [ -n "${LAN_HOSTS:-}" ]; then
    stateful="${SANCTUM_STATEFUL_DOMAINS:-$(grep -s '^SANCTUM_STATEFUL_DOMAINS=' .env | head -n1 | cut -d= -f2- || true)}"
    stateful="${stateful:-localhost:5173,127.0.0.1:5173,localhost,127.0.0.1}"
    IFS=',' read -ra lan_hosts <<< "$LAN_HOSTS"
    for host in "${lan_hosts[@]}"; do
        host="${host//[[:space:]]/}"
        [ -n "$host" ] && stateful="$stateful,$host:5173,$host"
    done
    export SANCTUM_STATEFUL_DOMAINS="$stateful"
fi

# Só o serviço principal prepara o projeto; os demais apenas herdam o resultado.
if [ "${APP_BOOTSTRAP:-0}" = "1" ]; then
    [ -f .env ] || cp .env.example .env
    [ -f vendor/autoload.php ] || composer install --no-interaction --prefer-dist
    grep -q '^APP_KEY=.\+' .env || php artisan key:generate --ansi
    if [ "$DB_CONNECTION" = "sqlite" ]; then
        touch "${SQLITE_DATABASE:-database/database.sqlite}"
    fi
    php artisan migrate --seed --force
fi

exec "$@"
