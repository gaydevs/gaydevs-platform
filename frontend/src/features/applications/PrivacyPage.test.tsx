// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PrivacyPage } from './PrivacyPage'
import { getTerms, type Terms } from './api'

vi.mock('./api', () => ({ getTerms: vi.fn() }))
const terms: Terms = {
  version: 'privacy-v3', proposal: { version: 'p1', paragraphs: [] }, privacy_notice: '',
  privacy_sections: [{ id: 'dados', title: 'Dados tratados', text: 'Texto dos dados.' }, { id: 'retencao', title: 'Retenção', text: 'Texto da retenção.' }],
  consents: [{ key: 'personal_data', version: 'v1', text: 'Autorizo o tratamento dos meus dados.' }, { key: 'gay', version: 'v1', text: 'sou gay' }],
}
const scrollIntoView = vi.fn()
beforeEach(() => { Element.prototype.scrollIntoView = scrollIntoView })
afterEach(() => { cleanup(); vi.resetAllMocks(); window.history.replaceState(null, '', '/'); document.body.style.overflow = '' })

test('loads the policy, jumps to the section in the address and reports how far it was read', async () => {
  window.history.replaceState(null, '', '/privacy#retencao')
  vi.mocked(getTerms).mockResolvedValue(terms)
  const onScrollToEnd = vi.fn()
  render(<PrivacyPage onClose={vi.fn()} onScrollToEnd={onScrollToEnd} />)
  expect(screen.getByRole('status')).toHaveTextContent('Carregando política de privacidade…')
  expect(await screen.findByRole('heading', { name: 'Retenção' })).toBeVisible()
  expect(screen.getByText('privacy-v3')).toBeVisible()
  // Of the statements, only the data authorization belongs to the policy.
  expect(screen.getByText('Autorizo o tratamento dos meus dados.')).toBeVisible()
  expect(screen.queryByText('sou gay')).not.toBeInTheDocument()
  // Effects can run after the text appears, so wait for them instead of assuming they already ran.
  await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce())
  expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('retencao'))
  // Measured once on opening and again on every scroll.
  await waitFor(() => expect(onScrollToEnd).toHaveBeenCalledOnce())
  fireEvent.scroll(screen.getByRole('dialog').querySelector('.poll-audit-dialog__body')!)
  expect(onScrollToEnd).toHaveBeenCalledTimes(2)
})

test('texts already loaded are shown without asking the server again', () => {
  render(<PrivacyPage onClose={vi.fn()} initialTerms={terms} />)
  expect(screen.getByRole('heading', { name: 'Dados tratados' })).toBeVisible()
  expect(getTerms).not.toHaveBeenCalled()
  expect(scrollIntoView).not.toHaveBeenCalled()
  // Without someone measuring the reading, scrolling is just scrolling.
  // React reports errors thrown by handlers as window errors instead of throwing them.
  const errors = vi.fn((event: ErrorEvent) => event.preventDefault())
  window.addEventListener('error', errors)
  fireEvent.scroll(screen.getByRole('dialog').querySelector('.poll-audit-dialog__body')!)
  window.removeEventListener('error', errors)
  expect(errors).not.toHaveBeenCalled()
})

test('while the policy loads, scrolling is not measured; a missing section or section list is tolerated', async () => {
  window.history.replaceState(null, '', '/privacy#secao-removida')
  let resolve: (value: Terms) => void = () => undefined
  vi.mocked(getTerms).mockReturnValue(new Promise(done => { resolve = done }))
  const onScrollToEnd = vi.fn()
  render(<PrivacyPage onClose={vi.fn()} onScrollToEnd={onScrollToEnd} />)
  fireEvent.scroll(screen.getByRole('dialog').querySelector('.poll-audit-dialog__body')!)
  expect(onScrollToEnd).not.toHaveBeenCalled()
  resolve({ ...terms, privacy_sections: undefined })
  expect(await screen.findByText('privacy-v3')).toBeVisible()
  expect(screen.getByText('Autorizo o tratamento dos meus dados.')).toBeVisible()
  expect(scrollIntoView).not.toHaveBeenCalled()
})

test('a policy that cannot be loaded says how to get help', async () => {
  vi.mocked(getTerms).mockRejectedValue(new Error('falha de rede'))
  render(<PrivacyPage onClose={vi.fn()} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a política.')
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test('closes with Escape, its button or a click outside, after the closing animation; clicks inside keep it open', async () => {
  const ui = userEvent.setup()
  document.body.style.overflow = 'auto'
  for (const close of [
    () => ui.keyboard('{Escape}'),
    () => ui.click(screen.getByRole('button', { name: 'fechar política de privacidade' })),
    async () => {
      fireEvent.mouseDown(screen.getByText('Texto dos dados.'))
      expect(screen.getByRole('presentation')).not.toHaveClass('login-overlay--closing')
      fireEvent.mouseDown(screen.getByRole('presentation'))
    },
  ]) {
    const onClose = vi.fn()
    const { unmount } = render(<PrivacyPage onClose={onClose} initialTerms={terms} />)
    // The page behind does not scroll while the dialog is open.
    expect(document.body.style.overflow).toBe('hidden')
    // Other keys do not close it.
    await ui.keyboard('{Tab}a')
    expect(screen.getByRole('presentation')).not.toHaveClass('login-overlay--closing')
    await close()
    expect(screen.getByRole('presentation')).toHaveClass('login-overlay--closing')
    // A second request while closing does not close twice.
    await ui.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    await new Promise(resolve => setTimeout(resolve, 300))
    expect(onClose).toHaveBeenCalledOnce()
    unmount()
    expect(document.body.style.overflow).toBe('auto')
  }
})

test('leaving while it closes cancels the pending close', async () => {
  const ui = userEvent.setup()
  const onClose = vi.fn()
  const { unmount } = render(<PrivacyPage onClose={onClose} initialTerms={terms} />)
  await ui.keyboard('{Escape}')
  unmount()
  await new Promise(resolve => setTimeout(resolve, 300))
  expect(onClose).not.toHaveBeenCalled()
})
