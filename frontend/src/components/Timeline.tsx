import type { ReactNode } from 'react'
import { dateTime } from './formatDateTime'
import { SkeletonText } from './SectionSkeletons'

/** Uma linha de uma entrada: o texto e, abaixo dele, notas (quem, motivo, detalhe). */
export interface TimelineLine { text: ReactNode; notes?: ReactNode[] }

export interface TimelineItem {
  id: string | number
  /** ISO 8601. */
  at: string
  /** Cor do marcador e do selo: a família `commit-*` (approved, rejected, created, verify, consent, submit, other...). */
  kind?: string
  /** Selo ao lado da data (ex.: "status", "aceite"). */
  badge: string
  /** Várias linhas na mesma entrada (ex.: aceites dados no mesmo clique) viram uma lista. */
  lines: TimelineLine[]
}

const LineBody = ({ line }: { line: TimelineLine }) => <><h3>{line.text}</h3>{line.notes?.filter(Boolean).map((note, index) => <p key={index}>{note}</p>)}</>

/**
 * Linha do tempo no estilo do registro da candidatura: data, selo colorido, texto e notas. Usada pelo registro
 * da candidatura e pelo histórico do membro; a ordem é a recebida. Estilo em timeline.css (a base é `.timeline`, em landing.css).
 */
export function Timeline({ items }: { items: TimelineItem[] }) {
  return <ol className="timeline timeline--record">{items.map(item => <li className={`timeline-entry commit-${item.kind ?? 'other'}`} key={item.id}>
    <div className="commit-meta"><time dateTime={item.at}>{dateTime(item.at)}</time><span className="commit-badge">{item.badge}</span></div>
    {item.lines.length === 1
      ? <LineBody line={item.lines[0]} />
      : <ul className="timeline__lines">{item.lines.map((line, index) => <li key={index}><LineBody line={line} /></li>)}</ul>}
  </li>)}</ol>
}

/** Esqueleto com a mesma estrutura; o marcador é cinza, nunca a cor de um tipo de entrada. */
export function TimelineSkeleton({ widths = ['16em', '12em', '14em'] }: { widths?: string[] }) {
  return <ol className="timeline timeline--record">{widths.map((width, index) => <li className="timeline-entry timeline-entry--skeleton" key={index}>
    <div className="commit-meta"><SkeletonText width="9em" /></div>
    <h3><SkeletonText width={width} /></h3>
  </li>)}</ol>
}
