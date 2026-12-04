import { useCallback, useEffect, useState } from 'react'
import { currentSession, logout as requestLogout, onUnauthorized, type AuthenticatedUser } from './api'

/** Carrega a sessão atual e expõe ações de atualizar e encerrar o login. */
export function useAuth() {
  const [user, setUser] = useState<AuthenticatedUser | null>(null)
  const [restoring, setRestoring] = useState(true)
  useEffect(() => {
    let active = true
    // A resposta pode chegar depois do unmount; active evita setState nesse caso.
    currentSession().then((sessionUser) => { if (active) setUser(sessionUser) }).catch(() => { if (active) setUser(null) }).finally(() => { if (active) setRestoring(false) })
    return () => { active = false }
  }, [])
  // Um 401 pode ser o fim da sessão (ou de outro tipo de sessão, como a de candidatura): só o servidor sabe.
  // Sem sessão, as seções mostram o login por cima do próprio esqueleto.
  useEffect(() => {
    if (!user) return
    let check: Promise<void> | null = null
    return onUnauthorized(() => check ??= currentSession()
      .then((sessionUser) => { if (sessionUser?.id !== user.id) setUser(sessionUser) })
      // Sem resposta do servidor, nada muda.
      .catch(() => undefined)
      .finally(() => { check = null }))
  }, [user])
  /** Reconsulta a sessão após uma autenticação bem-sucedida. */
  const refresh = useCallback(async () => { const sessionUser = await currentSession(); setUser(sessionUser); return sessionUser }, [])
  /** Encerra a sessão no backend e limpa o usuário local. */
  const logout = useCallback(async () => { await requestLogout(); setUser(null) }, [])
  return { user, restoring, refresh, logout }
}
