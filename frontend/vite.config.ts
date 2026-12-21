import { defineConfig, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Platform base: Vite's BASE_URL and, through __PLATFORM_BASE__, the route matching (src/routes.ts).
// Vitest always runs with BASE_URL '/', so routes read this constant instead.
const base = '/gaydevs/platform/'

// Backend do proxy de desenvolvimento. Fora do Docker o padrão serve; no contêiner o
// compose aponta para o serviço da API (http://app:8000), pois localhost seria o próprio front.
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8000'

// O Vite recusa requisições cujo Host não seja localhost ou um IP. Para abrir o dev server por um
// nome de máquina da rede (ex.: http://minha-maquina:5173), liste-o em VITE_ALLOWED_HOSTS, separado por vírgulas.
// No Docker de desenvolvimento (VITE_DOCKER_DEV=1, definido pelo compose), `*` aceita qualquer host, e é o valor
// usado quando LAN_HOSTS está vazio. Fora dele `*` é só um item da lista, sem liberar nada.
const allowedHostsList = (process.env.VITE_ALLOWED_HOSTS ?? '').split(',').map((host) => host.trim()).filter(Boolean)
const allowAnyHost = process.env.VITE_DOCKER_DEV === '1' && allowedHostsList.includes('*')
const allowedHosts = allowAnyHost ? true : allowedHostsList

/**
 * Vite only serves the base with its trailing slash ("did you mean to visit /gaydevs/platform/?").
 * Redirect /gaydevs/platform to /gaydevs/platform/ in dev and preview, as Apache already does in production.
 */
function redirectBaseWithoutSlash(): Plugin {
  const bare = base.replace(/\/$/, '')
  const redirect: Connect.NextHandleFunction = (request, response, next) => {
    const [path, query] = (request.url ?? '').split(/\?(.*)/s)
    if (path !== bare) return next()
    response.statusCode = 302
    response.setHeader('Location', query ? `${base}?${query}` : base)
    response.end()
  }
  return {
    name: 'redirect-base-without-slash',
    configureServer: (server) => { server.middlewares.use(redirect) },
    configurePreviewServer: (server) => { server.middlewares.use(redirect) },
  }
}

/**
 * O Vite recusa um Host desconhecido com uma mensagem que manda editar o vite.config.js. Neste projeto o
 * caminho é `LAN_HOSTS` (Docker) ou `VITE_ALLOWED_HOSTS` (fora dele), então a resposta 403 ganha essa dica.
 * A verificação de host roda antes dos middlewares dos plugins; por isso o invólucro entra no início da
 * pilha. Se a pilha do connect mudar, a dica deixa de aparecer, sem afetar o servidor.
 */
function explainBlockedHost(): Plugin {
  const explain: Connect.NextHandleFunction = (request, response, next) => {
    const end = response.end.bind(response) as (...args: unknown[]) => unknown
    response.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (response.statusCode === 403 && typeof chunk === 'string' && chunk.startsWith('Blocked request.')) {
        const host = (request.headers.host ?? '').replace(/:\d+$/, '')
        chunk += `\n\nNeste projeto, libere o nome por LAN_HOSTS (Docker: LAN_HOSTS=${host || '<nome>'} no .env da raiz e `
          + 'recrie todos os serviços juntos com `docker compose up -d`) ou, fora do Docker, por VITE_ALLOWED_HOSTS. '
          + 'Não é preciso editar o vite.config.ts.'
      }
      return end(chunk, ...rest)
    }) as typeof response.end
    next()
  }
  const install = (server: { middlewares: Connect.Server }) => {
    const stack = (server.middlewares as { stack?: { route: string, handle: Connect.HandleFunction }[] }).stack
    if (Array.isArray(stack)) stack.unshift({ route: '', handle: explain })
  }
  return {
    name: 'explain-blocked-host',
    configureServer: (server) => { install(server) },
    configurePreviewServer: (server) => { install(server) },
  }
}

export default defineConfig({
  plugins: [react(), redirectBaseWithoutSlash(), explainBlockedHost()],
  base,
  define: { __PLATFORM_BASE__: JSON.stringify(base) },
  server: {
    // Permite testar o frontend em celulares e outros dispositivos da LAN.
    // O backend continua sendo acessado pelo proxy local abaixo.
    host: true,
    ...(allowAnyHost || allowedHostsList.length > 0 ? { allowedHosts } : {}),
    proxy: {
      '/gaydevs/api': {
        target: apiProxyTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/gaydevs\/api/, ''),
      },
    },
  },
  preview: {
    // Mantém o mesmo comportamento quando a build é servida para validação.
    host: true,
  },
})
