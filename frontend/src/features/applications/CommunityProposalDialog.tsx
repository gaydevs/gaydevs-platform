import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { SectionBrand } from '../../components/SectionBrand'
import { ModalHeader } from '../../components/ModalHeader'
import type { Proposal } from './api'
import { documentScrollPercent } from './presentation'

export function CommunityProposalDialog({ home, onClose, proposal, onScrollToEnd }: { home: string; onClose: () => void; proposal: Proposal; onScrollToEnd: (percent: number) => void }) {
  const [closing, setClosing] = useState(false)
  const timer = useRef<number | null>(null)
  const lastParagraph = useRef<HTMLParagraphElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  // Text that already fits (or the initial position) is measured without a scroll event.
  useEffect(() => {
    if (viewport.current && lastParagraph.current) onScrollToEnd(documentScrollPercent(viewport.current, lastParagraph.current))
  }, [onScrollToEnd])
  const close = useCallback(() => {
    if (closing) return
    setClosing(true)
    timer.current = window.setTimeout(onClose, 220)
  }, [closing, onClose])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('keydown', onKeyDown)
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKeyDown) }
  }, [close])
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current) }, [])

  const backdrop = (event: MouseEvent<HTMLDivElement>) => { if (event.target === event.currentTarget) close() }
  return <div className={`login-overlay${closing ? ' login-overlay--closing' : ''}`} role="presentation" onMouseDown={backdrop}>
    {/* Same layout as the privacy dialog: fixed header and a scrolling body. */}
    <section className={`login-dialog poll-audit-dialog privacy-dialog${closing ? ' login-dialog--closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby="community-proposal-title">
      <ModalHeader closeLabel="fechar proposta" onClose={close}><SectionBrand section="apply" /></ModalHeader>
      <div ref={viewport} className="poll-audit-dialog__body community-proposal" onScroll={event => {
        if (lastParagraph.current) onScrollToEnd(documentScrollPercent(event.currentTarget, lastParagraph.current))
      }}>
        <h2 id="community-proposal-title">nossa proposta</h2>
        <p className="application-version"><strong>Versão:</strong> {proposal.version}</p>
        {proposal.paragraphs.map((paragraph, index) => <p key={paragraph} ref={index === proposal.paragraphs.length - 1 ? lastParagraph : undefined}>{paragraph}</p>)}
        <a className="action-link" href={home}>conheça o gaydevs completo</a>
      </div>
    </section>
  </div>
}
