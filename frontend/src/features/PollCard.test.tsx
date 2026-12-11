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

    const card = screen.getByRole('link', { name: /Qual jogo\?/ })
    expect(card.tagName).toBe('ARTICLE')
    expect(card).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Qual jogo? https://example.com/jogo')
    expect(card.textContent).toMatch(/iniciada (há|agora)/)
    expect(screen.getByText('2 opções · 3 votos')).toBeVisible()
  })

  it('shows when a closed poll ended', () => {
    render(<PollCard item={{ ...item, closed: true, closed_at: new Date(Date.now() - 2 * 86_400_000).toISOString() }} path="/polls/qual-jogo" onNavigate={vi.fn()} />)

    expect(screen.getByText('encerrada há 2 dias')).toBeVisible()
  })

  it('navigates on a plain click on the card body; a modifier click opens a new tab instead', () => {
    const onNavigate = vi.fn()
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={onNavigate} />)

    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    fireEvent.click(screen.getByText('2 opções · 3 votos'), { ctrlKey: true })
    expect(onNavigate).not.toHaveBeenCalled()
    // Ctrl/⌘ click opens the poll in a new tab instead.
    expect(open).toHaveBeenCalledWith('/polls/qual-jogo', '_blank', 'noopener')
    fireEvent.click(screen.getByText('2 opções · 3 votos'))
    expect(onNavigate).toHaveBeenCalledWith('/polls/qual-jogo')
  })

  it('hands the card element to cardRef (used by the reorder animation)', () => {
    const cardRef = vi.fn()
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={vi.fn()} cardRef={cardRef} />)

    expect(cardRef).toHaveBeenCalledWith(screen.getByRole('link', { name: /Qual jogo\?/ }))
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

  it.each(['Enter', ' '])('supports keyboard navigation with %s', (key) => {
    const onNavigate = vi.fn()
    render(<PollCard item={item} path="/polls/qual-jogo" onNavigate={onNavigate} />)

    const card = document.querySelector('article.list-card') as HTMLElement
    fireEvent.keyDown(card, { key })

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
