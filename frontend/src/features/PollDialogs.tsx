import { useEffect, useMemo, useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ModalHeader } from '../components/ModalHeader'
import { SectionBrand } from '../components/SectionBrand'
import { useDialogClose } from '../components/useDialogClose'
import { closePoll, getPollAudit, hidePollOption, pollErrorMessage, type Poll, type PollAudit, type PollOption } from './pollsApi'
import { auditCancellationReason, auditEventActor, auditEventTitle, formatAuditDate } from './pollRoutes'

export function PollAuditLoading() {
  return <div className="poll-audit-list poll-audit-loading" role="status" aria-busy="true" aria-label="Carregando auditoria">
    {[0, 1, 2, 3].map((index) => <div className="poll-audit-entry poll-audit-loading__entry" key={index} aria-hidden="true">
      <span className="poll-audit-loading__title skeleton__shine" />
      <span className="poll-audit-loading__actor skeleton__shine" />
      <span className="poll-audit-loading__date skeleton__shine" />
    </div>)}
  </div>
}

export function PollErrorDialog({ message, onClose }: { message: string; onClose: () => void }) {
  const { closing, closeDialog, closeFromBackdrop } = useDialogClose(onClose)

  return <div className={`login-overlay${closing ? ' login-overlay--closing' : ''}`} role="presentation" onMouseDown={closeFromBackdrop}>
    <section className={`login-dialog poll-error-dialog${closing ? ' login-dialog--closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby="poll-error-title">
      <ModalHeader closeLabel="fechar erro" onClose={closeDialog}><SectionBrand section="polls" wordmark="/gdevs/polls/error" /></ModalHeader>
      <div className="poll-error-dialog__body">
        <p className="login-dialog__eyebrow">ERRO NA ENQUETE</p>
        <h2 id="poll-error-title">Não foi possível atualizar seu voto</h2>
        <p className="login-error" role="alert">{message}</p>
        <button className="action-link poll-error-dialog__action" type="button" onClick={() => closeDialog()}>Entendi</button>
      </div>
    </section>
  </div>
}

export function PollCloseDialog({ poll, onClose, onClosed }: { poll: Poll; onClose: () => void; onClosed: (poll: Poll) => void }) {
  return <ConfirmDialog section="polls" wordmark="/gdevs/polls/close" eyebrow="ENCERRAR" title="Encerrar esta enquete?" subject={poll.question}
    confirmLabel="Encerrar" onConfirm={async () => onClosed(await closePoll(poll.slug))} errorMessage={pollErrorMessage} onClose={onClose}>
    <p>Depois de encerrada, não será possível votar ou adicionar novas opções.</p>
  </ConfirmDialog>
}

export function PollHideOptionDialog({ poll, option, onClose, onHidden }: { poll: Poll; option: PollOption; onClose: () => void; onHidden: (poll: Poll) => void }) {
  return <ConfirmDialog section="polls" wordmark="/gdevs/polls/hide-option" eyebrow="OCULTAR" title="Ocultar esta opção?" subject={option.label}
    confirmLabel="ocultar" onConfirm={async () => onHidden(await hidePollOption(poll.slug, option.id))} errorMessage={pollErrorMessage} onClose={onClose}>
    <p>Os votos serão cancelados, mas continuarão registrados na auditoria.</p>
  </ConfirmDialog>
}

export function PollAuditDialog({ poll, onClose }: { poll: Poll; onClose: () => void }) {
  const [audit, setAudit] = useState<PollAudit | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [auditFilter, setAuditFilter] = useState('all')
  const { closing, closeDialog, closeFromBackdrop } = useDialogClose(onClose)

  useEffect(() => {
    let active = true
    void getPollAudit(poll.slug).then((value) => { if (active) setAudit(value) }).catch((reason) => { if (active) setError(pollErrorMessage(reason)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [poll.slug])

  const auditOptions = useMemo(() => {
    const options = new Map<string, string>()
    audit?.events.forEach((event) => {
      if ((event.type === 'vote_recorded' || event.type === 'vote_canceled') && event.option_id) options.set(event.option_id, event.option_label ?? 'Opção removida')
    })
    return [...options.entries()]
  }, [audit])
  const auditUsers = useMemo(() => {
    const users = new Map<string, string>()
    audit?.events.forEach((event) => { if (event.actor) users.set(event.actor.id, event.actor.name) })
    return [...users.entries()]
  }, [audit])
  const filteredAuditEvents = useMemo(() => {
    if (!audit || auditFilter === 'all') return audit?.events ?? []
    if (auditFilter.startsWith('option:')) {
      const optionId = auditFilter.slice('option:'.length)
      return audit.events.filter((event) => (event.type === 'vote_recorded' || event.type === 'vote_canceled') && event.option_id === optionId)
    }
    const userId = auditFilter.slice('user:'.length)
    return audit.events.filter((event) => event.actor?.id === userId)
  }, [audit, auditFilter])

  return <div className={`login-overlay${closing ? ' login-overlay--closing' : ''}`} role="presentation" onMouseDown={closeFromBackdrop}>
    <section className={`login-dialog login-dialog--scrollable poll-audit-dialog${closing ? ' login-dialog--closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby="poll-audit-title">
      <ModalHeader closeLabel="fechar auditoria" onClose={closeDialog}><SectionBrand section="polls" wordmark="/gdevs/polls/audit" /></ModalHeader>
      <div className="poll-audit-dialog__body">
        <p className="login-dialog__eyebrow">AUDITORIA DA ENQUETE</p>
        <h2 id="poll-audit-title">{poll.question}</h2>
        <p className="poll-audit-dialog__description">Registro completo dos votos, alterações e cancelamentos.</p>
        {loading && <PollAuditLoading />}
        {error && <p className="login-error" role="alert">{error}</p>}
        {audit && audit.events.length === 0 && <p className="poll-audit-dialog__state">Ainda não há registros de auditoria.</p>}
        {audit && audit.events.length > 0 && <>
          <label className="poll-audit-filter">
            <select aria-label="filtrar auditoria" value={auditFilter} onChange={(event) => setAuditFilter(event.target.value)}>
              <option value="all">Todos os eventos</option>
              {auditOptions.length > 0 && <optgroup label="Por opção de voto">{auditOptions.map(([id, label]) => <option value={`option:${id}`} key={id}>{label}</option>)}</optgroup>}
              {auditUsers.length > 0 && <optgroup label="Por gdev">{auditUsers.map(([id, name]) => <option value={`user:${id}`} key={id}>{name}</option>)}</optgroup>}
            </select>
          </label>
          {filteredAuditEvents.length === 0
            ? <p className="poll-audit-dialog__state">Nenhum evento corresponde a esse filtro.</p>
            : <ol className="poll-audit-list">{filteredAuditEvents.map((event) => <li className={`poll-audit-entry poll-audit-entry--${event.type}`} key={event.id}>
              <div className="poll-audit-entry__heading"><strong>{auditEventTitle(event)}</strong>{auditEventActor(event) && <span>{auditEventActor(event)}</span>}</div>
              <small>{event.type === 'poll_created' ? 'adicionada' : event.type === 'option_added' ? 'adicionada em' : event.type === 'option_hidden' ? 'ocultada em' : event.type === 'poll_closed' ? 'encerrada em' : event.type === 'vote_canceled' ? 'cancelado em' : 'registrado em'} {formatAuditDate(event.at)}</small>
              {event.type === 'vote_canceled' && <small className="poll-audit-entry__canceled">motivo: {auditCancellationReason(event.cancellation_reason ?? null)}</small>}
            </li>)}</ol>}
        </>}
      </div>
    </section>
  </div>
}
