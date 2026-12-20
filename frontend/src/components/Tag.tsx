import type { ReactNode } from 'react'
import { followInternalLink } from './internalLink'

/** `neutral` informa; `info` destaca (ciano, como "aberta"); `negative` alerta (vermelho, como "encerrada"); `strong` realça o texto. */
export type TagTone = 'neutral' | 'info' | 'negative' | 'strong'

interface TagProps {
  tone?: TagTone
  children: ReactNode
  /** Com `href` a tag vira um link de verdade; um clique simples navega pela SPA via `onNavigate`. */
  href?: string
  onNavigate?: (path: string) => void
}

/** Pílula de informação sobre o item da página (enquete: "múltipla escolha"; membro: "admin"). Estilo em global.css (.tag). */
export function Tag({ tone = 'neutral', children, href, onNavigate }: TagProps) {
  const className = `tag${tone === 'neutral' ? '' : ` tag--${tone}`}`
  if (!href) return <span className={className}>{children}</span>
  return <a className={`${className} tag--link`} href={href} onClick={event => onNavigate && followInternalLink(event, href, onNavigate)}>{children}</a>
}

/** Linha de tags sob o título. Não renderiza nada sem tags; `label` descreve o grupo para leitores de tela. */
export function TagList({ label, children }: { label: string; children: ReactNode }) {
  return <div className="tag-list" role="group" aria-label={label}>{children}</div>
}
