// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ApiError } from '../features/auth/api'
import { MEMBER_LIST_REFRESH_MS, useMemberList } from './useMemberList'

beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
afterEach(() => { cleanup(); vi.useRealTimers() })
const person = (id: string, name: string) => ({ id, name })
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })

test('loads once, sorts alphabetically in Portuguese and keeps the list in step every 15 seconds', async () => {
  const load = vi.fn()
    .mockResolvedValueOnce([person('2', 'Édson'), person('1', 'Zélia'), person('3', 'Ana')])
    .mockResolvedValue([person('3', 'Ana'), person('4', 'Bia')])
  const { result } = renderHook(() => useMemberList({ load }))
  expect(result.current.members).toBeNull()

  await waitFor(() => expect(result.current.members?.map(member => member.name)).toEqual(['Ana', 'Édson', 'Zélia']))
  await act(async () => { await vi.advanceTimersByTimeAsync(MEMBER_LIST_REFRESH_MS) })
  expect(load).toHaveBeenCalledTimes(2)
  expect(result.current.members?.map(member => member.name)).toEqual(['Ana', 'Bia'])
})

test('refreshes when the tab comes back, but not while it is hidden', async () => {
  const load = vi.fn().mockResolvedValue([person('1', 'Ana')])
  renderHook(() => useMemberList({ load }))
  await flush()
  expect(load).toHaveBeenCalledTimes(1)

  const visibility = vi.spyOn(document, 'visibilityState', 'get')
  visibility.mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  await act(async () => { await vi.advanceTimersByTimeAsync(MEMBER_LIST_REFRESH_MS * 2) })
  expect(load).toHaveBeenCalledTimes(1)

  visibility.mockReturnValue('visible')
  document.dispatchEvent(new Event('visibilitychange'))
  await flush()
  expect(load).toHaveBeenCalledTimes(2)
  visibility.mockRestore()
})

test('a failed silent refresh keeps the list that was already on screen', async () => {
  const load = vi.fn().mockResolvedValueOnce([person('1', 'Ana')]).mockRejectedValue(new ApiError('falhou', 500))
  const { result } = renderHook(() => useMemberList({ load }))
  await waitFor(() => expect(result.current.members).toHaveLength(1))

  await act(async () => { await vi.advanceTimersByTimeAsync(MEMBER_LIST_REFRESH_MS) })
  expect(result.current.members).toHaveLength(1)
  expect(result.current.error).toBe('')
})

test('a failure before the first answer is reported and can be retried', async () => {
  const load = vi.fn().mockRejectedValueOnce(new ApiError('falhou', 500)).mockResolvedValue([person('1', 'Ana')])
  const { result } = renderHook(() => useMemberList({ load }))
  await waitFor(() => expect(result.current.error).toBe('Não foi possível carregar os gdevs.'))

  act(() => result.current.retry())
  await waitFor(() => expect(result.current.members).toHaveLength(1))
  expect(result.current.error).toBe('')
})

test.each([[403, 'Área restrita.', true], [401, 'Sessão alterada. Recarregue a página.', false], [409, 'Sessão alterada. Recarregue a página.', false]])('%i stops the refreshing', async (status, message, forbidden) => {
  const load = vi.fn().mockRejectedValue(new ApiError('x', status))
  const { result } = renderHook(() => useMemberList({ load }))
  await waitFor(() => expect(result.current.blocked).toBe(true))

  expect(result.current).toMatchObject({ error: message, forbidden, members: null })
  await act(async () => { await vi.advanceTimersByTimeAsync(MEMBER_LIST_REFRESH_MS * 3) })
  expect(load).toHaveBeenCalledTimes(1)
})

test('does nothing while disabled, and starts over when the scope changes', async () => {
  const load = vi.fn().mockResolvedValue([person('1', 'Ana')])
  const { result, rerender } = renderHook(({ enabled, scope }) => useMemberList({ load, enabled, scope }), { initialProps: { enabled: false, scope: 'a' } })
  await flush()
  expect(load).not.toHaveBeenCalled()

  rerender({ enabled: true, scope: 'a' })
  await waitFor(() => expect(result.current.members).toHaveLength(1))
  rerender({ enabled: true, scope: 'b' })
  expect(result.current.members).toBeNull()
  await waitFor(() => expect(result.current.members).toHaveLength(1))
  expect(load).toHaveBeenCalledTimes(2)
})
