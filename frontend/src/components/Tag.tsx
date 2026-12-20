import type { ReactNode } from 'react'

/** `neutral` informa; `info` destaca (ciano, como "aberta"); `negative` alerta (vermelho, como "encerrada"); `strong` realça o texto. */
export type TagTone = 'neutral' | 'info' | 'negative' | 'strong'

/** Pílula de informação sobre o item da página (enquete: "múltipla escolha"; membro: "admin"). Estilo em global.css (.tag). */
export function Tag({ tone = 'neutral', children }: { tone?: TagTone; children: ReactNode }) {
  return <span className={`tag${tone === 'neutral' ? '' : ` tag--${tone}`}`}>{children}</span>
}

/** Linha de tags sob o título. Não renderiza nada sem tags; `label` descreve o grupo para leitores de tela. */
export function TagList({ label, children }: { label: string; children: ReactNode }) {
  return <div className="tag-list" role="group" aria-label={label}>{children}</div>
}
