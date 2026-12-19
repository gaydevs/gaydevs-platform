# Ambiente de desenvolvimento do backend: PHP 8.3 com as extensões exigidas em
# docs/backend-hosting-requirements.md e Xdebug sempre carregado.
# Não é uma imagem de produção: a hospedagem real não usa contêineres.
FROM php:8.3-cli

ARG UID=1000
ARG GID=1000

# Já embutidas na imagem oficial: ctype, curl, dom, fileinfo, filter, hash,
# mbstring, openssl, PDO, pdo_sqlite, session, sodium, tokenizer e xml.
RUN apt-get update \
    && apt-get install -y --no-install-recommends git unzip libicu-dev libzip-dev $PHPIZE_DEPS \
    && docker-php-ext-install -j"$(nproc)" intl pdo_mysql zip \
    && pecl install xdebug \
    && docker-php-ext-enable xdebug \
    && apt-get purge -y $PHPIZE_DEPS \
    && rm -rf /var/lib/apt/lists/* /tmp/pear

# O Xdebug só inicia quando a requisição traz XDEBUG_TRIGGER (cookie, query ou
# variável de ambiente). host.docker.internal aponta para o VS Code no host.
RUN { \
        echo 'xdebug.mode=debug'; \
        echo 'xdebug.start_with_request=trigger'; \
        echo 'xdebug.client_host=host.docker.internal'; \
        echo 'xdebug.client_port=9003'; \
    } > /usr/local/etc/php/conf.d/zz-xdebug-dev.ini

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Usuário com o mesmo UID/GID do host, para que vendor/, storage/ e .env criados
# no bind mount não pertençam ao root.
RUN groupadd --gid "${GID}" app \
    && useradd --uid "${UID}" --gid "${GID}" --create-home app

COPY docker/entrypoint.sh /usr/local/bin/docker-entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint \
    && chmod 755 /usr/local/bin/docker-entrypoint

USER app
WORKDIR /app
EXPOSE 8000

ENTRYPOINT ["docker-entrypoint"]
# --no-reload: sem ele o `artisan serve` descarta do servidor as variáveis de
# ambiente que também existem no .env, e as do contêiner (banco, log) se perdem.
CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000", "--no-reload"]
