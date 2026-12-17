import { useCallback, useEffect, useRef, useState } from 'react'
import { currentSession, logout as requestLogout, onUnauthorized, type AuthenticatedUser } from './api'

/** Carrega a sessão atual e expõe ações de atualizar e encerrar o login. */
export function useAuth() {
  const [user, setUser] = useState<AuthenticatedUser | null>(null)
  const [restoring, setRestoring] = useState(true)
  // Cada refresh ou logout começa uma geração nova: uma consulta da sessão iniciada antes não sobrescreve o que veio
  // depois (o mesmo id pode voltar no refresh, então comparar o usuário não basta).
  const generation = useRef(0)
  useEffect(() => {
    let active = true
    const started = generation.current
    const current = () => active && generation.current === started
    // A resposta pode chegar depois do unmount; active evita setState nesse caso.
    currentSession().then((sessionUser) => { if (current()) setUser(sessionUser) }).catch(() => { if (current()) setUser(null) }).finally(() => { if (active) setRestoring(false) })
    return () => { active = false }
  }, [])
  // Um 401 pode ser o fim da sessão (ou de outro tipo de sessão, como a de candidatura): só o servidor sabe.
  // Sem sessão, as seções mostram o login por cima do próprio esqueleto.
  useEffect(() => {
    if (!user) return
    let check: Promise<void> | null = null
    return onUnauthorized(() => {
      const started = generation.current
      return check ??= currentSession()
        .then((sessionUser) => { if (generation.current === started && sessionUser?.id !== user.id) setUser(sessionUser) })
        // Sem resposta do servidor, nada muda.
        .catch(() => undefined)
        .finally(() => { check = null })
    })
  }, [user])
  /** Reconsulta a sessão após uma autenticação bem-sucedida. */
  const refresh = useCallback(async () => {
    const started = ++generation.current
    const sessionUser = await currentSession()
    if (generation.current === started) setUser(sessionUser)
    return sessionUser
  }, [])
  /** Encerra a sessão no backend e limpa o usuário local. */
  const logout = useCallback(async () => { generation.current++; await requestLogout(); setUser(null) }, [])
  return { user, restoring, refresh, logout }
}
