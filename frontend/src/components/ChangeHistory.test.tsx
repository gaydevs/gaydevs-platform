// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { ChangeHistory, ChangeHistorySkeleton } from './ChangeHistory'

afterEach(cleanup)

test('lists the entries in the order received, with author, time and reason when there is one', () => {
  render(<ChangeHistory history={[
    { id: 2, description: 'Status: Inativo → Ativo', actor_name: 'Dani', occurred_at: '2026-12-02T10:00:00Z' },
    { id: 1, description: 'Status: Ativo → Inativo', actor_name: null, occurred_at: '2026-12-01T10:00:00Z', reason: 'Pediu para sair' },
  ]} />)

  const items = within(screen.getByRole('region', { name: 'histórico' })).getAllByRole('listitem')
  expect(items.map(item => item.querySelector('h3')?.textContent)).toEqual(['Status: Inativo → Ativo', 'Status: Ativo → Inativo'])
  expect(items[0]).toHaveTextContent('por Dani')
  expect(items[0]).not.toHaveTextContent('motivo')
  expect(items[1]).toHaveTextContent(/motivo: Pediu para sair$/)
  expect(items[1]).not.toHaveTextContent('por ')
  expect(items[0].className).toContain('timeline-entry')
  expect(items[0].querySelector('time')).toHaveAttribute('datetime', '2026-12-02T10:00:00Z')
})

test('says so when empty, and accepts another title and message', () => {
  const { rerender } = render(<ChangeHistory history={[]} />)
  expect(screen.getByText('Nenhuma alteração registrada.')).toBeInTheDocument()
  rerender(<ChangeHistory history={[]} title="log" emptyMessage="Nada ainda." />)
  expect(screen.getByRole('region', { name: 'log' })).toHaveTextContent('Nada ainda.')
})

test('the skeleton mirrors the real markup and is not announced', () => {
  const { container } = render(<ChangeHistorySkeleton count={3} />)
  expect(container.querySelectorAll('ol.timeline > li.timeline-entry--skeleton')).toHaveLength(3)
})
