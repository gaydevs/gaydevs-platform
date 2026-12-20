import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, messageForApiError } from '../auth/api'
import { MEMBER_LIST_REFRESH_MS } from '../../components/useMemberList'
import { getMember, type MemberDetail } from './membersApi'

/** Ficha de um membro: carrega ao abrir e atualiza sem piscar, exceto enquanto uma ação está em andamento (`paused`). */
export function useMemberDetail({ enabled, id, paused }: { enabled: boolean; id?: string; paused: boolean }) {
  const [state, setState] = useState<{ id: string; detail: MemberDetail | null; error: string; notFound: boolean; forbidden: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const pausedRef = useRef(paused)
  useEffect(() => { pausedRef.current = paused })
  // Resultado de ação (PATCH) entra aqui; uma atualização que já estava em voo e começou antes dele não o sobrescreve.
  const generation = useRef(0)

  useEffect(() => {
    if (!enabled || !id) return
    let active = true
    let current: AbortController | null = null
    const refresh = async () => {
      if (!active || current || pausedRef.current) return
      const controller = new AbortController()
      current = controller
      const started = generation.current
      try {
        const detail = await getMember(id, controller.signal)
        if (!active || controller.signal.aborted || started !== generation.current) return
        setState({ id, detail, error: '', notFound: false, forbidden: false })
      } catch (reason) {
        if (!active || controller.signal.aborted) return
        if (reason instanceof ApiError && reason.status === 404) setState({ id, detail: null, error: '', notFound: true, forbidden: false })
        // Perdeu a permissão (ex.: outra pessoa desativou quem está olhando): a ficha some em vez de ficar com ações que não valem mais.
        else if (reason instanceof ApiError && reason.status === 403) setState({ id, detail: null, error: '', notFound: false, forbidden: true })
        else setState(previous => previous?.id === id && previous.detail ? previous : { id, detail: null, error: messageForApiError(reason), notFound: false, forbidden: false })
      } finally {
        if (current === controller) current = null
      }
    }
    const refreshVisible = () => { if (document.visibilityState !== 'hidden') void refresh() }
    void refresh()
    const interval = window.setInterval(refreshVisible, MEMBER_LIST_REFRESH_MS)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      active = false
      current?.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [enabled, id, attempt])

  const setDetail = useCallback((detail: MemberDetail) => {
    generation.current += 1
    setState(previous => ({ id: previous?.id ?? detail.user.id, detail, error: '', notFound: false, forbidden: false }))
  }, [])
  const retry = useCallback(() => { setState(null); setAttempt(count => count + 1) }, [])
  const own = enabled && id && state?.id === id ? state : null
  return { detail: own?.detail ?? null, error: own?.error ?? '', notFound: own?.notFound ?? false, forbidden: own?.forbidden ?? false, setDetail, retry }
}
