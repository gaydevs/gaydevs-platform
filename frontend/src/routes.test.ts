import { describe, expect, it } from 'vitest'
import { platformRoute } from './routes'

describe('platformRoute', () => {
  it.each([
    ['/gaydevs/platform', { name: 'home' }],
    ['/gaydevs/platform/', { name: 'home' }],
    ['/gaydevs/platform/apply', { name: 'apply' }],
    ['/gaydevs/platform/polls', { name: 'polls', identifier: null }],
    ['/gaydevs/platform/polls/new', { name: 'polls', identifier: 'new' }],
    ['/gaydevs/platform/polls/qual-jogo', { name: 'polls', identifier: 'qual-jogo' }],
    ['/gaydevs/platform/applicants', { name: 'applicants', id: null }],
    ['/gaydevs/platform/applicants/01a22142-5d37-7064-a0de-1c8bb152c5c5', { name: 'applicants', id: '01a22142-5d37-7064-a0de-1c8bb152c5c5' }],
    ['/gaydevs/platform/members', { name: 'members', id: null }],
    ['/gaydevs/platform/members/01a22142-5d37-7064-a0de-1c8bb152c5c5', { name: 'members', id: '01a22142-5d37-7064-a0de-1c8bb152c5c5' }],
  ])('%s is a platform page', (path, page) => {
    expect(platformRoute(path).page).toEqual(page)
  })

  it.each([
    '/gaydevs/platform/onboarding',
    '/gaydevs/platform/xxxx/polls',
    '/gaydevs/platform/tete/applicants/01a22142-5d37-7064-a0de-1c8bb152c5c5',
    '/gaydevs/platform/xxxx/apply',
    '/gaydevs/platform/polls/a/b',
    '/gaydevs/platform/applicants/a/b',
    '/gaydevs/platform/members/a/b',
    '/gaydevs/platform/xxxx/members',
    '/gaydevs/platform/admin/applications',
    '/gaydevs/platform/qualquer-coisa',
  ])('%s is not found: sections only exist directly under the platform base', (path) => {
    expect(platformRoute(path).page).toEqual({ name: 'not-found' })
  })

  it('ignores repeated slashes around the page', () => {
    expect(platformRoute('/gaydevs/platform///polls///').page).toEqual({ name: 'polls', identifier: null })
    expect(platformRoute('/gaydevs/platform//').relative).toBe('')
  })

  it('reads a path full of slashes in linear time', () => {
    // A regex trim (/\/+$/) backtracks on every slash that is not at the end: ~1.7s for 50 000 slashes.
    const path = `/gaydevs/platform/x${'/'.repeat(50_000)}x`
    const started = performance.now()
    expect(platformRoute(path).page).toEqual({ name: 'not-found' })
    expect(performance.now() - started).toBeLessThan(200)
  })

  it('builds paths from the platform base, whatever page is open', () => {
    const route = platformRoute('/gaydevs/platform/xxxx/applicants/uuid')
    expect(route.base).toBe('/gaydevs/platform')
    expect(route.path('polls')).toBe('/gaydevs/platform/polls')
  })
})
