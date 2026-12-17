import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { ApiError, messageForApiError } from '../auth/api'
import * as api from './api'
import type { AdminTab, Detail, Page, Summary } from './api'
import { adminTabs } from './presentation'

/** Cards per lazy-loaded page and the live refresh interval (same 15s as the polls). */
export const ADMIN_PAGE_SIZE = 10
export const ADMIN_REFRESH_INTERVAL_MS = 15_000
/** Largest page the server answers (per_page max:100): a refresh of more cards asks in batches of this size. */
const REFRESH_BATCH = 100

/** Runs `refresh` every 15s while the page is visible; skipped while `paused`. */
function useLiveRefresh(enabled: boolean, refresh: () => Promise<void>) {
  const inFlight = useRef(false)
  useEffect(() => {
    if (!enabled) return
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'hidden' || inFlight.current) return
      inFlight.current = true
      void refresh().catch(() => undefined).finally(() => { inFlight.current = false })
    }, ADMIN_REFRESH_INTERVAL_MS)
    return () => window.clearInterval(interval)
  }, [enabled, refresh])
}

const mergeById = (current: Summary[], incoming: Summary[]) => {
  const seen = new Set(current.map(item => item.id))
  return [...current, ...incoming.filter(item => !seen.has(item.id))]
}

export interface ApplicationList {
  /** Last answer for the current tab (null while the tab loads). */
  page: Page | null
  items: Summary[]
  counts: Page['counts']
  hasMore: boolean
  loadingMore: boolean
  loadMoreError: string
  error: string
  sentinel: RefObject<HTMLDivElement | null>
  retry: () => void
  /** Loads again the next page that failed (the end of the list stops being watched after a failure). */
  retryMore: () => void
}

/**
 * The list of one tab, like the polls list: first page, more pages as the end of the list comes into view,
 * and a refresh every 15s of everything on screen (new applications, status changes, tab counts).
 * When the requested tab is empty and another is not, `onEmptyTab` receives the first tab with applications.
 */
export function useApplicationList({ enabled, tab, onEmptyTab }: { enabled: boolean; tab: AdminTab; onEmptyTab: (tab: AdminTab) => void }): ApplicationList {
  const [page, setPage] = useState<Page | null>(null)
  const [items, setItems] = useState<Summary[]>([])
  const [counts, setCounts] = useState<Page['counts']>()
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const sentinel = useRef<HTMLDivElement | null>(null)
  const version = useRef(0)
  const loadedPage = useRef(1)
  /** Counts the next pages shown: a refresh that started before one of them arrived is discarded. */
  const pagesShown = useRef(0)
  const itemsRef = useRef<Summary[]>([])
  const onEmptyTabRef = useRef(onEmptyTab)
  useEffect(() => { onEmptyTabRef.current = onEmptyTab }, [onEmptyTab])
  useEffect(() => { itemsRef.current = items }, [items])
  // Answers of a previous tab stay in state until the new tab loads; they are never shown for the new tab.
  const ready = (page?.status ?? 'pending') === tab && page !== null
  const hasMore = Boolean(ready && page && page.current_page < page.last_page)

  useEffect(() => {
    if (!enabled) return
    const current = ++version.current
    api.listApplications(tab, 1, ADMIN_PAGE_SIZE).then(first => {
      if (current !== version.current) return
      const firstWithItems = adminTabs.find(t => (first.counts?.[t] ?? 0) > 0)
      if (first.counts && (first.counts[tab] ?? 0) === 0 && firstWithItems && firstWithItems !== tab) { onEmptyTabRef.current(firstWithItems); return }
      loadedPage.current = 1
      // A next page of the previous tab may still be on its way: its answer is ignored (older generation), so the
      // loading state it set is released here, or the new tab would neither load more nor refresh.
      setError(''); setLoadMoreError(''); setLoadingMore(false)
      setPage(first); setItems(first.data); setCounts(first.counts)
    }).catch(reason => { if (current === version.current) { setError(messageForApiError(reason)); setLoadingMore(false) } })
  }, [enabled, tab, attempt])

  const loadMore = useCallback(async () => {
    if (!page || loadingMore || page.current_page >= page.last_page) return
    const current = version.current
    setLoadingMore(true)
    try {
      const next = await api.listApplications(tab, loadedPage.current + 1, ADMIN_PAGE_SIZE)
      if (current !== version.current) return
      loadedPage.current = next.current_page
      pagesShown.current++
      setPage(next); setItems(previous => mergeById(previous, next.data)); setCounts(next.counts); setLoadMoreError('')
    } catch (reason) {
      if (current === version.current) setLoadMoreError(messageForApiError(reason))
    } finally {
      if (current === version.current) setLoadingMore(false)
    }
  }, [page, loadingMore, tab])

  useEffect(() => {
    if (!hasMore || loadingMore || loadMoreError) return
    const node = sentinel.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) void loadMore() }, { rootMargin: '480px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasMore, loadingMore, loadMoreError, loadMore])

  // Live refresh: one request for everything already on screen, so additions, removals and counts stay current.
  const refresh = useCallback(async () => {
    const current = version.current
    const shown = pagesShown.current
    // Whole pages: with a partial last page on screen, a new application at its end would be counted as loaded
    // (the next page would start after it) without ever being fetched.
    const onScreen = Math.max(1, Math.ceil(itemsRef.current.length / ADMIN_PAGE_SIZE)) * ADMIN_PAGE_SIZE
    // The server answers at most 100 per request: more cards on screen are asked in batches, none left out.
    const size = Math.min(onScreen, REFRESH_BATCH)
    const batches = await Promise.all(Array.from({ length: Math.ceil(onScreen / size) }, (_, index) => api.listApplications(tab, index + 1, size)))
    if (current !== version.current || shown !== pagesShown.current) return
    const latest = batches[batches.length - 1]
    const data = batches.reduce<Summary[]>((all, batch) => mergeById(all, batch.data), []).slice(0, onScreen)
    setItems(data); setCounts(latest.counts)
    // Keep paging consistent with what is on screen: the next page continues after the loaded items.
    loadedPage.current = Math.ceil(data.length / ADMIN_PAGE_SIZE) || 1
    setPage(previous => previous && { ...previous, total: latest.total, last_page: Math.max(1, Math.ceil((latest.total ?? data.length) / ADMIN_PAGE_SIZE)), current_page: loadedPage.current })
  }, [tab])
  useLiveRefresh(enabled && ready && !loadingMore, refresh)

  return { page: ready ? page : null, items: ready ? items : [], counts, hasMore, loadingMore, loadMoreError, error, sentinel, retry: () => { setError(''); setAttempt(value => value + 1) }, retryMore: () => { setLoadMoreError(''); void loadMore() } }
}

/** One application, refreshed every 15s (decisions and notes by another admin show up without reloading). */
export function useApplicationDetail({ enabled, id, paused }: { enabled: boolean; id?: string; paused: boolean }) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState('')
  /** Id the server answered 404 for (unknown or malformed): the page says so instead of showing the raw message. */
  const [missing, setMissing] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  /** Counts the details installed by a save or decision: a refresh that started before one of them is discarded. */
  const installed = useRef(0)
  const install = useCallback((value: Detail) => { installed.current++; setDetail(value) }, [])
  useEffect(() => {
    if (!enabled || !id) return
    let active = true
    api.getApplication(id).then(value => { if (active) { setError(''); setDetail(value) } })
      .catch(reason => {
        if (!active) return
        if (reason instanceof ApiError && reason.status === 404) setMissing(id)
        else setError(messageForApiError(reason))
      })
    return () => { active = false }
  }, [enabled, id, attempt])
  const refresh = useCallback(async () => {
    if (!id) return
    const before = installed.current
    const latest = await api.getApplication(id)
    if (before !== installed.current) return
    setDetail(previous => previous && JSON.stringify(previous) === JSON.stringify(latest) ? previous : latest)
  }, [id])
  useLiveRefresh(enabled && Boolean(id) && detail?.id === id && !paused, refresh)
  return { detail: detail?.id === id ? detail : null, notFound: Boolean(id) && missing === id, setDetail: install, error, setError, retry: () => { setError(''); setAttempt(value => value + 1) } }
}
