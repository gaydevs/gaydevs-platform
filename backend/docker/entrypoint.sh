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
    if [[ -n "${SQLITE_DATABASE:-}" ]]; then
        export DB_DATABASE="$SQLITE_DATABASE"
    else
        # Explícito: sem isso, um DB_DATABASE do .env (ex.: o nome de um banco MySQL) valeria para o SQLite.
        export DB_DATABASE=/app/database/database.sqlite
    fi
    echo "[docker] Banco: SQLite (${DB_DATABASE})"
fi

# Padrões de desenvolvimento só para o servidor: o .env do backend, quando define um valor, vale mais.
# Ficam aqui, e não no environment do Compose, para os comandos `exec` (testes) não os herdarem.
dotenv_default() {
    local key="$1" default="$2" current="${!1:-}"
    if [[ -z "$current" ]]; then
        current="$(grep -s "^${key}=" .env | head -n1 | cut -d= -f2- | tr -d '"' || true)"
    fi
    if [[ -z "$current" ]] || [[ "$current" = "null" ]]; then
        export "$key=$default"
    fi
}
export APP_ENV=local
# Além de storage/logs/laravel.log, o log vai ao stderr do contêiner (`docker compose logs -f app`).
export LOG_STACK=single,stderr
# O .env.example deixa o remetente vazio e o envio falha sem ele (domínio .test é fictício).
dotenv_default MAIL_FROM_ADDRESS dev@gaydevs.test
# A tela de candidatura só abre com um WhatsApp de suporte válido; número fictício de desenvolvimento.
dotenv_default WHATSAPP_SUPPORT +5511900000000
# O cookie do candidato é Secure por padrão e o navegador o descarta em HTTP fora de localhost
# (IP ou nome da máquina na LAN); no contêiner de desenvolvimento ele fica sem Secure.
dotenv_default APPLICATION_COOKIE_SECURE false
# E-mail: fallback quando o serviço mailpit não existe.
export MAIL_MAILER="${MAIL_MAILER:-log}"

# E-mail: com o serviço `mailpit` na rede, o app envia por SMTP para ele (interface web em
# :MAILPIT_PORT, padrão 8025). Sem ele, vale o MAIL_MAILER do ambiente (log, em storage/logs/laravel.log).
if getent hosts mailpit >/dev/null 2>&1; then
    export MAIL_MAILER=smtp MAIL_HOST=mailpit MAIL_PORT=1025
    export MAIL_SCHEME=null MAIL_USERNAME=null MAIL_PASSWORD=null
    echo "[docker] E-mail: Mailpit (http://localhost:${MAILPIT_PORT:-8025})"
else
    echo "[docker] E-mail: ${MAIL_MAILER:-log}"
fi

# Acesso pela rede: cada host de LAN_HOSTS passa a ser stateful para o Sanctum (cookies de sessão
# por HTTP), com e sem a porta do Vite (FRONTEND_PORT). A lista base vem do .env do backend, se houver.
# O loopback com a FRONTEND_PORT do grupo entra sempre, mesmo sem LAN_HOSTS.
# LAN_HOSTS vazio ou com `*` libera qualquer host neste contêiner de desenvolvimento (o Sanctum compara
# com Str::is, que aceita `*`); o frontend faz o mesmo (VITE_ALLOWED_HOSTS no compose). Uma lista restringe.
stateful="${SANCTUM_STATEFUL_DOMAINS:-$(grep -s '^SANCTUM_STATEFUL_DOMAINS=' .env | head -n1 | cut -d= -f2- || true)}"
stateful="${stateful:-localhost:5173,127.0.0.1:5173,localhost,127.0.0.1}"
stateful="$stateful,localhost:${FRONTEND_PORT:-5173},127.0.0.1:${FRONTEND_PORT:-5173}"
lan_any=0
# Só não definido ou vazio: um valor só com separadores não libera (o Vite também não libera).
[[ -z "${LAN_HOSTS:-}" ]] && lan_any=1
IFS=',' read -ra lan_hosts <<< "${LAN_HOSTS:-}"
for host in "${lan_hosts[@]}"; do
    host="${host//[[:space:]]/}"
    if [[ "$host" = "*" ]]; then
        lan_any=1
    elif [[ -n "$host" ]]; then
        stateful="$stateful,$host:${FRONTEND_PORT:-5173},$host"
    fi
done
if [[ "$lan_any" = "1" ]]; then
    stateful="$stateful,*:${FRONTEND_PORT:-5173}"
    # Na porta 80 o navegador omite a porta do Origin, e só o `*` casa com o host sem ela.
    [[ "${FRONTEND_PORT:-5173}" = "80" ]] && stateful="$stateful,*"
fi
export SANCTUM_STATEFUL_DOMAINS="$stateful"

# Só o serviço principal (que o usuário acompanha em `docker compose logs app`) informa o resultado.
if [[ "${APP_BOOTSTRAP:-0}" = "1" ]]; then
    echo "[docker] Sanctum (cookies de sessão) aceita: ${SANCTUM_STATEFUL_DOMAINS}"
    if [[ "$lan_any" = "1" ]]; then
        echo "[docker] LAN_HOSTS vazio ou *: qualquer nome ou IP abre o frontend e o login na porta ${FRONTEND_PORT:-5173} (só para desenvolvimento, em rede de confiança)."
        echo "[docker] Para restringir, liste os hosts no .env da raiz (LAN_HOSTS=minha-maquina,192.168.0.10) e recrie TODOS os serviços juntos (docker compose up -d)."
    fi
fi

# Só o serviço principal prepara o projeto; os demais apenas herdam o resultado.
if [[ "${APP_BOOTSTRAP:-0}" = "1" ]]; then
    [[ -f .env ]] || cp .env.example .env
    [[ -f vendor/autoload.php ]] || composer install --no-interaction --prefer-dist
    grep -q '^APP_KEY=.\+' .env || php artisan key:generate --ansi
    if [[ "$DB_CONNECTION" = "sqlite" ]]; then
        touch "${SQLITE_DATABASE:-database/database.sqlite}"
    fi
    php artisan migrate --seed --force
fi

exec "$@"
