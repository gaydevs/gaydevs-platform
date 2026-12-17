import { useEffect, useId, useRef, type ReactNode } from 'react'
import { ModalHeader } from '../../components/ModalHeader'
import { SectionBrand } from '../../components/SectionBrand'
import { useDialogClose } from '../../components/useDialogClose'
import { documentScrollPercent } from './presentation'

interface TermsDocumentDialogProps {
  title: string
  version: string
  paragraphs: string[]
  closeLabel: string
  onClose: () => void
  /** How far the text was read (0 to 100), measured on opening and while scrolling. */
  onScrollToEnd: (percent: number) => void
  /** What comes after the text, outside the measured reading. */
  children?: ReactNode
}

/** A versioned text opened from a check (community proposal, group rules). Same layout as the privacy dialog. */
export function TermsDocumentDialog({ title, version, paragraphs, closeLabel, onClose, onScrollToEnd, children }: TermsDocumentDialogProps) {
  const { closing, closeDialog, closeFromBackdrop } = useDialogClose(onClose)
  const titleId = useId()
  const lastParagraph = useRef<HTMLParagraphElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  // Text that already fits (or the initial position) is measured without a scroll event.
  useEffect(() => {
    if (viewport.current && lastParagraph.current) onScrollToEnd(documentScrollPercent(viewport.current, lastParagraph.current))
  }, [onScrollToEnd])

  return <div className={`login-overlay${closing ? ' login-overlay--closing' : ''}`} role="presentation" onMouseDown={closeFromBackdrop}>
    <section className={`login-dialog poll-audit-dialog privacy-dialog${closing ? ' login-dialog--closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <ModalHeader closeLabel={closeLabel} onClose={() => closeDialog()}><SectionBrand section="apply" /></ModalHeader>
      <div ref={viewport} className="poll-audit-dialog__body terms-document" onScroll={event => {
        if (lastParagraph.current) onScrollToEnd(documentScrollPercent(event.currentTarget, lastParagraph.current))
      }}>
        <h2 id={titleId}>{title}</h2>
        <p className="application-version"><strong>Versão:</strong> {version}</p>
        {paragraphs.map((paragraph, index) => <p key={paragraph} ref={index === paragraphs.length - 1 ? lastParagraph : undefined}>{paragraph}</p>)}
        {children}
      </div>
    </section>
  </div>
}
