import { useId } from 'react'
import { SkeletonText } from './SectionSkeletons'
import { Timeline, TimelineSkeleton } from './Timeline'

export interface ChangeEntry {
  id: string | number
  /** Frase pronta, ex.: "Status: Ativo → Inativo". */
  description: string
  actor_name: string | null
  /** ISO 8601. */
  occurred_at: string
  reason?: string | null
  /** Selo ao lado da data (ex.: "status"); sem ele, "alteração". */
  badge?: string
  /** Cor do marcador, a mesma família `commit-*` da linha do tempo da candidatura (approved, rejected, created, other...). */
  kind?: string
}

/**
 * Registro de alterações em ordem recebida (o mais recente primeiro), na linha do tempo compartilhada (`Timeline`):
 * quando, selo, o que mudou, quem e o motivo. Estilo do título em change-history.css.
 */
export function ChangeHistory({ history, title = 'histórico', emptyMessage = 'Nenhuma alteração registrada.' }: { history: ChangeEntry[]; title?: string; emptyMessage?: string }) {
  const titleId = useId()
  return <section className="change-history" aria-labelledby={titleId}>
    <h2 id={titleId}>{title}</h2>
    {history.length === 0
      ? <p className="poll-empty">{emptyMessage}</p>
      : <Timeline items={history.map(change => ({
        id: change.id, at: change.occurred_at, kind: change.kind, badge: change.badge ?? 'alteração',
        lines: [{ text: change.description, notes: [change.actor_name && `por ${change.actor_name}`, change.reason && `motivo: ${change.reason}`] }],
      }))} />}
  </section>
}

/** Esqueleto com as mesmas tags e classes do registro real. */
export function ChangeHistorySkeleton({ count = 2 }: { count?: number }) {
  return <section className="change-history">
    <h2><SkeletonText width="12em" /></h2>
    <TimelineSkeleton widths={Array.from({ length: count }, () => '14em')} />
  </section>
}
