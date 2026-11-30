import type { ReactNode } from 'react'

/** Meaning of a status, mapped to the color tokens (see .status-label--* in global.css). */
export type StatusTone = 'info' | 'positive' | 'negative' | 'warning' | 'neutral'

/**
 * Small status line above a title, on list cards and detail headings
 * (poll: aberta/encerrada; application: pendente, aprovada, recusada...).
 */
export function StatusLabel({ tone, as: Tag = 'span', children }: { tone: StatusTone; as?: 'span' | 'p'; children: ReactNode }) {
  return <Tag className={`status-label status-label--${tone}`}>{children}</Tag>
}
