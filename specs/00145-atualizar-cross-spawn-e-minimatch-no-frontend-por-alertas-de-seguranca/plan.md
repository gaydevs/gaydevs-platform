# Plano

Atualizar as duas dependências transitivas com npm em frontend. Manter os intervalos existentes e revisar o diff. Validar com npm ci, npm ls, npm audit --include=dev, lint, testes e build. Se houver regressão, reverter a atualização do lockfile e reavaliar as versões antes da release.
