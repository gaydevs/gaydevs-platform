// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

type Options = { sitekey: string; action: string; theme: string; size: string; callback: (token: string) => void; 'expired-callback': () => void; 'error-callback': () => void }
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

// The script is cached by the module, so each test starts from a fresh copy.
const load = async () => (await import('./Turnstile')).Turnstile
const scripts = () => Array.from(document.head.querySelectorAll<HTMLScriptElement>('script')).filter(tag => tag.src === SCRIPT)
const fakeWidget = () => {
  const options: Options[] = []
  const widget = { options, render: vi.fn((_host: HTMLElement, value: Record<string, unknown>) => { options.push(value as Options); return `widget-${options.length}` }), remove: vi.fn() }
  return widget
}
const props = () => ({ sitekey: 'test-sitekey', action: 'application_otp', onToken: vi.fn(), onError: vi.fn() })

beforeEach(() => { vi.resetModules() })
afterEach(() => { cleanup(); delete window.turnstile; scripts().forEach(tag => tag.remove()) })

test('loads the Cloudflare script once, explicitly, and renders the widget with the dark theme', async () => {
  const Turnstile = await load()
  const first = props(), second = props()
  const { unmount } = render(<><Turnstile {...first} /><Turnstile {...second} /></>)
  expect(scripts()).toHaveLength(1)
  expect(scripts()[0].async).toBe(true)
  const widget = fakeWidget()
  window.turnstile = widget
  await act(async () => { scripts()[0].dispatchEvent(new Event('load')) })
  expect(widget.render).toHaveBeenCalledTimes(2)
  expect(widget.render.mock.calls[0][0]).toBe(screen.getAllByLabelText('proteção antispam')[0])
  expect(widget.options[0]).toMatchObject({ sitekey: 'test-sitekey', action: 'application_otp', theme: 'dark', size: 'flexible' })
  // A solved check gives the token; an expired one takes it back; an error also reports it.
  widget.options[0].callback('token-1')
  expect(first.onToken).toHaveBeenLastCalledWith('token-1')
  widget.options[0]['expired-callback']()
  expect(first.onToken).toHaveBeenLastCalledWith('')
  expect(first.onError).not.toHaveBeenCalled()
  widget.options[0]['error-callback']()
  expect(first.onToken).toHaveBeenLastCalledWith('')
  expect(first.onError).toHaveBeenCalledOnce()
  expect(second.onToken).not.toHaveBeenCalled()
  unmount()
  expect(widget.remove.mock.calls.map(call => call[0]).sort()).toEqual(['widget-1', 'widget-2'])
})

test('a widget already on the page is used without loading the script again', async () => {
  const Turnstile = await load()
  const widget = fakeWidget()
  window.turnstile = widget
  render(<Turnstile {...props()} />)
  await vi.waitFor(() => expect(widget.render).toHaveBeenCalledOnce())
  expect(scripts()).toHaveLength(0)
})

test('a script that fails to load reports the error, and the next widget tries to load it again', async () => {
  const Turnstile = await load()
  const failed = props()
  const { unmount } = render(<Turnstile {...failed} />)
  await act(async () => { scripts()[0].dispatchEvent(new Event('error')) })
  expect(failed.onError).toHaveBeenCalledOnce()
  unmount()
  scripts().forEach(tag => tag.remove())
  const retry = props()
  render(<Turnstile {...retry} />)
  expect(scripts()).toHaveLength(1)
  const widget = fakeWidget()
  window.turnstile = widget
  await act(async () => { scripts()[0].dispatchEvent(new Event('load')) })
  expect(widget.render).toHaveBeenCalledOnce()
  expect(retry.onError).not.toHaveBeenCalled()
})

test('a script that loads without the widget reports the error', async () => {
  const Turnstile = await load()
  const current = props()
  render(<Turnstile {...current} />)
  await act(async () => { scripts()[0].dispatchEvent(new Event('load')) })
  expect(current.onError).toHaveBeenCalledOnce()
})

test('leaving before the script fails reports nothing', async () => {
  const Turnstile = await load()
  const current = props()
  const { unmount } = render(<Turnstile {...current} />)
  unmount()
  await act(async () => { scripts()[0].dispatchEvent(new Event('error')) })
  expect(current.onError).not.toHaveBeenCalled()
})

test('leaving before the script loads renders nothing and reports nothing', async () => {
  const Turnstile = await load()
  const current = props()
  const { unmount } = render(<Turnstile {...current} />)
  unmount()
  const widget = fakeWidget()
  window.turnstile = widget
  await act(async () => { scripts()[0].dispatchEvent(new Event('load')) })
  expect(widget.render).not.toHaveBeenCalled()
  expect(widget.remove).not.toHaveBeenCalled()
  expect(current.onError).not.toHaveBeenCalled()
})
