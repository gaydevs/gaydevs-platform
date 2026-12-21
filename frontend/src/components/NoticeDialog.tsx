import { useId, type ReactNode } from 'react'
import { ModalHeader } from './ModalHeader'
import { SectionBrand } from './SectionBrand'
import type { SectionKey } from './sections'
import { useDialogClose } from './useDialogClose'
import { useModalFocus } from './useModalFocus'

/** Modal de aviso, com a mesma casca do ConfirmDialog mas sem ação a confirmar: explica por que algo não pode e fecha. */
export function NoticeDialog({ section, wordmark, eyebrow, title, children, closeLabel = 'Entendi', onClose }: { section: SectionKey; wordmark: string; eyebrow: string; title: string; children: ReactNode; closeLabel?: string; onClose: () => void }) {
  const { closing, closeDialog, closeFromBackdrop } = useDialogClose(onClose, false)
  const titleId = useId()
  const { ref: dialogRef, onKeyDown } = useModalFocus<HTMLElement>()
  return <div className={`login-overlay${closing ? ' login-overlay--closing' : ''}`} role="presentation" onMouseDown={closeFromBackdrop}>
    <section className={`login-dialog confirm-dialog${closing ? ' login-dialog--closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialogRef} onKeyDown={onKeyDown}>
      <ModalHeader closeLabel="fechar aviso" onClose={() => closeDialog()}><SectionBrand section={section} wordmark={wordmark} /></ModalHeader>
      <div className="confirm-dialog__body">
        <p className="login-dialog__eyebrow">{eyebrow}</p>
        <h2 id={titleId}>{title}</h2>
        <div className="confirm-dialog__description">{children}</div>
        <div className="confirm-dialog__actions">
          <button className="action-link" type="button" onClick={() => closeDialog()}>{closeLabel}</button>
        </div>
      </div>
    </section>
  </div>
}
