// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { MemberAvatar } from './MemberAvatar'
import { MemberCard, MemberCardSkeleton } from './MemberCard'

afterEach(cleanup)

test('the avatar shows the initials and is hidden from screen readers', () => {
  const { container } = render(<MemberAvatar name="Ana Souza" />)
  expect(container.querySelector('.member-avatar')).toHaveTextContent('AS')
  expect(container.querySelector('.member-avatar')).toHaveAttribute('aria-hidden', 'true')
})

test('the card is a real link named by the gdev; a plain click navigates inside the app, a modified one does not', () => {
  const onNavigate = vi.fn()
  render(<MemberCard name="Ana Souza" path="/platform/members/ana" onNavigate={onNavigate} secondary={<span>ativo</span>} />)

  const link = screen.getByRole('link', { name: 'Ana Souza' })
  expect(link).toHaveAttribute('href', '/platform/members/ana')
  expect(screen.getByText('ativo')).toBeInTheDocument()
  expect(fireEvent.click(link, { ctrlKey: true })).toBe(true)
  expect(onNavigate).not.toHaveBeenCalled()
  fireEvent.click(link)
  expect(onNavigate).toHaveBeenCalledExactlyOnceWith('/platform/members/ana')
})

test('the skeleton card can omit the secondary line', () => {
  const { container, rerender } = render(<MemberCardSkeleton />)
  expect(container.querySelector('.skeleton__member-meta')).toBeInTheDocument()
  rerender(<MemberCardSkeleton withMeta={false} />)
  expect(container.querySelector('.skeleton__member-meta')).not.toBeInTheDocument()
})
