import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../features/auth/api'

/** Mesmo ritmo da lista de enquetes: atualização silenciosa a cada 15 s e ao voltar para a aba. */
export const MEMBER_LIST_REFRESH_MS = 15_000

export interface ListedMember { id: string; name: string }

export interface MemberListState<T> {
  /** `null` até a primeira resposta. */
  members: T[] | null
  error: string
  /** 401/403/409: parou de atualizar; só uma nova tentativa explícita (ou outra sessão) retoma. */
  blocked: boolean
  forbidden: boolean
  retry: () => void
}

const byName = <T extends ListedMember>(a: T, b: T) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id)

/**
 * Lista de gdevs para o MemberPicker. Carrega ao montar, atualiza sem piscar enquanto a aba está visível e mantém o
 * último resultado se uma atualização falhar. `load` pode mudar a cada render; `scope` (ex.: o id de quem está logado)
 * reinicia a lista quando muda.
 */
export function useMemberList<T extends ListedMember>({ load, enabled = true, scope = '' }: { load: (signal: AbortSignal) => Promise<T[]>; enabled?: boolean; scope?: string }): MemberListState<T> {
  const [snapshot, setSnapshot] = useState<{ scope: string; members: T[] | null; error: string; blocked: boolean; forbidden: boolean } | null>(null)
  const loader = useRef(load)
  useEffect(() => { loader.current = load })
  const refreshNow = useRef<() => void>(() => undefined)

  useEffect(() => {
    if (!enabled) return
    let active = true
    let blocked = false
    let loaded = false
    let current: AbortController | null = null

    const refresh = async () => {
      if (!active || blocked || current) return
      const controller = new AbortController()
      current = controller
      try {
        const items = await loader.current(controller.signal)
        if (!active || controller.signal.aborted) return
        loaded = true
        setSnapshot({ scope, members: [...items].sort(byName), error: '', blocked: false, forbidden: false })
      } catch (reason) {
        if (!active || controller.signal.aborted) return
        if (reason instanceof ApiError && [401, 403, 409].includes(reason.status)) {
          blocked = true
          setSnapshot({ scope, members: null, error: reason.status === 403 ? 'Área restrita.' : 'Sessão alterada. Recarregue a página.', blocked: true, forbidden: reason.status === 403 })
        } else if (!loaded) {
          setSnapshot({ scope, members: null, error: 'Não foi possível carregar os gdevs.', blocked: false, forbidden: false })
        }
      } finally {
        if (current === controller) current = null
      }
    }
    const refreshVisible = () => { if (document.visibilityState !== 'hidden') void refresh() }
    refreshNow.current = () => { blocked = false; void refresh() }
    void refresh()
    const interval = window.setInterval(refreshVisible, MEMBER_LIST_REFRESH_MS)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      active = false
      current?.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [enabled, scope])

  const retry = useCallback(() => refreshNow.current(), [])
  const own = enabled && snapshot?.scope === scope ? snapshot : null
  return { members: own?.members ?? null, error: own?.error ?? '', blocked: own?.blocked ?? false, forbidden: own?.forbidden ?? false, retry }
}
