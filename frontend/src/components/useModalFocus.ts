import { useEffect, useRef, type KeyboardEvent } from 'react'

const focusable = 'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Foco de um modal: ao abrir, vai para o primeiro controle do modal; Tab e Shift+Tab circulam dentro dele; ao fechar,
 * volta para quem o abriu. `ref` vai no elemento do diálogo e `onKeyDown` nele também.
 */
export function useModalFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const controls = ref.current?.querySelectorAll<HTMLElement>(focusable)
    // O último controle é a ação principal do aviso; o × vem antes dele no cabeçalho.
    ;(controls?.[controls.length - 1] ?? ref.current)?.focus()
    return () => opener?.focus()
  }, [])
  const onKeyDown = (event: KeyboardEvent<T>) => {
    if (event.key !== 'Tab') return
    const controls = Array.from(ref.current?.querySelectorAll<HTMLElement>(focusable) ?? [])
    if (controls.length === 0) return
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }
  return { ref, onKeyDown }
}
