import { AsYouType, getCountries, getCountryCallingCode, getExampleNumber, isValidPhoneNumber, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'
import mobileExamples from 'libphonenumber-js/examples.mobile.json'
import metadata from 'libphonenumber-js/metadata.min.json'
import { ApiError } from '../auth/api'
import type { AdminTab, Fields, Session, Step } from './api'

/**
 * Percentage of the document already brought into view. The end is the scroll
 * position where `lastElement` is fully visible (or the maximum scroll), so
 * trailing actions after the text do not count. Content that fits is 100%.
 */
export function documentScrollPercent(viewport: HTMLElement, lastElement?: HTMLElement | null): number {
  const maxScroll = viewport.scrollHeight - viewport.clientHeight
  let end = maxScroll
  if (lastElement) {
    const viewportBottom = viewport.getBoundingClientRect().top + viewport.clientTop + viewport.clientHeight
    end = Math.min(maxScroll, viewport.scrollTop + lastElement.getBoundingClientRect().bottom - viewportBottom)
  }
  if (end <= 0) return 100
  return Math.round(Math.min(100, Math.max(0, viewport.scrollTop / end * 100)))
}
export const steps: Step[] = ['identification', 'birth_date', 'whatsapp', 'profiles', 'origin', 'collaboration', 'terms', 'ready']
export const titles: Record<Step, string> = {identification: 'quem é você?', birth_date: 'quando você nasceu?', whatsapp: 'qual seu zap?', profiles: 'seus perfis', origin: 'como conheceu o gaydevs?', collaboration: 'quer colaborar?', terms: 'só pra confirmar', ready: 'tudo pronto?'}
export const progress = (session: Session | null, challenge: boolean) => session?.status === 'pending' ? 100 : session?.status === 'draft' ? ({identification:45, birth_date:50, whatsapp:55, profiles:62, origin:70, collaboration:78, terms:86, ready:99, submitted:100}[session.current_step ?? 'identification']) : challenge ? 20 : 0
export const ADULT_AGE = 18
export const CHILD_AGE = 12
const pad = (value: number) => String(value).padStart(2, '0')
const birthParts = (value: string | null | undefined) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  return match ? {year: Number(match[1]), month: Number(match[2]), day: Number(match[3])} : null
}
/** A local day as YYYY-MM-DD, the value of a date input. */
export const isoDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
/** Whole years completed on the given day (local calendar), like the server; February 29 completes a year on March 1. */
export function ageOn(birthDate: string | null | undefined, today = new Date()): number | null {
  const born = birthParts(birthDate)
  if (!born) return null
  const month = today.getMonth() + 1
  const beforeBirthday = month < born.month || (month === born.month && today.getDate() < born.day)
  return today.getFullYear() - born.year - (beforeBirthday ? 1 : 0)
}
/** Limits of the date input: today and the oldest day of someone 120 years old, the day after the 121st birthday
 * (on February 29 that birthday is February 28, like the server's subYearsNoOverflow). */
export function birthDateLimits(today = new Date()) {
  const year = today.getFullYear() - 121
  const day = Math.min(today.getDate(), new Date(year, today.getMonth() + 1, 0).getDate())
  return {max: isoDay(today), min: isoDay(new Date(year, today.getMonth(), day + 1))}
}
export const formatBirthDate = (value: string | null | undefined) => {
  const born = birthParts(value)
  return born ? `${pad(born.day)}/${pad(born.month)}/${born.year}` : ''
}
// First day (month * 100 + day) of each sign; before January 20 it is still Capricorn.
const signs: [number, string][] = [[120,'♒ aquário'],[219,'♓ peixes'],[321,'♈ áries'],[420,'♉ touro'],[521,'♊ gêmeos'],[621,'♋ câncer'],[723,'♌ leão'],[823,'♍ virgem'],[923,'♎ libra'],[1023,'♏ escorpião'],[1122,'♐ sagitário'],[1222,'♑ capricórnio']]
export function zodiacSign(birthDate: string | null | undefined): string {
  const born = birthParts(birthDate)
  if (!born) return ''
  const day = born.month * 100 + born.day
  return signs.filter(([start]) => start <= day).at(-1)?.[1] ?? '♑ capricórnio'
}
const years = (age: number) => `${age} ${age === 1 ? 'ano' : 'anos'}`
export const suggestions = ['app de relacionamento','scruff','grindr','hornet','instagram','facebook','rede social','tiktok','amigo','trabalho','evento','pesquisa na internet','google']
const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
export const matchingSuggestions = (value: string) => suggestions.filter(item => fold(item).includes(fold(value.trim())))
/** Dropdown options while typing: only with text, without repeating an exact match already typed. */
export const originOptions = (value: string) => value.trim() ? matchingSuggestions(value).filter(item => fold(item) !== fold(value.trim())) : []
export const prefixes = {linkedin:'linkedin.com/in/', github:'github.com/', instagram:'instagram.com/'}
// Characters and lengths each network accepts in a handle (mirrors ApplicationProfileUrl on the server).
const handleRules: Record<keyof typeof prefixes, {invalid: RegExp; max: number}> = {
  linkedin: {invalid: /[^a-z0-9-]/g, max: 100},
  github: {invalid: /[^a-z0-9-]/g, max: 39},
  instagram: {invalid: /[^a-z0-9_.]/g, max: 30},
}
/** Removes accents, lowercases and keeps only characters valid in a handle of the network, within its maximum length. */
export const sanitizeHandle = (network: keyof typeof prefixes, value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(handleRules[network].invalid, '').slice(0, handleRules[network].max)
/**
 * Extracts the handle from a pasted URL or @handle and sanitizes it. From a URL only the first path segment after the
 * profile prefix counts: what the network appends (trailing slash, other pages, ?trk=, #section) is dropped.
 */
export function handleValue(network: keyof typeof prefixes, value: string): string {
  const clean = value.trim()
  // Scheme and the subdomains the networks use for the same profile (www., m., country like br.).
  const stripped = clean.replace(/^https?:\/\//i, '').replace(/^(?:www|m|[a-z]{2})\./i, '')
  if (stripped.toLowerCase().startsWith(prefixes[network])) return sanitizeHandle(network, stripped.slice(prefixes[network].length).split(/[/?#]/)[0])
  return sanitizeHandle(network, clean.replace(/^@/, ''))
}
// Phone formatting and validation use libphonenumber-js (Google's numbering metadata, updated with the package).
const knownDdis = new Set<string>(getCountries().map(country => getCountryCallingCode(country)))
export const isKnownDdi = (ddi: string) => knownDdis.has(ddi)
export const digitsOnly = (value: string) => value.replace(/\D/g, '')
/** Formats the national part as typed, following the country of the DDI (e.g. 55 → "(11) 99988-7766"). */
export const formatPhone = (ddi: string, digits: string) => isKnownDdi(ddi) ? new AsYouType({defaultCallingCode: ddi}).input(digits) : digits
/** Digits after an edit; deleting only a formatting character ("-", ")") also removes the digit before it. */
export function nextPhoneDigits(typed: string, previousDigits: string, previousFormatted: string): string {
  const next = digitsOnly(typed).slice(0, 15)
  return next === previousDigits && typed.length < previousFormatted.length ? next.slice(0, -1) : next
}
/** Placeholder: an example mobile number of the DDI's main country, in its national format (55 → "(11) 96123-4567"). */
export function phonePlaceholder(ddi: string): string {
  const country = (metadata.country_calling_codes as Record<string, string[]>)[ddi]?.[0]
  return (country && getExampleNumber(country as CountryCode, mobileExamples)?.formatNational()) || 'número com DDD'
}
export const isValidWhatsapp =(ddi: string, digits: string) => isKnownDdi(ddi) && isValidPhoneNumber(`+${ddi}${digits}`)
/** A refusal because the application changed in between (another admin saved first). */
export const isConflict = (reason: unknown) => reason instanceof ApiError && reason.status === 409
export const DEFAULT_DDI = '55'
/** Rows of the "tudo pronto?" summary below the badge (name and e-mail are its header): emoji, label, value and, for profiles, its link. */
export function reviewItems(fields: Fields, ddi: string): [string, string, string, string?][] {
  const profile = (network: keyof typeof prefixes): [string, string?] => fields[network] ? [prefixes[network] + fields[network], `https://${prefixes[network]}${fields[network]}`] : ['não informado']
  const areas = [fields.collaboration_community && 'organização da comunidade', fields.collaboration_platform && 'desenvolvimento da plataforma', fields.collaboration_other?.trim()].filter(Boolean)
  return [
    ['🎂', 'data de nascimento', formatBirthDate(fields.birth_date) || '—'],
    ['📱', 'whatsapp', fields.whatsapp ? `+${ddi} ${formatPhone(ddi, fields.whatsapp)}` : '—'],
    ['💼', 'linkedin', ...profile('linkedin')],
    ['🐙', 'github', ...profile('github')],
    ['📸', 'instagram', ...profile('instagram')],
    ['🧭', 'como conheceu o gaydevs', fields.referral_source || '—'],
    ['🤝', 'quer colaborar', areas.length ? areas.join(' · ') : 'não'],
  ]
}
/** Admin tabs, in display order. */
export const adminTabs: AdminTab[] = ['pending', 'draft', 'minors', 'approved', 'rejected', 'others']
/** The admin's view of the form: stored values (full URLs, E.164 number) shown like the candidate saw them, WhatsApp linked to the chat, and the birth date with age and sign (calculated, never stored). */
export function adminReviewItems(fields: Fields, whatsappUrl: string | null, today = new Date()): [string, string, string, string?][] {
  const items = reviewItems(editableFields(fields), splitWhatsapp(fields.whatsapp).ddi)
  const age = ageOn(fields.birth_date, today)
  const birth = age === null ? '—' : [formatBirthDate(fields.birth_date), years(age), zodiacSign(fields.birth_date)].join(' · ')
  return [
    ['✉️', 'e-mail', fields.email || '—', fields.email ? `mailto:${fields.email}` : undefined],
    ...items.map((item): [string, string, string, string?] => item[1] === 'whatsapp' ? [item[0], item[1], displayWhatsapp(fields.whatsapp) || '—', whatsappUrl ?? undefined]
      : item[1] === 'data de nascimento' ? [item[0], 'nascimento', birth] : item),
  ]
}
/** Splits a stored E.164 number into DDI (country calling code) and national number, as the WhatsApp step edits it;
 * a number that does not parse keeps its digits with an empty DDI. */
export function splitWhatsapp(value: string | null): {ddi: string; number: string} {
  if (!value) return {ddi: DEFAULT_DDI, number: ''}
  const parsed = parsePhoneNumberFromString(value)
  if (parsed) return {ddi: parsed.countryCallingCode, number: parsed.nationalNumber}
  return {ddi: '', number: value.replace(/^\+/, '')}
}
/** A stored E.164 number for display: Brazil as "+55 (11) 99988-7766", other countries in international format. */
export function displayWhatsapp(value: string | null | undefined): string {
  if (!value) return ''
  const {ddi, number} = splitWhatsapp(value)
  return ddi === '55' ? `+55 ${formatPhone(ddi, number)}` : parsePhoneNumberFromString(value)?.formatInternational() ?? value
}
/** Fields as edited in the wizard: profile handles without prefixes and the WhatsApp number without the DDI. */
export function editableFields(fields: Fields): Fields {
  return {...fields, ...Object.fromEntries(Object.keys(prefixes).map(key=>[key,handleValue(key as keyof typeof prefixes,fields[key as keyof typeof prefixes]??'')])), whatsapp: splitWhatsapp(fields.whatsapp).number || null}
}
export const emptyFields: Fields = {email:'', first_name:null, last_name:null, birth_date:null, whatsapp:null, linkedin:null, github:null, instagram:null, referral_source:null, collaboration_interest:null, collaboration_community:null, collaboration_platform:null, collaboration_other:null, github_skip_confirmed:false}
