import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'

/**
 * Fechamento padrão dos modais: trava a rolagem da página, fecha com Esc ou clique fora e espera a animação de
 * saída. Enquanto `busy`, só um fechamento forçado (a ação terminou) fecha.
 */
export function useDialogClose(onClose: () => void, busy = false) {
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef<number | null>(null)
  const closeDialog = useCallback((force = false) => {
    if (closing || (busy && !force)) return
    setClosing(true)
    closeTimer.current = window.setTimeout(onClose, 220)
  }, [busy, closing, onClose])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDialog() }
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [closeDialog])

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
  }, [])

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => { if (event.target === event.currentTarget) closeDialog() }

  return { closing, closeDialog, closeFromBackdrop }
}
