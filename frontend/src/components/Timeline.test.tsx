// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Timeline, TimelineSkeleton } from './Timeline'

afterEach(cleanup)

test('each entry has the time, a coloured badge, the text and its notes; empty notes are left out', () => {
  render(<Timeline items={[
    { id: 'a', at: '2026-12-02T10:00:00Z', kind: 'approved', badge: 'status', lines: [{ text: 'Status: Inativo → Ativo', notes: ['por Dani', null, undefined, ''] }] },
    { id: 'b', at: '2026-12-01T10:00:00Z', badge: 'entrada', lines: [{ text: 'Entrou como membro' }] },
  ]} />)
  const items = screen.getAllByRole('listitem')
  expect(items.map(item => item.className)).toEqual(['timeline-entry commit-approved', 'timeline-entry commit-other'])
  expect(items[0].querySelector('.commit-badge')).toHaveTextContent('status')
  expect(items[0].querySelector('time')).toHaveAttribute('datetime', '2026-12-02T10:00:00Z')
  expect(items[0].querySelectorAll('p')).toHaveLength(1)
  expect(items[1].querySelector('p')).toBeNull()
})

test('several lines in one entry become a list, each with its own text and notes', () => {
  render(<Timeline items={[{ id: 'x', at: '2026-12-01T10:00:00Z', kind: 'consent', badge: 'aceites', lines: [{ text: 'primeiro', notes: ['nota 1'] }, { text: 'segundo' }] }]} />)
  const nested = within(screen.getAllByRole('list')[1]).getAllByRole('listitem')
  expect(nested.map(item => item.querySelector('h3')?.textContent)).toEqual(['primeiro', 'segundo'])
  expect(nested[0]).toHaveTextContent('nota 1')
})

test('the skeleton marks every entry as a skeleton, so the dots are grey', () => {
  const { container } = render(<TimelineSkeleton widths={['10em', '12em']} />)
  expect(container.querySelectorAll('li.timeline-entry.timeline-entry--skeleton')).toHaveLength(2)
  expect(container.querySelector('[class*="commit-"]:not(.commit-meta)')).toBeNull()
})
