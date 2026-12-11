import { expect, test } from 'vitest'
import type { Session } from './api'
import { adminReviewItems, ageOn, displayWhatsapp, documentScrollPercent, emptyFields, formatBirthDate, handleValue, matchingSuggestions, nextPhoneDigits, originOptions, progress, reviewItems, steps, titles, zodiacSign } from './presentation'

test('the reading ends when the last paragraph is fully visible, counting the border of the viewport', () => {
  const viewport = { scrollHeight: 1000, clientHeight: 200, scrollTop: 100, clientTop: 10, getBoundingClientRect: () => ({ top: 50 }) } as unknown as HTMLElement
  const last = { getBoundingClientRect: () => ({ bottom: 560 }) } as unknown as HTMLElement
  // The viewport ends at 50 + 10 + 200 = 260; the paragraph is fully visible after 300 more pixels.
  expect(documentScrollPercent(viewport, last)).toBe(25)
})

test('a draft without a current step is at the first step', () => {
  expect(progress({ status: 'draft', current_step: null } as unknown as Session, false)).toBe(45)
})

test('origin suggestions ignore spaces around what was typed', () => {
  expect(matchingSuggestions(' grin ')).toEqual(['grindr'])
  expect(originOptions('   ')).toEqual([])
  // An exact match already typed is not offered again, even with spaces around it.
  expect(originOptions(' grindr ')).toEqual([])
})

test('a pasted profile address with spaces around it still gives the handle', () => {
  expect(handleValue('github', '  https://github.com/octocat  ')).toBe('octocat')
})

test('phone digits: at most 15, and only deleting a formatting character removes the digit before it', () => {
  expect(nextPhoneDigits('1234567890123456789', '', '')).toBe('123456789012345')
  // Deleting a digit is just that digit.
  expect(nextPhoneDigits('(11) 9998', '1199987', '(11) 99987')).toBe('119998')
  // Text of the same length with the same digits changes nothing.
  expect(nextPhoneDigits('(11) 99987', '1199987', '(11) 99987')).toBe('1199987')
})

test('the birth date step comes right after the name, at 50%', () => {
  const at = (current_step: string) => progress({ status: 'draft', current_step } as Session, false)
  expect(steps.slice(0, 3)).toEqual(['identification', 'birth_date', 'whatsapp'])
  expect(['identification', 'birth_date', 'whatsapp', 'profiles', 'origin', 'collaboration', 'terms', 'ready'].map(at)).toEqual([45, 50, 55, 62, 70, 78, 86, 99])
  expect(titles.birth_date).toBe('quando você nasceu?')
})

test('age counts whole years from the birthday itself, February 29 included', () => {
  const day = (value: string) => new Date(`${value}T12:00:00`)
  expect(ageOn('2008-12-06', day('2026-12-06'))).toBe(18)
  expect(ageOn('2008-12-07', day('2026-12-06'))).toBe(17)
  expect(ageOn('2008-11-07', day('2026-12-06'))).toBe(18)
  expect(ageOn('2009-01-01', day('2026-12-06'))).toBe(17)
  // An earlier month than the birthday's is still before it.
  expect(ageOn('2008-12-01', day('2026-11-30'))).toBe(17)
  expect(ageOn('2008-02-29', day('2026-02-28'))).toBe(17)
  expect(ageOn('2008-02-29', day('2026-03-01'))).toBe(18)
  expect(ageOn('2026-12-06', day('2026-12-06'))).toBe(0)
  expect(ageOn('', day('2026-12-06'))).toBeNull()
  expect(ageOn('14/03/2010', day('2026-12-06'))).toBeNull()
})

test('the sign follows the first and last day of each one', () => {
  const cases: [string, string][] = [
    ['2000-03-21', '♈ áries'], ['2000-04-19', '♈ áries'], ['2000-04-20', '♉ touro'], ['2000-05-20', '♉ touro'],
    ['2000-05-21', '♊ gêmeos'], ['2000-06-20', '♊ gêmeos'], ['2000-06-21', '♋ câncer'], ['2000-07-22', '♋ câncer'],
    ['2000-07-23', '♌ leão'], ['2000-08-22', '♌ leão'], ['2000-08-23', '♍ virgem'], ['2000-09-22', '♍ virgem'],
    ['2000-09-23', '♎ libra'], ['2000-10-22', '♎ libra'], ['2000-10-23', '♏ escorpião'], ['2000-11-21', '♏ escorpião'],
    ['2000-11-22', '♐ sagitário'], ['2000-12-21', '♐ sagitário'], ['2000-12-22', '♑ capricórnio'], ['2000-01-19', '♑ capricórnio'],
    ['2000-01-20', '♒ aquário'], ['2000-02-18', '♒ aquário'], ['2000-02-19', '♓ peixes'], ['2000-03-20', '♓ peixes'],
    ['2000-02-29', '♓ peixes'], ['2000-01-01', '♑ capricórnio'], ['2000-12-31', '♑ capricórnio'],
  ]
  for (const [date, sign] of cases) expect([date, zodiacSign(date)]).toEqual([date, sign])
  expect(zodiacSign('')).toBe('')
})

test('birth dates read as day/month/year', () => {
  expect(formatBirthDate('2010-03-14')).toBe('14/03/2010')
  expect(formatBirthDate(null)).toBe('')
  expect(formatBirthDate('ontem')).toBe('')
  // Only the whole value is a date, nothing before or after it.
  expect(formatBirthDate('x2010-03-14')).toBe('')
  expect(formatBirthDate('2010-03-14x')).toBe('')
})

test('the admin sees the birth date with age and sign; the candidate sees only the date', () => {
  const fields = { ...emptyFields, birth_date: '1990-03-14' }
  expect(reviewItems(fields, '55')[0]).toEqual(['🎂', 'data de nascimento', '14/03/1990'])
  const today = new Date('2026-12-06T12:00:00')
  expect(adminReviewItems(fields, null, today)[1]).toEqual(['🎂', 'nascimento', '14/03/1990 · 36 anos · ♓ peixes'])
  expect(adminReviewItems({ ...fields, birth_date: '2025-06-01' }, null, today)[1]).toEqual(['🎂', 'nascimento', '01/06/2025 · 1 ano · ♊ gêmeos'])
  expect(adminReviewItems(emptyFields, null, today)[1]).toEqual(['🎂', 'nascimento', '—'])
})

test('the summary shows what is missing and every collaboration area chosen', () => {
  expect(reviewItems({ ...emptyFields, collaboration_other: '   ' }, '55')).toEqual([
    ['🎂', 'data de nascimento', '—'],
    ['📱', 'whatsapp', '—'],
    ['💼', 'linkedin', 'não informado'],
    ['🐙', 'github', 'não informado'],
    ['📸', 'instagram', 'não informado'],
    ['🧭', 'como conheceu o gaydevs', '—'],
    ['🤝', 'quer colaborar', 'não'],
  ])
  const areas = reviewItems({ ...emptyFields, collaboration_community: true, collaboration_platform: true, collaboration_other: ' design ' }, '55').at(-1)
  expect(areas).toEqual(['🤝', 'quer colaborar', 'organização da comunidade · desenvolvimento da plataforma · design'])
})

test('the admin sees the e-mail linked and a dash for what is missing', () => {
  expect(adminReviewItems({ ...emptyFields, email: 'test@example.test' }, null).slice(0, 3)).toEqual([
    ['✉️', 'e-mail', 'test@example.test', 'mailto:test@example.test'],
    ['🎂', 'nascimento', '—'],
    ['📱', 'whatsapp', '—', undefined],
  ])
  expect(adminReviewItems(emptyFields, null)[0]).toEqual(['✉️', 'e-mail', '—', undefined])
})

test('a stored number that is missing or cannot be parsed is shown as is', () => {
  expect(displayWhatsapp(null)).toBe('')
  expect(displayWhatsapp('+999')).toBe('+999')
})
