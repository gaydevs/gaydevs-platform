import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { FieldControl } from '../../components/FieldControl'
import { FieldActionButton } from '../../components/FieldActionButton'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { WhatsAppButton } from '../../components/WhatsAppButton'
import { OtpCodeInput } from '../auth/OtpCodeInput'
import { ActionLink } from '../../components/ActionLink'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SectionBrand } from '../../components/SectionBrand'
import { ApplicationReviewCard } from './ApplicationReviewCard'
import { useSectionBrandVisibility } from '../../components/useSectionBrandVisibility'
import { applicationBenefits, publicLinks } from '../../data/site'
import { ApiError, messageForApiError, type OtpRequest } from '../auth/api'
import * as api from './api'
import { ADULT_AGE, ageOn, birthDateLimits, formatBirthDate, DEFAULT_DDI, displayWhatsapp, reviewItems, digitsOnly, formatPhone, isKnownDdi, isValidWhatsapp, nextPhoneDigits, phonePlaceholder, editableFields, emptyFields, handleValue, sanitizeHandle, splitWhatsapp, originOptions, prefixes, progress, steps, titles } from './presentation'
import { Turnstile } from './Turnstile'
import { TermsDocumentDialog } from './TermsDocumentDialog'
import type { Fields, Session, Step, Terms, Config, EntryConsents } from './api'

function EntryDocumentCheck({ checked, onCheck, prefix, name, children }: { checked: boolean; onCheck: () => void; prefix: string; name: string; children: ReactNode }) {
  const id = useId()
  return <div className="application-check">
    <span className="application-entry-check__box">
      <input id={id} type="checkbox" aria-label={name} required checked={checked} disabled={checked} onChange={onCheck} />
      <span className="application-entry-check__mark" aria-hidden="true">✓</span>
    </span>
    <span><label htmlFor={id}>{prefix}</label>{' '}{children}</span>
  </div>
}

/**
 * A final check. When its label has a link to a document, the link stays outside the label, so opening it does not
 * mark the check. The link is an anchor with role button: a real button is always inline-block and would not wrap
 * across lines with the words around it.
 */
function FinalCheck({ id, label, link, checked, disabled, onChange, onOpen }: { id: string; label: string; link?: string | null; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void; onOpen: () => void }) {
  const input = <input id={id} type="checkbox" aria-label={label} checked={checked} required onChange={event => onChange(event.target.checked)} />
  const at = link ? label.indexOf(link) : -1
  if (!link || at < 0) return <label className="application-check">{input}<span>{label}</span></label>
  // The link can sit anywhere in the label; the words around it still mark the check.
  const before = label.slice(0, at).trim()
  const after = label.slice(at + link.length).trim()
  return <div className="application-check">{input}<span>{before && <><label htmlFor={id}>{before}</label>{' '}</>}<a href="#" role="button" className="poll-inline-link application-document-link" aria-haspopup="dialog" aria-disabled={disabled || undefined} onClick={event => { event.preventDefault(); if (!disabled) onOpen() }} onKeyDown={event => { if (event.key === ' ') { event.preventDefault(); if (!disabled) onOpen() } }}>{link}</a>{after && <>{' '}<label htmlFor={id}>{after}</label></>}</span></div>
}

/** The texts a final check opens: the group rules and the progressive proposal. */
type FinalDocument = 'rules' | 'progressive'
type Reading = {version?: string; percent?: number}

/** What was read of each text, sent with every statement that opens it; nothing for a text never opened. */
function finalSignals(readings: Partial<Record<FinalDocument, Reading>>, keysByDocument: Record<FinalDocument, string[]>) {
  const opened: Record<string, string> = {}
  const scrolled: Record<string, number> = {}
  for (const document of Object.keys(keysByDocument) as FinalDocument[]) {
    const {version, percent} = readings[document] ?? {}
    if (!version) continue
    for (const key of keysByDocument[document]) {
      opened[key] = version
      if (percent !== undefined) scrolled[key] = percent
    }
  }
  return {...(Object.keys(opened).length ? {opened_documents: opened} : {}), ...(Object.keys(scrolled).length ? {scrolled_documents: scrolled} : {})}
}

// Higher positions are later in the journey; lower targets swipe in from the left.
function screenOrder(screen: string): number {
  if (screen === 'loading') return -1
  if (screen === 'email') return 0
  if (screen === 'captcha') return 1
  if (screen === 'sending') return 2
  if (screen === 'otp') return 3
  if (screen.startsWith('step:')) return 4 + steps.indexOf(screen.slice(5) as Step)
  return 4 + steps.length
}

export function ApplicationPage({home, onLogin, onMemberRefresh, onBrandVisibilityChange, onPrivacyClick}: {home: string; onLogin: () => void; onMemberRefresh: () => Promise<unknown>; onBrandVisibilityChange?: (visible: boolean) => void; onPrivacyClick?: (terms: Terms, onScrollToEnd: (percent: number) => void) => void}) {
  const [config, setConfig] = useState<Config | null>(null)
  const [terms, setTerms] = useState<Terms | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [fields, setFields] = useState<Fields>(emptyFields)
  const [step, setStep] = useState<Step>('identification')
  const [accepts, setAccepts] = useState<Record<string,string>>({})
  const [email, setEmail] = useState('')
  // A failed code clears the six boxes, focuses the first and shakes them.
  const [ddi, setDdi] = useState(DEFAULT_DDI)
  // Action waiting for the server: the screen is busy (form disabled) and only that button says "aguarde…".
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const act = (action: string, task: () => Promise<void>) => { setPendingAction(action); void run(task).finally(() => setPendingAction(null)) }
  const actionLabel = (action: string, label: string): ReactNode => pendingAction === action ? <><span>aguarde…</span><LoadingSpinner className="action-link__spinner" /></> : label
  const ddiInput = useRef<HTMLInputElement>(null)
  const phoneInput = useRef<HTMLInputElement>(null)
  // An unknown DDI or a number invalid for its country makes "continue" shake the field instead of sending.
  useEffect(() => {
    ddiInput.current?.setCustomValidity(isKnownDdi(ddi) ? '' : 'DDI inválido')
    phoneInput.current?.setCustomValidity(!fields.whatsapp || isValidWhatsapp(ddi, fields.whatsapp) ? '' : 'Número inválido para o país')
  }, [ddi, fields.whatsapp, step])
  const [otpAttempt, setOtpAttempt] = useState(0)
  const [otpShake, setOtpShake] = useState(false)
  const [challenge, setChallenge] = useState<OtpRequest | null>(null)
  const [token, setToken] = useState('')
  const [checking, setChecking] = useState(false)
  const [captchaRetry, setCaptchaRetry] = useState(false)
  const [widgetKey, setWidgetKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string,string[]>>({})
  const [member, setMember] = useState(false)
  // A confirmed e-mail that belongs to an inactive member: they get the support contact to ask for reactivation.
  const [inactiveMember, setInactiveMember] = useState<{whatsappUrl?: string} | null>(null)
  const [confirmSkip, setConfirmSkip] = useState(false)
  // The "continue without GitHub" check only appears after trying to continue without it.
  const [askSkipGithub, setAskSkipGithub] = useState(false)
  // A minor's date is locked once saved, so the age is confirmed first; holds the date being confirmed.
  const [askMinor, setAskMinor] = useState<string | null>(null)
  const birthInput = useRef<HTMLInputElement>(null)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [openDocument, setOpenDocument] = useState<'proposal' | FinalDocument | null>(null)
  const closeDocument = useCallback(() => setOpenDocument(null), [setOpenDocument])
  const openedDocuments = useRef<Partial<EntryConsents>>({})
  const scrolledDocuments = useRef<Partial<Record<keyof EntryConsents, number>>>({})
  const recordScroll = useCallback((key: keyof EntryConsents, percent: number) => {
    scrolledDocuments.current[key] = Math.max(scrolledDocuments.current[key] ?? 0, percent)
  }, [])
  const recordProposalScroll = useCallback((percent: number) => recordScroll('community', percent), [recordScroll])
  const recordPrivacyScroll = useCallback((percent: number) => recordScroll('personal_data', percent), [recordScroll])
  // The group rules and the progressive proposal are opened on the final step and go with it.
  const finalReading = useRef<Partial<Record<FinalDocument, Reading>>>({})
  const recordFinalScroll = useCallback((document: FinalDocument, percent: number) => {
    const reading = finalReading.current[document] ?? {}
    reading.percent = Math.max(reading.percent ?? 0, percent)
    finalReading.current[document] = reading
  }, [])
  const recordRulesScroll = useCallback((percent: number) => recordFinalScroll('rules', percent), [recordFinalScroll])
  const recordProgressiveScroll = useCallback((percent: number) => recordFinalScroll('progressive', percent), [recordFinalScroll])
  const emailInput = useRef<HTMLInputElement>(null)
  const [emailInvalid, setEmailInvalid] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const brand = useRef<HTMLDivElement>(null)
  useSectionBrandVisibility({brandRef: brand, onVisibilityChange: onBrandVisibilityChange})
  const restore = useCallback((s: Session | null, texts?: Terms) => {
    const saved = s?.status==='draft' && s.fields ? s.fields : null
    setSession(s); setFields(saved ? editableFields(saved) : emptyFields); setDdi(splitWhatsapp(saved?.whatsapp ?? null).ddi)
    setStep(s?.current_step && s.current_step !== 'submitted' ? s.current_step : 'identification')
    const confirmed = s?.status === 'draft' ? s.consents ?? [] : []
    setAccepts(Object.fromEntries((texts?.consents ?? []).filter(term => confirmed.some(consent => consent.consent_key === term.key && consent.version === term.version)).map(term => [term.key, term.version])))
    if (!s) {
      openedDocuments.current = {}
      scrolledDocuments.current = {}
      finalReading.current = {}
    }
    setConfirmSkip(s?.fields?.github_skip_confirmed ?? false)
    setAskSkipGithub(s?.fields?.github_skip_confirmed ?? false)
    setAskMinor(null)
  }, [setConfirmSkip, setAskSkipGithub, setAskMinor])
  const reload = useCallback(async () => {
    const [settings, texts, s] = await Promise.all([api.getConfig(), api.getTerms(), api.getCandidate()])
    setConfig(settings); setTerms(texts); restore(s, texts)
  }, [restore])
  useEffect(() => { let active = true; Promise.all([api.getConfig(),api.getTerms(),api.getCandidate()]).then(([c,t,s]) => {
    if (active) {setConfig(c);setTerms(t);restore(s, t)}
  }).catch(e => {if(active)setError(messageForApiError(e))}).finally(() => {if(active)setLoading(false)})
    return () => {active=false}
  },[restore])
  const hasChallenge = Boolean(challenge)
  // With a Turnstile token the verification is done and the code is being sent (own screen).
  // A failed send stays on this screen (with the error and "voltar") instead of returning to the check.
  const [sendFailed, setSendFailed] = useState(false)
  const sending = checking && (Boolean(token) || sendFailed)
  // Each screen focuses its title, except the code screen, where the first digit keeps the focus.
  // A minor stays on the same step: the block replaces the field, so the title takes the focus again.
  useEffect(() => {if (!(hasChallenge && !checking)) heading.current?.focus()},[step,session?.status,session?.minor,hasChallenge,checking,sending])
  const panelContent = useRef<HTMLDivElement>(null)
  const [panelHeight, setPanelHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const content = panelContent.current
    if (!content || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setPanelHeight(content.offsetHeight))
    observer.observe(content)
    return () => observer.disconnect()
  }, [])
  const update = (key: keyof Fields, value: string | boolean) => setFields(f => ({...f,[key]:value}))
  const captchaError = useCallback(() => {setError('Não foi possível carregar a proteção antispam. Tente novamente.');setCaptchaRetry(true)},[setError,setCaptchaRetry])
  // rethrow: a confirmation dialog shows the failure and stays open; the page keeps the message only when it changes state (401, 409).
  const run = async (task: () => Promise<void>, {rethrow = false} = {}) => {
    setBusy(true);setError('');setFieldErrors({})
    try {await task()}
    catch(e) {
      if(!rethrow || (e instanceof ApiError && (e.status===401 || e.status===409))) setError(messageForApiError(e))
      if(e instanceof ApiError) {
        setFieldErrors(e.errors ?? {})
        if(e.status===401) {restore(null);setChallenge(null);setToken('');setWidgetKey(k=>k+1)}
        // The conflict message says the screen now shows the current application; if it could not be loaded, say that instead.
        if(e.status===409) {try {await reload()} catch(failure) {setError(messageForApiError(failure))}}
      }
      if(rethrow) throw e
    } finally {setBusy(false)}
  }
  const sendRef = useRef(false)
  const entryConsents = { personal_data: accepts.personal_data ?? '', community: accepts.community ?? '' }
  useEffect(() => {
    if (!checking || !token || sendRef.current) return
    sendRef.current = true
    void run(async () => {
      try {
        const result = await api.issueCode(email, token, entryConsents)
        setChallenge(result);setOtpShake(false);setChecking(false)
      } catch (e) {setSendFailed(true);throw e}
      finally {setToken('');sendRef.current=false}
    })
  // The token triggers exactly one request; the email and consent are fixed during verification.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[checking,token])
  // The code request already verified: it is used up and the candidate cookie is set, so a failed load retries without it.
  const [verifiedRequest, setVerifiedRequest] = useState<string | null>(null)
  const verified = challenge !== null && verifiedRequest === challenge.otp_request_id
  // Load the application before leaving the code screen, so no intermediate screen flashes.
  const loadVerified = async () => {
    const candidate = await api.getCandidate()
    setChallenge(null);setEmail('');setToken('')
    restore(candidate, terms ?? undefined);await onMemberRefresh()
  }
  const verify = (code: string) => run(async () => {
    if(!challenge)return
    let result
    try {result=await api.verifyCode(challenge.otp_request_id, code, entryConsents, openedDocuments.current, scrolledDocuments.current)}
    catch (e) {setOtpAttempt(a=>a+1);setOtpShake(true);throw e}
    if(result.status==='member'){setChallenge(null);setEmail('');setToken('');setMember(true);return}
    if(result.status==='inactive_member'){setChallenge(null);setEmail('');setToken('');setInactiveMember({whatsappUrl: result.whatsapp_url});return}
    setVerifiedRequest(challenge.otp_request_id)
    await loadVerified()
  })
  const versionFor = (key: string) => terms?.consents.find(consent => consent.key === key)?.version ?? ''
  // Check labels come from the database (the exact words accepted). Entry checks: the label minus the link part.
  const entryCheck = (key: string, fallback: string, fallbackLink: string) => {
    const consent = terms?.consents.find(item => item.key === key)
    const label = consent?.label || fallback, link = consent?.link_text || fallbackLink
    return {name: label, prefix: label.endsWith(link) ? label.slice(0, -link.length).trim() : label, link}
  }
  // Final checks: statements with the same label share one check (SFW and NSFW).
  const termsChecks = Object.values((terms?.consents ?? []).filter(item => item.step === 'terms').reduce<Record<string, {keys: string[]; label: string; link?: string | null; document?: string | null}>>((groups, item) => {
    const label = item.label || item.text
    groups[label] = {label, keys: [...(groups[label]?.keys ?? []), item.key], link: item.link_text, document: item.document}
    return groups
  }, {}))
  const proposalCheck = entryCheck('community', 'conheço a proposta', 'proposta')
  const privacyCheck = entryCheck('personal_data', 'autorizo o tratamento dos meus dados, conforme política de privacidade', 'política de privacidade')
  // The reading belongs to a version: a new version of the text (reloaded after a conflict) starts from zero.
  const openFinal = (document: FinalDocument) => {
    const version = terms?.[document]?.version
    const previous = finalReading.current[document]
    finalReading.current[document] = previous?.version === version ? {...previous, version} : {version}
    setOpenDocument(document)
  }
  const finalDocument = (document?: string | null): FinalDocument | null => document === 'rules' || document === 'progressive' ? document : null
  const finalKeys: Record<FinalDocument, string[]> = {
    rules: termsChecks.filter(check => check.document === 'rules').flatMap(check => check.keys),
    progressive: termsChecks.filter(check => check.document === 'progressive').flatMap(check => check.keys),
  }
  const accepted = (key: string) => Boolean(versionFor(key)) && accepts[key] === versionFor(key)
  const entryAccepted = accepted('personal_data') && accepted('community')
  // Entry acceptances are only given with the e-mail: an outdated one (either document) needs the e-mail confirmed again.
  const staleEntry = ([['community', 'da proposta'], ['personal_data', 'da política de privacidade']] as const)
    .filter(([key]) => !session?.consents?.some(c => c.consent_key === key && c.version === versionFor(key))).map(([, name]) => name)
  const homeHref = home.endsWith('/') ? home : `${home}/`
  const save = (options?: {rethrow?: boolean}) => run(async () => {
    if(!session || !terms)return
    const revision=session.revision!
    const shown=session.id!
    let payload:object = {revision}
    if(step==='identification')payload={revision,first_name:fields.first_name,last_name:fields.last_name}
    if(step==='birth_date')payload={revision,birth_date:fields.birth_date}
    // DDI and number are separate fields; the server receives the international form (+55…).
    if(step==='whatsapp')payload={revision,whatsapp:`+${ddi}${(fields.whatsapp??'').replace(/\D/g,'')}`}
    if(step==='profiles')payload={revision,linkedin:handleValue('linkedin',fields.linkedin??''),github:handleValue('github',fields.github??''),instagram:handleValue('instagram',fields.instagram??''),github_skip_confirmed:confirmSkip}
    if(step==='origin')payload={revision,referral_source:fields.referral_source}
    // Optional areas: unchecked means false; none checked means no interest.
    if(step==='collaboration')payload={revision,collaboration_community:Boolean(fields.collaboration_community),collaboration_platform:Boolean(fields.collaboration_platform),collaboration_other:fields.collaboration_other?.trim()||null}
    if(step==='terms')payload={revision,consents:accepts,...finalSignals(finalReading.current, finalKeys)}
    if(step==='ready') {const result=await api.submitApplication(shown,revision);setSession(s=>({...s,...result}));setFields(emptyFields);setAccepts({});return}
    const result=await api.saveStep(shown,step,payload)
    setSession(s=>({...s,...result}));if(result.fields){setFields(editableFields(result.fields));setDdi(splitWhatsapp(result.fields.whatsapp).ddi)}
    // A minor stays at the birth date step, which now shows the block.
    if(step==='birth_date'&&result.minor)return
    setStep(steps[steps.indexOf(step)+1])
  }, options)
  // Wizard fields show a placeholder instead of a visible label; the name stays accessible.
  const input = (key: keyof Fields, label:string, type='text', required=true, placeholder=label.toLowerCase()) => <div className="application-field"><FieldControl name={key} type={type} required={required} aria-label={label} placeholder={placeholder} value={String(fields[key]??'')} onChange={e=>update(key,e.target.value)} aria-invalid={Boolean(fieldErrors[key])}/>{fieldErrors[key]?.map(m=><small className="application-error" key={m}>{m}</small>)}</div>
  const social = (network:keyof typeof prefixes,label:string,required=false) => <div className="application-field"><span className="application-prefix"><span>{prefixes[network]}</span><FieldControl name={network} required={required} aria-label={label} placeholder={required ? 'seu usuário' : 'seu usuário (opcional)'} value={fields[network]??''} onChange={e=>{update(network,sanitizeHandle(network,e.target.value));if(network==='github')setConfirmSkip(false)}} onBlur={e=>update(network,handleValue(network,e.target.value))} onPaste={e=>{e.preventDefault();update(network,handleValue(network,e.clipboardData.getData('text')));if(network==='github')setConfirmSkip(false)}} aria-invalid={Boolean(fieldErrors[network])}/></span>{fieldErrors[network]?.map(m=><small className="application-error" key={m}>{m}</small>)}</div>
  const percent=progress(session,Boolean(challenge))
  const headingText = inactiveMember ? 'seu cadastro está inativo' : member || session?.status==='approved' ? 'já é gdev?' : session?.status==='rejected' ? 'candidatura encerrada' : session?.status==='pending' ? 'candidatura enviada!' : session?.status==='draft' ? titles[step] : sending ? 'enviando código' : checking ? 'verificação de segurança' : challenge ? 'confirme seu e-mail' : 'quero ser um gdev'
  const screen = loading ? 'loading' : inactiveMember ? 'inactive' : member || session?.status==='approved' ? 'member' : session?.status==='rejected' ? 'rejected' : session?.status==='pending' ? 'pending'
    : !config?.enabled || !terms ? 'unavailable' : session?.status==='draft' ? `step:${step}` : sending ? 'sending' : checking ? 'captcha' : challenge ? 'otp' : 'email'
  // The skeleton already marks the first load, so only later screen changes swipe.
  const [transition, setTransition] = useState({screen, direction: 'none' as 'none' | 'forward' | 'back', resizing: false})
  if (transition.screen !== screen) {
    const direction = transition.screen === 'loading' ? 'none' : screenOrder(screen) < screenOrder(transition.screen) ? 'back' : 'forward'
    setTransition({screen, direction, resizing: direction !== 'none'})
  }
  // The card height animates only while screens swipe; in-screen growth (e.g. the e-mail reveal) follows directly.
  useEffect(() => {
    if (!transition.resizing) return
    const timer = window.setTimeout(() => setTransition(current => ({...current, resizing: false})), 360)
    return () => window.clearTimeout(timer)
  }, [transition])
  // Keeps the last e-mail error visible while its container collapses.
  const [entryErrorText, setEntryErrorText] = useState('')
  if (error && error !== entryErrorText) setEntryErrorText(error)
  const screenClass = transition.direction === 'none' ? undefined : `application-screen application-screen--${transition.direction}`
  // Restarts the shake on the field shell, check row or radio row that holds an invalid input.
  const shakeField = (field: HTMLInputElement) => {
    const target = field.closest<HTMLElement>('.application-prefix') ?? field.closest<HTMLElement>('.field-control, .application-check') ?? field
    target.classList.remove('application-invalid')
    void target.offsetWidth
    target.classList.add('application-invalid')
    target.addEventListener('animationend', () => target.classList.remove('application-invalid'), {once: true})
  }
  const submitButton = <button className={`action-link${step==='terms' || step==='ready' ? ' action-link--accent' : ''}`} type="submit" disabled={busy}>{actionLabel('submit', step==='ready'?'enviar candidatura 🌈':step==='terms'?'finalizar':'continuar')}</button>
  const form = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy || checking) return
    if (!session && !challenge && entryAccepted && emailInput.current && !emailInput.current.checkValidity()) {
      setEmailInvalid(false)
      requestAnimationFrame(() => { setEmailInvalid(true); emailInput.current?.focus() })
      return
    }
    if (session?.status === 'draft') {
      const missing = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>('input')).filter(field => !field.checkValidity())
      // The GitHub question only comes up once LinkedIn (required) is filled.
      const needsGithubChoice = step === 'profiles' && Boolean(fields.linkedin?.trim()) && !fields.github && !askSkipGithub
      if (needsGithubChoice) setAskSkipGithub(true)
      if (missing.length || needsGithubChoice) {
        missing.forEach(field => shakeField(field))
        missing[0]?.focus()
        return
      }
      // The browser only asks; the server recalculates the age and decides the block.
      const age = step === 'birth_date' ? ageOn(fields.birth_date) : null
      if (age !== null && age < ADULT_AGE && askMinor !== fields.birth_date) {
        setAskMinor(fields.birth_date ?? null)
        return
      }
      setPendingAction('submit')
      void save().finally(() => setPendingAction(null))
    }
    else if (entryAccepted) void run(async () => {
      await api.startApplication(email, entryConsents, openedDocuments.current, scrolledDocuments.current)
      setCaptchaRetry(false)
      setSendFailed(false)
      setChecking(true)
    })
  }
  return <><section className="container application-page"><div className="application-panel application-panel--dialog">
    {/* Same header as the platform dialogs (login, privacy), with the apply icon; it stays still while the steps swipe. */}
    <div className="modal-header" ref={brand}><div className="modal-header__row"><SectionBrand section="apply" /></div><span className="modal-header__divider" aria-hidden="true" /></div>
    <p className="login-dialog__eyebrow">candidatura</p>
    <div className={`application-panel__viewport${transition.resizing ? ' application-panel__viewport--resizing' : ''}`} style={panelHeight === null ? undefined : {height: panelHeight}}>
    <div ref={panelContent} className="application-panel__content">
    <h1 key={`title:${screen}`} className={screenClass} ref={heading} tabIndex={-1}>{headingText}</h1>
    {(session?.status === 'draft' || session?.status === 'pending') && <div className="application-progress"><progress aria-label="progresso da candidatura" max={100} value={percent}/><span>{percent}%</span></div>}
    {loading ? <div className="application-skeleton" role="status" aria-busy="true"><span className="sr-only">Carregando candidatura…</span>
      {/* Same classes and hidden copy as the entry screen, so sizes match at every width. */}
      <ul className="application-benefits application-skeleton__benefits" aria-hidden="true">{applicationBenefits.map(item=><li className="skeleton__shine" key={item}>{item}</li>)}</ul>
      {['conheço a proposta','autorizo o tratamento dos meus dados, conforme política de privacidade'].map(text=><div className="application-check" aria-hidden="true" key={text}><span className="skeleton__shine application-skeleton__check"/><span className="skeleton__shine application-skeleton__text">{text}</span></div>)}
    </div> : <div key={`body:${screen}`} className={`${screenClass ?? ''} application-screen-body`.trim()} data-testid="application-screen">
    {error && screen !== 'email' && <p role="alert" className="login-error">{error}</p>}
    {inactiveMember ? <p>Você já tem cadastro, mas ele está inativo no momento. Para pedir a reativação, fale com a gente pelo WhatsApp no botão abaixo.</p> :
    member || session?.status==='approved' ? <><p>Entre com o login de membro para acessar a plataforma.</p><button className="action-link" onClick={onLogin}>entrar</button></> :
    session?.status==='rejected' ? <><p>Você pode iniciar uma nova candidatura confirmando seu e-mail.</p><button className="action-link" disabled={busy} onClick={()=>act('restart', async()=>{await api.exitCandidate();restore(null)})}>{actionLabel('restart','nova candidatura')}</button></> :
    // The community links close the process, after the application is sent.
    session?.status==='pending' ? <><div className="application-notes"><p>🌈 {session.fields?.first_name?.trim() ? `obrigado, ${session.fields.first_name.trim()}!` : 'obrigado!'}</p><p>📲 entraremos em contato pelo zap{session.fields?.whatsapp ? ` ${displayWhatsapp(session.fields.whatsapp)}` : ''}</p><p>💬 dúvidas? clica no balão do zap abaixo</p><p>📸 <strong>siga o gaydevs no instagram</strong></p></div><ActionLink link={publicLinks.find(l=>l.href.includes('instagram.com'))!} accent/></> :
    !config?.enabled || !terms ? <><p>Cadastro temporariamente indisponível.</p><button className="action-link action-link--secondary" disabled={busy} onClick={()=>act('reload', reload)}>{actionLabel('reload','tentar novamente')}</button></> :
    session?.status==='draft' && staleEntry.length > 0 ? <><p>Confirme novamente seu e-mail para aceitar a versão atual {staleEntry.join(' e ')}.</p><button className="action-link" disabled={busy} onClick={()=>act('reconfirm', async()=>{await api.exitCandidate();restore(null);setChallenge(null);setToken('')})}>{actionLabel('reconfirm','confirmar e-mail novamente')}</button></> :
    <form noValidate className="application-form" onSubmit={form}>
      {/* On the e-mail screen only the field and arrow wait; the document links stay usable. */}
      <fieldset disabled={busy && screen !== 'email'} className="application-fieldset">
      {!session ? <>
        {sending ? sendFailed ? <button type="button" className="action-link" onClick={()=>{setChecking(false);setSendFailed(false);setToken('');setCaptchaRetry(false);setError('');setWidgetKey(k=>k+1)}}>voltar</button>
          : <div className="application-sending" role="status"><LoadingSpinner /><span className="sr-only">Enviando código para </span><strong>{email}</strong></div> :
        checking ? <>{!captchaRetry && config.sitekey && <Turnstile key={widgetKey} sitekey={config.sitekey} action={config.action??'application_otp'} onToken={setToken} onError={captchaError}/>}{/* Only an error offers a way out: back to the e-mail, which restarts the process. */}
          {(captchaRetry || error) && <button type="button" className="action-link" onClick={()=>{setChecking(false);setToken('');setCaptchaRetry(false);setError('');setWidgetKey(k=>k+1)}}>voltar</button>}</> : !challenge ? <><div className="application-intro">
          <ul className="application-benefits">{applicationBenefits.map(benefit=><li key={benefit}>{benefit}</li>)}</ul>
        </div>
        <EntryDocumentCheck prefix={proposalCheck.prefix} name={proposalCheck.name} checked={accepted('community')} onCheck={()=>setAccepts(a=>({...a,community:versionFor('community')}))}>
          <button type="button" className="poll-inline-link application-document-link" aria-haspopup="dialog" onClick={()=>{openedDocuments.current.community = terms.proposal.version;setOpenDocument('proposal')}}>{proposalCheck.link}</button>
        </EntryDocumentCheck>
        <EntryDocumentCheck prefix={privacyCheck.prefix} name={privacyCheck.name} checked={accepted('personal_data')} onCheck={()=>setAccepts(a=>({...a,personal_data:versionFor('personal_data')}))}>
          <a className="poll-inline-link" href="#privacy" aria-haspopup="dialog" onClick={() => {
            openedDocuments.current.personal_data = terms.version
            onPrivacyClick?.(terms, recordPrivacyScroll)
          }}>{privacyCheck.link}</a>
        </EntryDocumentCheck>
        <div className={`application-email-reveal${entryAccepted?' application-email-reveal--open':''}`} aria-hidden={!entryAccepted}>
        {entryAccepted && <FieldControl ref={emailInput} variant="compact" shellClassName={emailInvalid?'application-email-field--invalid':''} type="email" aria-label="E-mail" aria-invalid={emailInvalid || undefined} readOnly={busy} placeholder="e-mail" required autoComplete="email" value={email} onChange={e=>{setEmail(e.target.value);setEmailInvalid(false)}}
          after={busy ? <LoadingSpinner className="login-field__spinner" /> : <FieldActionButton variant="arrow-right" compact type="submit" aria-label="continuar" title="continuar" />} />}</div>
        {/* Errors of the e-mail step expand below the field like the field itself. */}
        <div className={`application-reveal${error ? ' application-reveal--open' : ''}`} aria-hidden={!error}>
          <div><p role={error ? 'alert' : undefined} className="login-error">{error || entryErrorText}</p></div>
        </div></> :
        verified ? <button type="button" className="action-link" disabled={busy} onClick={()=>act('load', loadVerified)}>{actionLabel('load','tentar novamente')}</button> :
        <><ul className="application-notes"><li>📩 enviamos um código</li><li>⏳ expira em 10 minutos</li></ul><OtpCodeInput hideLegend clearSignal={otpAttempt} disabled={busy} shake={otpShake} onComplete={code=>void verify(code)} onInput={()=>{setError('');setOtpShake(false)}} /></>}
        {/* No resend: "voltar" returns to the initial e-mail screen to restart. */}{!checking && challenge && <>{<button type="button" className="action-link" onClick={()=>{setChallenge(null);setToken('');setError('');setOtpShake(false);setWidgetKey(k=>k+1)}}>voltar</button>}</>}
      </> : <>
        {step==='identification' && <>{input('first_name','Nome')}{input('last_name','Sobrenome')}</>}
        {/* A minor's saved date cannot change: the step only points to the administration until they turn 18. */}
        {step==='birth_date' && (session.minor ? <><div className="application-notes"><p>Como você tem menos de 18 anos, a candidatura fica parada aqui por enquanto.</p><p>💬 Clique no botão abaixo e fale com a administração pelo zap.</p></div>
          {session.whatsapp_url && <a className="action-link" href={session.whatsapp_url} target="_blank" rel="noopener noreferrer">falar com a administração</a>}</>
          : <><div className="application-field"><FieldControl ref={birthInput} name="birth_date" type="date" required aria-label="Data de nascimento" {...birthDateLimits()} value={fields.birth_date ?? ''} onChange={e=>update('birth_date',e.target.value)} aria-invalid={Boolean(fieldErrors.birth_date)}/>{fieldErrors.birth_date?.map(m=><small className="application-error" key={m}>{m}</small>)}</div></>)}
        {step==='whatsapp' && <><p>entraremos em contato por esse whatsapp e ele será adicionado ao grupo</p><div className="application-phone"><div className="application-field"><FieldControl ref={ddiInput} name="ddi" aria-label="DDI" before="+" placeholder={DEFAULT_DDI} inputMode="numeric" maxLength={3} value={ddi} onChange={e=>setDdi(digitsOnly(e.target.value))}/></div><div className="application-field"><FieldControl ref={phoneInput} name="whatsapp" type="tel" required autoComplete="tel-national" aria-label="WhatsApp com DDD" placeholder={phonePlaceholder(ddi)} value={formatPhone(ddi, fields.whatsapp??'')} onChange={e=>update('whatsapp',nextPhoneDigits(e.target.value, fields.whatsapp??'', formatPhone(ddi, fields.whatsapp??'')))} aria-invalid={Boolean(fieldErrors.whatsapp)}/>{fieldErrors.whatsapp?.map(m=><small className="application-error" key={m}>{m}</small>)}</div></div></>}
        {step==='profiles' && <>{social('linkedin','LinkedIn (obrigatório)',true)}{social('github','GitHub')}<div className={`application-reveal${askSkipGithub && !fields.github ? ' application-reveal--open' : ''}`} aria-hidden={!(askSkipGithub && !fields.github)}><div>{askSkipGithub && <label className="application-check"><input type="checkbox" checked={confirmSkip} required={!fields.github} onChange={e=>setConfirmSkip(e.target.checked)}/><span>O GitHub ajuda os gdevs a conhecer seus projetos. Confirmo que quero continuar sem ele.</span></label>}</div></div>{social('instagram','Instagram')}</>}
        {/* Free text with a dropdown of matching options while typing (same pattern as the member search). */}
        {step==='origin' && <><div className="login-autocomplete"><div className="application-field"><FieldControl required role="combobox" aria-autocomplete="list" aria-controls="origin-options" aria-expanded={suggestOpen && originOptions(fields.referral_source??'').length>0} autoComplete="off" aria-label="Como conheceu o gaydevs?" maxLength={255} value={fields.referral_source??''} onChange={e=>{update('referral_source',e.target.value.toLowerCase());setSuggestOpen(true)}} onBlur={()=>setSuggestOpen(false)} onKeyDown={e=>{if(e.key==='Escape')setSuggestOpen(false)}}/></div>
          {suggestOpen && originOptions(fields.referral_source??'').length>0 && <div id="origin-options" className="login-results" role="listbox" aria-label="sugestões de origem">{originOptions(fields.referral_source??'').map(option=><button type="button" role="option" aria-selected="false" className="login-result" key={option} onMouseDown={e=>e.preventDefault()} onClick={()=>{update('referral_source',option);setSuggestOpen(false)}}>{option}</button>)}</div>}</div></>}
        {step==='collaboration' && <fieldset className="application-fieldset"><legend className="sr-only">Quer colaborar? Marque as áreas que interessam (opcional)</legend>{([['collaboration_community','organização da comunidade'],['collaboration_platform','desenvolvimento da plataforma']] as const).map(([key,text])=><label className="application-check" key={key}><input type="checkbox" checked={Boolean(fields[key])} onChange={e=>update(key,e.target.checked)}/><span>{text}</span></label>)}<textarea className="application-textarea" aria-label="Outras formas de ajudar (opcional)" placeholder="posso ajudar de outras formas!" maxLength={500} rows={3} value={fields.collaboration_other??''} onChange={e=>update('collaboration_other',e.target.value)}/></fieldset>}
        {step==='terms' && <>{termsChecks.map(check=><FinalCheck key={check.label} id={`application-check-${check.keys.join('-')}`} label={check.label} checked={check.keys.every(accepted)} disabled={busy}
          link={finalDocument(check.document) && terms[finalDocument(check.document)!] ? check.link : null} onOpen={() => { const document = finalDocument(check.document); if (document) openFinal(document) }}
          onChange={checked=>setAccepts(a=>({...a,...Object.fromEntries(check.keys.map(key=>[key,checked ? versionFor(key) : '']))}))}/>)}</>}
        {/* "tudo pronto?": the data as an application form inside the card, with the gaydevs logo. */}
        {/* Badge: the person's name and e-mail head the form; the rainbow border marks the final step. */}
        {step==='ready' && <ApplicationReviewCard label="ficha de candidatura" listLabel="seus dados" header={{name: [fields.first_name, fields.last_name].filter(Boolean).join(' '), email: fields.email}} items={reviewItems(fields, ddi)} />}
      </>}
      {session && <div className={`application-actions application-actions--form${step==='ready' ? ' application-actions--stack' : ''}`}>
        {/* "finalizar" (last confirmation) and "enviar candidatura 🌈" use the palette green; on "tudo pronto?" the buttons stack: send, back, then exit. */}
        {step==='ready' && submitButton}
        {steps.indexOf(step)>0 && <button type="button" className="action-link action-link--secondary" onClick={()=>{setFieldErrors({});setError('');setStep(steps[steps.indexOf(step)-1])}}>voltar</button>}
        {step!=='ready' && !(step==='birth_date' && session.minor) && submitButton}
      </div>}</fieldset>
    </form>}
    {session && <button type="button" className="action-link action-link--secondary" disabled={busy} onClick={()=>act('exit', async()=>{await api.exitCandidate();restore(null);setChallenge(null);setToken('')})}>{actionLabel('exit','sair da candidatura')}</button>}
    </div>}
  </div></div></div></section>
  {/* Shown during the whole candidate session (after OTP). Outside the animated card: a transformed ancestor would trap the fixed button. */}
  {(session?.whatsapp_url ?? inactiveMember?.whatsappUrl) && <WhatsAppButton href={(session?.whatsapp_url ?? inactiveMember?.whatsappUrl)!} label="dúvidas?" description="falar com o scrum master no WhatsApp" />}
  {/* The browser only asks; the server recalculates the age and decides the block. After saving, the date field is gone, so only "corrigir data" (or a failed save) focuses it again. */}
  {step==='birth_date' && askMinor && askMinor===fields.birth_date && <ConfirmDialog section="apply" wordmark="/gdevs/apply/birth-date" eyebrow="DATA DE NASCIMENTO" title="Está certo?" subject={`Você nasceu em ${formatBirthDate(askMinor)}, então tem ${ageOn(askMinor)} anos.`}
    confirmLabel="confirmar" cancelLabel="corrigir data" busyLabel="aguarde…" tone="positive" onConfirm={()=>save({rethrow:true})} errorMessage={messageForApiError} onClose={()=>{setAskMinor(null);birthInput.current?.focus()}}>
    <p>Confira a data antes de continuar.</p>
  </ConfirmDialog>}
  {openDocument==='proposal' && terms && <TermsDocumentDialog key="proposal" title="nossa proposta" closeLabel="fechar proposta" version={terms.proposal.version} paragraphs={terms.proposal.paragraphs} onClose={closeDocument} onScrollToEnd={recordProposalScroll}>
    <a className="action-link" href={homeHref}>conheça o gaydevs completo</a>
  </TermsDocumentDialog>}
  {openDocument==='rules' && terms?.rules && <TermsDocumentDialog key="rules" title={terms.rules.title} closeLabel="fechar regras" version={terms.rules.version} paragraphs={terms.rules.paragraphs} onClose={closeDocument} onScrollToEnd={recordRulesScroll} />}
  {openDocument==='progressive' && terms?.progressive && <TermsDocumentDialog key="progressive" title={terms.progressive.title} closeLabel="fechar proposta progressista" version={terms.progressive.version} paragraphs={terms.progressive.paragraphs} onClose={closeDocument} onScrollToEnd={recordProgressiveScroll} />}</>
}
