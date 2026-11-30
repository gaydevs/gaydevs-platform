import type { ReactNode } from 'react'
import { ListCard } from '../components/ListCard'
import { StatusLabel } from '../components/StatusLabel'
import { LinkifiedText } from '../components/LinkifiedText'
import { elapsedPollTime, voteLabel } from './pollPresentation'

export interface PollCardItem {
  slug: string
  question: string
  started_at: string | null
  started_on: string | null
  closed: boolean
  closed_at: string | null
  total_votes: number
  selected_options?: string[]
  options?: { id: string }[]
  options_count?: number
}

interface PollCardProps {
  item: PollCardItem
  path: string
  onNavigate: (path: string) => void
  cardRef?: (node: HTMLElement | null) => void
  compact?: boolean
  showUnvotedStatus?: boolean
  actions?: ReactNode
}

function pollElapsedTime(item: PollCardItem): string {
  return elapsedPollTime(item.started_at, item.started_on, 'iniciada')
}

function pollClosedElapsedTime(item: PollCardItem): string {
  return elapsedPollTime(item.closed_at, null, 'encerrada')
}

export function PollCard({ item, path, onNavigate, cardRef, compact = false, showUnvotedStatus = true, actions }: PollCardProps) {
  const optionsCount = item.options_count ?? item.options?.length ?? 0
  const status = item.closed ? 'encerrada' : showUnvotedStatus && item.selected_options?.length === 0 ? 'aberta e sem seu voto' : 'aberta'
  return <ListCard path={path} onNavigate={onNavigate} cardRef={cardRef} compact={compact} actions={actions}
    status={<StatusLabel tone={item.closed ? 'negative' : 'info'}>{status}</StatusLabel>}
    title={<LinkifiedText text={item.question} stopPropagation />}
    time={item.closed ? pollClosedElapsedTime(item) : pollElapsedTime(item)}
    meta={`${optionsCount} opções · ${voteLabel(item.total_votes)}`} />
}
