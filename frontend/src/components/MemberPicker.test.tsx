// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { MemberPicker, MemberPickerSkeleton } from './MemberPicker'
import { memberInitials } from './memberInitials'

afterEach(cleanup)
const members = [{ id: 'a', name: 'Ana Maria Souza' }, { id: 'b', name: 'Bruno' }, { id: 'c', name: 'Édson Lima' }]

test.each([['Ana Maria Souza', 'AS'], ['Bruno', 'B'], ['  édson   lima ', 'ÉL'], ['', '']])('initials of %j are %j', (name, initials) => {
  expect(memberInitials(name)).toBe(initials)
})

test('shows one card per gdev, in the given order, with initials and a real link to the page', () => {
  render(<MemberPicker members={members} label="usuários" path={member => `/platform/users/${member.id}`} onNavigate={vi.fn()} />)
  const cards = within(screen.getByRole('list', { name: 'usuários' })).getAllByRole('listitem')
  expect(cards.map(card => within(card).getByRole('heading').textContent)).toEqual(['Ana Maria Souza', 'Bruno', 'Édson Lima'])
  expect(cards[0]).toHaveTextContent('AS')
  expect(screen.getByRole('link', { name: 'Bruno' })).toHaveAttribute('href', '/platform/users/b')
})

test('a plain click navigates inside the app; modified clicks are left to the browser', () => {
  const onNavigate = vi.fn()
  render(<MemberPicker members={members} label="usuários" path={member => `/platform/users/${member.id}`} onNavigate={onNavigate} />)
  const link = screen.getByRole('link', { name: 'Bruno' })

  fireEvent.click(link, { ctrlKey: true })
  fireEvent.click(link, { metaKey: true })
  expect(onNavigate).not.toHaveBeenCalled()

  fireEvent.click(link)
  expect(onNavigate).toHaveBeenCalledExactlyOnceWith('/platform/users/b')
})

test('the secondary line is rendered under the name', () => {
  render(<MemberPicker members={members} label="usuários" path={member => member.id} onNavigate={vi.fn()} secondary={member => <span>meta de {member.id}</span>} />)
  expect(screen.getByText('meta de a')).toBeInTheDocument()
})

test('an empty list says so', () => {
  render(<MemberPicker members={[] as { id: string; name: string }[]} label="usuários" path={member => member.id} onNavigate={vi.fn()} emptyMessage="Nenhum usuário encontrado." />)
  expect(screen.getByText('Nenhum usuário encontrado.')).toBeInTheDocument()
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
})

test('the skeleton has the geometry of the cards and is hidden from assistive technology', () => {
  const { container } = render(<MemberPickerSkeleton count={4} />)
  expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelectorAll('.member-card.skeleton-card')).toHaveLength(4)
  expect(container.querySelectorAll('.member-avatar.skeleton__shine')).toHaveLength(4)
})
