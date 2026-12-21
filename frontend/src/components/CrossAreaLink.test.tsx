// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { canAccessArea } from '../features/auth/areaAccess'
import { CrossAreaLink } from './CrossAreaLink'

afterEach(cleanup)

test('only the roles listed for an area can access it', () => {
  expect(canAccessArea({ member_type: 'admin' }, 'members')).toBe(true)
  expect(canAccessArea({ member_type: 'member' }, 'members')).toBe(false)
  expect(canAccessArea({ member_type: 'member' }, 'applicants')).toBe(false)
  expect(canAccessArea({}, 'applicants')).toBe(false)
  expect(canAccessArea(null, 'applicants')).toBe(false)
})

test('the link to another area appears only for who can enter it, and navigates without a page load', async () => {
  const onNavigate = vi.fn()
  const { rerender } = render(<CrossAreaLink viewer={{ member_type: 'member' }} area="members" id="m1" onNavigate={onNavigate}>ver membro</CrossAreaLink>)
  expect(screen.queryByRole('link', { name: 'ver membro' })).not.toBeInTheDocument()

  rerender(<CrossAreaLink viewer={{ member_type: 'admin' }} area="members" id="m1" onNavigate={onNavigate}>ver membro</CrossAreaLink>)
  const link = screen.getByRole('link', { name: 'ver membro' })
  expect(link).toHaveAttribute('href', '/members/m1')
  await userEvent.click(link)
  expect(onNavigate).toHaveBeenCalledWith('/members/m1')
})
