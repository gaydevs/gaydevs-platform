// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PollCard, type PollCardItem } from './PollCard'

afterEach(cleanup)

const item: PollCardItem = {
  slug: 'qual-jogo',
  question: 'Qual jogo? https://example.com/jogo',
  started_at: '2026-10-27T10:00:00.000Z',
  started_on: null,
  closed: false,
  closed_at: null,
  total_votes: 3,
  selected_options: [],
  options_count: 2,
}

describe('PollCard', () => {
  // Safety net for the shared list card: structure, navigation and the ref used by the reorder animation.
  it('shows the question as the card title, then when it started and its options and votes', () => {
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={vi.fn()} />)

    // A native link named by the title covers the card, so the context menu can copy or open it.
    const link = screen.getByRole('link', { name: 'Qual jogo? https://example.com/jogo' })
    expect(link).toHaveAttribute('href', '/polls/qual-jogo')
    const card = link.closest('article')
    expect(card).not.toHaveAttribute('role')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Qual jogo? https://example.com/jogo')
    expect(card?.textContent).toMatch(/iniciada (há|agora)/)
    expect(screen.getByText('2 opções · 3 votos')).toBeVisible()
  })

  it('shows when a closed poll ended', () => {
    render(<PollCard item={{ ...item, closed: true, closed_at: new Date(Date.now() - 2 * 86_400_000).toISOString() }} path="/polls/qual-jogo" onNavigate={vi.fn()} />)

    expect(screen.getByText('encerrada há 2 dias')).toBeVisible()
  })

  it('navigates in the app on a plain click; modifier and middle clicks are left to the browser', () => {
    const onNavigate = vi.fn()
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={onNavigate} />)
    const link = screen.getByRole('link', { name: 'Qual jogo? https://example.com/jogo' })

    // Not prevented: the browser opens the link in a new tab or window.
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) expect(fireEvent.click(link, modifier)).toBe(true)
    expect(onNavigate).not.toHaveBeenCalled()
    expect(fireEvent.click(link)).toBe(false)
    expect(onNavigate).toHaveBeenCalledWith('/polls/qual-jogo')
  })

  it('hands the card element to cardRef (used by the reorder animation)', () => {
    const cardRef = vi.fn()
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={vi.fn()} cardRef={cardRef} />)

    expect(cardRef).toHaveBeenCalledWith(document.querySelector('article.list-card'))
  })

  it('keeps links in the question external without navigating the card', async () => {
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={onNavigate} />)

    const externalLink = screen.getByRole('link', { name: 'https://example.com/jogo' })
    expect(externalLink).toHaveAttribute('target', '_blank')
    await user.click(externalLink)

    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('shows open polls without the current user vote in the list status', () => {
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={vi.fn()} />)

    expect(screen.getByText('aberta e sem seu voto')).toHaveClass('status-label', 'status-label--info')
  })

  it('keeps the regular open status after the current user has voted', () => {
    render(<PollCard item={{ ...item, selected_options: ['option-1'] }} path="/polls/qual-jogo" onNavigate={vi.fn()} />)

    expect(screen.getByText('aberta')).toHaveClass('status-label', 'status-label--info')
    expect(screen.queryByText('aberta e sem seu voto')).not.toBeInTheDocument()
  })

  it('keeps the closed status even when the current user has no vote', () => {
    render(<PollCard item={{ ...item, closed: true, closed_at: '2026-10-20T12:00:00.000Z' }} path="/polls/qual-jogo" onNavigate={vi.fn()} />)

    expect(screen.getByText('encerrada')).toHaveClass('status-label', 'status-label--negative')
    expect(screen.queryByText('aberta e sem seu voto')).not.toBeInTheDocument()
  })

  it('opens with the keyboard like any link: Tab reaches it and Enter follows it', async () => {
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={onNavigate} />)

    await user.tab()
    expect(screen.getByRole('link', { name: 'Qual jogo? https://example.com/jogo' })).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(onNavigate).toHaveBeenCalledWith('/polls/qual-jogo')
  })

  it('keeps the compact suggestion presentation and actions contract', () => {
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={vi.fn()} compact showUnvotedStatus={false} actions={<button type="button">ações</button>} />)

    const card = document.querySelector('article.list-card')
    expect(card).toHaveClass('list-card', 'list-card--compact', 'list-card--with-actions')
    expect(screen.getByText('aberta')).toBeInTheDocument()
    expect(screen.queryByText('aberta e sem seu voto')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ações' })).toBeInTheDocument()
  })
})
