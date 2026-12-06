import { expect, test } from 'vitest'
import type { Session } from './api'
import { adminReviewItems, displayWhatsapp, documentScrollPercent, emptyFields, handleValue, matchingSuggestions, nextPhoneDigits, originOptions, progress, reviewItems } from './presentation'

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

test('the summary shows what is missing and every collaboration area chosen', () => {
  expect(reviewItems({ ...emptyFields, collaboration_other: '   ' }, '55')).toEqual([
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
  expect(adminReviewItems({ ...emptyFields, email: 'test@example.test' }, null).slice(0, 2)).toEqual([
    ['✉️', 'e-mail', 'test@example.test', 'mailto:test@example.test'],
    ['📱', 'whatsapp', '—', undefined],
  ])
  expect(adminReviewItems(emptyFields, null)[0]).toEqual(['✉️', 'e-mail', '—', undefined])
})

test('a stored number that is missing or cannot be parsed is shown as is', () => {
  expect(displayWhatsapp(null)).toBe('')
  expect(displayWhatsapp('+999')).toBe('+999')
})
