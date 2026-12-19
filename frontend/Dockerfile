# Ambiente de desenvolvimento do frontend (Vite + React). Não é uma imagem de
# produção: o deploy publica o `dist/` estático na DreamHost.
# A versão do Node acompanha o .nvmrc e o CI.
FROM node:24.15.0-bookworm-slim

ARG UID=1000
ARG GID=1000

# O usuário `node` da imagem passa a ter o UID/GID do host, para que os arquivos
# criados no bind mount não pertençam ao root.
# `-o` aceita IDs que a imagem já usa (ex.: GID 100, grupo `users`).
RUN groupmod -o --gid "${GID}" node \
    && usermod -o --uid "${UID}" --gid "${GID}" node \
    && mkdir -p /app/node_modules \
    && chown -R node:node /app

COPY docker/entrypoint.sh /usr/local/bin/docker-entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint \
    && chmod 755 /usr/local/bin/docker-entrypoint

USER node
WORKDIR /app
EXPOSE 5173

ENTRYPOINT ["docker-entrypoint"]
# O vite.config.ts já escuta em todas as interfaces (`server.host: true`).
CMD ["npm", "run", "dev"]
