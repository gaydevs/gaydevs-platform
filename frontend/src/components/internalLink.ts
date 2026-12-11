import type { MouseEvent } from 'react'

/** Navega pela SPA num clique simples, preservando Ctrl/Cmd/Shift/clique do meio para abrir em outra aba. */
export function followInternalLink(event: MouseEvent<HTMLAnchorElement>, path: string, onNavigate: (path: string) => void): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  onNavigate(path)
}
