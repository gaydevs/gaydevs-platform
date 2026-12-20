import { useId } from 'react'
import { dateTime } from './formatDateTime'
import { SkeletonText } from './SectionSkeletons'

export interface ChangeEntry {
  id: string | number
  /** Frase pronta, ex.: "Status: Ativo → Inativo". */
  description: string
  actor_name: string | null
  /** ISO 8601. */
  occurred_at: string
  reason?: string | null
}

/** Registro de alterações em ordem recebida (o mais recente primeiro): o que mudou, quem, quando e o motivo. Estilo em change-history.css. */
export function ChangeHistory({ history, title = 'histórico de alterações', emptyMessage = 'Nenhuma alteração registrada.' }: { history: ChangeEntry[]; title?: string; emptyMessage?: string }) {
  const titleId = useId()
  return <section className="change-history" aria-labelledby={titleId}>
    <h2 id={titleId}>{title}</h2>
    {history.length === 0
      ? <p className="poll-empty">{emptyMessage}</p>
      : <ol className="change-history__list">{history.map(change => <li className="change-history__item" key={change.id}>
        <p>{change.description}</p>
        <small>{change.actor_name ? `por ${change.actor_name} em ` : 'em '}<time dateTime={change.occurred_at}>{dateTime(change.occurred_at)}</time></small>
        {change.reason && <small className="change-history__reason">motivo: {change.reason}</small>}
      </li>)}</ol>}
  </section>
}

/** Esqueleto com as mesmas tags e classes do registro real. */
export function ChangeHistorySkeleton({ count = 2 }: { count?: number }) {
  return <section className="change-history">
    <h2><SkeletonText width="12em" /></h2>
    <ol className="change-history__list">{Array.from({ length: count }, (_, index) => <li className="change-history__item" key={index}><p><SkeletonText width="14em" /></p><small><SkeletonText width="18em" /></small></li>)}</ol>
  </section>
}
