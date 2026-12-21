import { NotFound } from '../components/NotFound'

/** Unknown poll (old link, typo or removed): the way back to the list instead of a retry. */
export function PollNotFound({ list, onNavigate }: { list: string; onNavigate: (path: string) => void }) {
  return <NotFound titleId="poll-not-found-title" title="enquete não encontrada" href={list} linkLabel="voltar para as enquetes" onNavigate={onNavigate} />
}
