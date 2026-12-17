// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as api from './api'
import type { AdminTab, Detail, Page, Summary } from './api'
import { emptyFields } from './presentation'
import { ADMIN_PAGE_SIZE, ADMIN_REFRESH_INTERVAL_MS, useApplicationDetail, useApplicationList } from './useAdminApplications'

vi.mock('./api', () => ({ listApplications: vi.fn(), getApplication: vi.fn() }))

const card = (id: string): Summary => ({ id, first_name: id, last_name: 'Teste', status: 'pending', submitted_at: '2026-11-28T17:37:01-03:00' })
const cards = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => card(`a${from + index}`))
const page = (data: Summary[], current_page: number, last_page: number, total: number, status: AdminTab = 'pending'): Page =>
  ({ data, current_page, last_page, total, status, counts: { pending: 0, draft: 0, minors: 0, approved: 0, rejected: 0, others: 0, [status]: total } })
const deferred = <T>() => {
  let resolve: (value: T) => void = () => undefined
  let reject: (reason: unknown) => void = () => undefined
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}
const detail = (id: string): Detail => ({
  id, status: 'pending', first_name: id, last_name: 'Teste', submitted_at: null, revision: 1, fields: emptyFields, consents: [], admin_notes: null,
  whatsapp_url: null, reviewed_at: null, reviewed_by: null, notification_status: null,
})

// IntersectionObserver stub: the test decides when the end of the list comes into view.
let observers: { options?: IntersectionObserverInit; callback: IntersectionObserverCallback; disconnected: boolean }[] = []
const intersect = (entries: boolean[] = [true]) => {
  const observer = observers.find(item => !item.disconnected)
  if (!observer) throw new Error('nothing is watching the end of the list')
  observer.callback(entries.map(isIntersecting => ({ isIntersecting }) as IntersectionObserverEntry), {} as IntersectionObserver)
}
const watching = () => observers.some(item => !item.disconnected)
beforeEach(() => {
  observers = []
  vi.stubGlobal('IntersectionObserver', class {
    record: (typeof observers)[number]
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) { this.record = { callback, options, disconnected: false }; observers.push(this.record) }
    observe() {}
    disconnect() { this.record.disconnected = true }
  })
})
// Without Vitest globals RTL does not unmount by itself: a hook left mounted keeps its refresh interval running and
// would answer with the next test's queued responses.
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals() })

/** Renders the list with an element at its end, as the page does. */
const renderList = (tab: AdminTab = 'pending', onEmptyTab = vi.fn()) => {
  const hook = renderHook(props => {
    const list = useApplicationList(props)
    if (!list.sentinel.current) list.sentinel.current = document.createElement('div')
    return list
  }, { initialProps: { enabled: true, tab, onEmptyTab } })
  return { ...hook, onEmptyTab }
}
/**
 * With setInterval faked, waitFor no longer polls (it uses setInterval too) and a hook changes no DOM to wake it up.
 * The answers below are already resolved, so letting React and the pending promises settle is enough.
 */
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
const tick = async () => {
  await settle()
  expect(vi.getTimerCount()).toBeGreaterThan(0)
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS) })
  await settle()
}

test('an answer for the previous tab, arriving late, never shows up in the new tab', async () => {
  const pending = deferred<Page>()
  vi.mocked(api.listApplications).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(page([card('d1')], 1, 1, 1, 'draft'))
  const { result, rerender, onEmptyTab } = renderList()
  rerender({ enabled: true, tab: 'draft', onEmptyTab })
  await waitFor(() => expect(result.current.items.map(item => item.id)).toEqual(['d1']))
  await act(async () => { pending.resolve(page([card('p1')], 1, 1, 1)) })
  expect(result.current.items.map(item => item.id)).toEqual(['d1'])
  expect(result.current.counts?.draft).toBe(1)
})

test('while the new tab loads, the previous tab\'s list is not shown', async () => {
  const draft = deferred<Page>()
  vi.mocked(api.listApplications).mockResolvedValueOnce(page([card('p1')], 1, 1, 1)).mockReturnValueOnce(draft.promise)
  const { result, rerender, onEmptyTab } = renderList()
  await waitFor(() => expect(result.current.items).toHaveLength(1))
  rerender({ enabled: true, tab: 'draft', onEmptyTab })
  expect(result.current.page).toBeNull()
  expect(result.current.items).toEqual([])
  await act(async () => { draft.resolve(page([card('d1')], 1, 1, 1, 'draft')) })
  expect(result.current.items.map(item => item.id)).toEqual(['d1'])
})

test('a failure for the previous tab is not reported in the new one', async () => {
  const pending = deferred<Page>()
  vi.mocked(api.listApplications).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(page([card('d1')], 1, 1, 1, 'draft'))
  const { result, rerender, onEmptyTab } = renderList()
  rerender({ enabled: true, tab: 'draft', onEmptyTab })
  await waitFor(() => expect(result.current.items).toHaveLength(1))
  await act(async () => { pending.reject(new Error('falha antiga')) })
  expect(result.current.error).toBe('')
})

test('answers without counts load normally, and with every tab empty there is nowhere else to go', async () => {
  vi.mocked(api.listApplications).mockResolvedValueOnce({ data: [card('p1')], current_page: 1, last_page: 1, status: 'pending' })
  const first = renderList()
  await waitFor(() => expect(first.result.current.items).toHaveLength(1))
  first.unmount()
  vi.mocked(api.listApplications).mockResolvedValueOnce(page([], 1, 1, 0))
  const empty = renderList()
  await waitFor(() => expect(empty.result.current.page).not.toBeNull())
  expect(empty.onEmptyTab).not.toHaveBeenCalled()
})

test('loading more keeps one card per application, updates the counts and asks once at a time', async () => {
  const next = deferred<Page>()
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(cards(1, 10), 1, 2, 11)).mockReturnValueOnce(next.promise)
  const { result } = renderList()
  await waitFor(() => expect(watching()).toBe(true))
  // Starts preloading before the end is on screen, and any visible entry counts.
  expect(observers[0].options).toEqual({ rootMargin: '480px 0px' })
  act(() => intersect([false]))
  expect(api.listApplications).toHaveBeenCalledOnce()
  act(() => intersect([false, true]))
  await waitFor(() => expect(result.current.loadingMore).toBe(true))
  // The end of the list is not watched while the page is on its way, so it is not asked for twice.
  expect(watching()).toBe(false)
  expect(api.listApplications).toHaveBeenCalledTimes(2)
  await act(async () => { next.resolve(page([card('a10'), card('a11')], 2, 2, 12)) })
  expect(result.current.items.map(item => item.id)).toEqual([...cards(1, 10).map(item => item.id), 'a11'])
  expect(result.current.counts?.pending).toBe(12)
  expect(result.current.loadingMore).toBe(false)
  expect(result.current.hasMore).toBe(false)
  expect(watching()).toBe(false)
})

test('a next page for the previous tab, arriving late, is ignored', async () => {
  const next = deferred<Page>()
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(cards(1, 10), 1, 2, 11)).mockReturnValueOnce(next.promise)
    .mockResolvedValueOnce(page([card('d1')], 1, 1, 1, 'draft'))
  const { result, rerender, onEmptyTab } = renderList()
  await waitFor(() => expect(watching()).toBe(true))
  act(() => intersect())
  rerender({ enabled: true, tab: 'draft', onEmptyTab })
  await waitFor(() => expect(result.current.items.map(item => item.id)).toEqual(['d1']))
  await act(async () => { next.resolve(page([card('a11')], 2, 2, 11)) })
  expect(result.current.items.map(item => item.id)).toEqual(['d1'])
})

test('switching tabs while a next page is on its way does not leave the new tab stuck loading', async () => {
  const next = deferred<Page>()
  const draft = cards(1, 10).map(item => ({ ...item, id: `d${item.id}`, status: 'draft' as const }))
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(cards(1, 10), 1, 2, 11)).mockReturnValueOnce(next.promise)
    .mockResolvedValueOnce(page(draft, 1, 2, 11, 'draft')).mockResolvedValueOnce(page([{ ...card('d11'), status: 'draft' }], 2, 2, 11, 'draft'))
  const { result, rerender, onEmptyTab } = renderList()
  await waitFor(() => expect(watching()).toBe(true))
  act(() => intersect())
  await waitFor(() => expect(result.current.loadingMore).toBe(true))
  rerender({ enabled: true, tab: 'draft', onEmptyTab })
  await waitFor(() => expect(result.current.items).toHaveLength(10))
  // The previous tab's page never arrives, and even so the new tab is not loading and watches its end again.
  expect(result.current.loadingMore).toBe(false)
  expect(result.current.hasMore).toBe(true)
  await waitFor(() => expect(watching()).toBe(true))
  act(() => intersect())
  await waitFor(() => expect(result.current.items).toHaveLength(11))
  expect(vi.mocked(api.listApplications).mock.calls.at(-1)).toEqual(['draft', 2, expect.any(Number)])
  // When the old page arrives at last, it changes nothing.
  await act(async () => { next.resolve(page([card('a11')], 2, 2, 11)) })
  expect(result.current.items.map(item => item.id)).toEqual([...draft.map(item => item.id), 'd11'])
  expect(result.current.loadingMore).toBe(false)
})

test('switching tabs while a next page is on its way and failing to open the new tab also releases the loading', async () => {
  const next = deferred<Page>()
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(cards(1, 10), 1, 2, 11)).mockReturnValueOnce(next.promise)
    .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(page(cards(1, 10), 1, 2, 11, 'draft'))
  const { result, rerender, onEmptyTab } = renderList()
  await waitFor(() => expect(watching()).toBe(true))
  act(() => intersect())
  await waitFor(() => expect(result.current.loadingMore).toBe(true))
  rerender({ enabled: true, tab: 'draft', onEmptyTab })
  await waitFor(() => expect(result.current.error).not.toBe(''))
  expect(result.current.loadingMore).toBe(false)
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.items).toHaveLength(10))
  expect(result.current.loadingMore).toBe(false)
  await waitFor(() => expect(watching()).toBe(true))
})

test('without IntersectionObserver the first page still works', async () => {
  vi.unstubAllGlobals()
  const original = window.IntersectionObserver
  // @ts-expect-error simulating a browser without the API
  delete window.IntersectionObserver
  try {
    vi.mocked(api.listApplications).mockResolvedValueOnce(page(cards(1, 10), 1, 2, 11))
    const { result } = renderList()
    await waitFor(() => expect(result.current.hasMore).toBe(true))
    expect(result.current.items).toHaveLength(10)
  } finally {
    window.IntersectionObserver = original
  }
})

test('after a refresh, the next page continues after what is on screen', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(cards(1, 10), 1, 1, 10))
    // Five new applications arrived: 25 in all, the first 10 on screen.
    .mockResolvedValueOnce(page(cards(1, 10), 1, 3, 25))
    .mockResolvedValueOnce(page(cards(11, 20), 2, 3, 25))
  const { result } = renderList()
  await settle()
  expect(result.current.items).toHaveLength(10)
  expect(result.current.hasMore).toBe(false)
  await tick()
  await settle()
  expect(result.current.hasMore).toBe(true)
  expect(result.current.page).toMatchObject({ total: 25, last_page: 3, current_page: 1 })
  act(() => intersect())
  await settle()
  expect(result.current.items).toHaveLength(20)
  expect(api.listApplications).toHaveBeenLastCalledWith('pending', 2, 10)
})

test('a new application after a partial last page shows up on the next refresh', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  // Eleven pending on screen (a full page and one more); a twelfth arrives, last because the oldest come first.
  let pending = cards(1, 11)
  vi.mocked(api.listApplications).mockImplementation(async (_tab, number = 1, size = ADMIN_PAGE_SIZE) => {
    const slice = pending.slice((number - 1) * size, number * size)
    return page(slice, number, Math.max(1, Math.ceil(pending.length / size)), pending.length)
  })
  const { result } = renderList()
  await settle()
  act(() => intersect())
  await settle()
  expect(result.current.items).toHaveLength(11)
  expect(result.current.hasMore).toBe(false)
  pending = cards(1, 12)
  await tick()
  await settle()
  // The refresh covers whole pages, so the twelfth is on screen and nothing is left to load.
  expect(result.current.items.map(item => item.id)).toEqual(cards(1, 12).map(item => item.id))
  expect(api.listApplications).toHaveBeenLastCalledWith('pending', 1, 20)
  expect(result.current.page).toMatchObject({ total: 12, last_page: 2, current_page: 2 })
  expect(result.current.hasMore).toBe(false)
  // Two more pages' worth arrive: the refresh brings the second page whole and the next one stays to load.
  pending = cards(1, 25)
  await tick()
  await settle()
  expect(result.current.items).toHaveLength(20)
  expect(result.current.hasMore).toBe(true)
  await settle()
  act(() => intersect())
  await settle()
  expect(result.current.items.map(item => item.id)).toEqual(cards(1, 25).map(item => item.id))
  expect(api.listApplications).toHaveBeenLastCalledWith('pending', 3, ADMIN_PAGE_SIZE)
})

test('after a refresh with fewer applications, there is no next page to load', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(cards(1, 10), 1, 3, 25))
    .mockResolvedValueOnce(page(cards(1, 10), 1, 1, 10))
  const { result } = renderList()
  await settle()
  expect(result.current.hasMore).toBe(true)
  await tick()
  await settle()
  expect(result.current.hasMore).toBe(false)
  expect(result.current.page).toMatchObject({ total: 10, last_page: 1, current_page: 1 })
})

test('refreshes never overlap, skip a page that is loading more and stop when the list is gone', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const slow = deferred<Page>()
  const more = deferred<Page>()
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(cards(1, 10), 1, 2, 11)).mockReturnValueOnce(slow.promise)
    .mockResolvedValueOnce(page(cards(1, 10), 1, 2, 11)).mockReturnValueOnce(more.promise)
  const { result, unmount } = renderList()
  await settle()
  expect(result.current.items).toHaveLength(10)
  await tick()
  expect(api.listApplications).toHaveBeenCalledTimes(2)
  // The previous refresh has not answered yet.
  await tick()
  expect(api.listApplications).toHaveBeenCalledTimes(2)
  await act(async () => { slow.resolve(page(cards(1, 10), 1, 2, 11)) })
  await tick()
  expect(api.listApplications).toHaveBeenCalledTimes(3)
  // While the next page loads, the refresh waits.
  await settle()
  expect(watching()).toBe(true)
  act(() => intersect())
  await settle()
  expect(result.current.loadingMore).toBe(true)
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS) })
  expect(api.listApplications).toHaveBeenCalledTimes(4)
  unmount()
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS * 3) })
  expect(api.listApplications).toHaveBeenCalledTimes(4)
})

test('a refresh for the previous tab, arriving late, is ignored', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const refresh = deferred<Page>()
  vi.mocked(api.listApplications).mockResolvedValueOnce(page([card('p1')], 1, 1, 1)).mockReturnValueOnce(refresh.promise)
    .mockResolvedValueOnce(page([card('d1')], 1, 1, 1, 'draft'))
  const { result, rerender, onEmptyTab } = renderList()
  await tick()
  expect(api.listApplications).toHaveBeenCalledTimes(2)
  rerender({ enabled: true, tab: 'draft', onEmptyTab })
  await settle()
  expect(result.current.items.map(item => item.id)).toEqual(['d1'])
  await act(async () => { refresh.resolve(page([card('p1'), card('p2')], 1, 1, 2)) })
  expect(result.current.items.map(item => item.id)).toEqual(['d1'])
})

test('an application answer for the previous address, arriving late, is ignored', async () => {
  const old = deferred<Detail>()
  const next = deferred<Detail>()
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail('z')).mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise)
  const { result, rerender } = renderHook(props => useApplicationDetail(props), { initialProps: { enabled: true, id: 'z', paused: false } })
  await waitFor(() => expect(result.current.detail?.id).toBe('z'))
  rerender({ enabled: true, id: 'a', paused: false })
  // The application opened before does not stay on screen while the next one loads.
  expect(result.current.detail).toBeNull()
  rerender({ enabled: true, id: 'b', paused: false })
  await act(async () => { next.resolve(detail('b')) })
  await waitFor(() => expect(result.current.detail?.id).toBe('b'))
  await act(async () => { old.resolve(detail('a')) })
  expect(result.current.detail?.id).toBe('b')
})

test('a failure for the previous address is not reported for the new one', async () => {
  const old = deferred<Detail>()
  vi.mocked(api.getApplication).mockReturnValueOnce(old.promise).mockResolvedValueOnce(detail('b'))
  const { result, rerender } = renderHook(props => useApplicationDetail(props), { initialProps: { enabled: true, id: 'a', paused: false } })
  rerender({ enabled: true, id: 'b', paused: false })
  await waitFor(() => expect(result.current.detail?.id).toBe('b'))
  await act(async () => { old.reject(new Error('falha antiga')) })
  expect(result.current.error).toBe('')
})

test('an unchanged application keeps the same data after a refresh, and nothing refreshes while paused', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail('a')).mockResolvedValueOnce(detail('a'))
  const { result, rerender } = renderHook(props => useApplicationDetail(props), { initialProps: { enabled: true, id: 'a', paused: false } })
  await settle()
  expect(result.current.detail?.id).toBe('a')
  const before = result.current.detail
  await tick()
  await settle()
  expect(api.getApplication).toHaveBeenCalledTimes(2)
  expect(result.current.detail).toBe(before)
  rerender({ enabled: true, id: 'a', paused: true })
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS * 2) })
  expect(api.getApplication).toHaveBeenCalledTimes(2)
})
