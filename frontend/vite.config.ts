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
const allowedHosts = (process.env.VITE_ALLOWED_HOSTS ?? '').split(',').map((host) => host.trim()).filter(Boolean)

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

export default defineConfig({
  plugins: [react(), redirectBaseWithoutSlash()],
  base,
  define: { __PLATFORM_BASE__: JSON.stringify(base) },
  server: {
    // Permite testar o frontend em celulares e outros dispositivos da LAN.
    // O backend continua sendo acessado pelo proxy local abaixo.
    host: true,
    ...(allowedHosts.length > 0 ? { allowedHosts } : {}),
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
