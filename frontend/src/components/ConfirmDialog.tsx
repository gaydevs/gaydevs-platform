import { useId, useState, type ReactNode } from 'react'
import { LoadingSpinner } from './LoadingSpinner'
import { ModalHeader } from './ModalHeader'
import { SectionBrand } from './SectionBrand'
import type { SectionKey } from './sections'
import { useDialogClose } from './useDialogClose'

interface ConfirmDialogProps {
  section: SectionKey
  /** Wordmark do cabeçalho, por exemplo /gdevs/polls/close. */
  wordmark: string
  eyebrow: string
  title: string
  /** Sobre o que é a ação: a pergunta da enquete, o nome da pessoa. */
  subject: ReactNode
  /** O que acontece ao confirmar. */
  children: ReactNode
  confirmLabel: string
  cancelLabel?: string
  /** Texto do botão enquanto confirma, ao lado do spinner (como no wizard de candidatura); sem ele, o spinner cobre o rótulo borrado. */
  busyLabel?: string
  /** `danger` (vermelho) para ações que desfazem ou encerram; `positive` para as que admitem. */
  tone?: 'danger' | 'positive'
  /** O botão de cancelar escolhe outra coisa (além de fechar); sem ele, cancelar só fecha, como o × e o Esc. */
  onCancel?: () => void
  /** A ação. Se rejeitar, o modal continua aberto com a mensagem de `errorMessage`. */
  onConfirm: () => Promise<void>
  errorMessage: (reason: unknown) => string
  onClose: () => void
}

/** Modal padrão de confirmação: marca da seção, o que será feito, cancelar e confirmar. */
export function ConfirmDialog({ section, wordmark, eyebrow, title, subject, children, confirmLabel, cancelLabel = 'Cancelar', busyLabel, tone = 'danger', onCancel, onConfirm, errorMessage, onClose }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { closing, closeDialog, closeFromBackdrop } = useDialogClose(onClose, busy)
  const titleId = useId()

  const confirm = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onConfirm()
      closeDialog(true)
    } catch (reason) {
      setError(errorMessage(reason))
      setBusy(false)
    }
  }

  return <div className={`login-overlay${closing ? ' login-overlay--closing' : ''}`} role="presentation" onMouseDown={closeFromBackdrop}>
    <section className={`login-dialog confirm-dialog${closing ? ' login-dialog--closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <ModalHeader closeLabel="fechar confirmação" onClose={() => closeDialog()}><SectionBrand section={section} wordmark={wordmark} /></ModalHeader>
      <div className="confirm-dialog__body">
        <p className="login-dialog__eyebrow">{eyebrow}</p>
        <h2 id={titleId}>{title}</h2>
        <p className="confirm-dialog__subject">{subject}</p>
        <div className="confirm-dialog__description">{children}</div>
        {error && <p className="login-error" role="alert">{error}</p>}
        <div className="confirm-dialog__actions">
          <button className="action-link action-link--secondary" type="button" disabled={busy} onClick={() => { onCancel?.(); closeDialog() }}>{cancelLabel}</button>
          <button className={`action-link confirm-dialog__confirm confirm-dialog__confirm--${tone}${busyLabel ? ' confirm-dialog__confirm--text' : ''}`} type="button" disabled={busy} aria-busy={busy} onClick={() => void confirm()}><span>{busy && busyLabel ? busyLabel : confirmLabel}</span>{busy && <LoadingSpinner className={busyLabel ? 'action-link__spinner' : undefined} />}</button>
        </div>
      </div>
    </section>
  </div>
}
