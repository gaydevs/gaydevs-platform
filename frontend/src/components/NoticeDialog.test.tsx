// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, test } from 'vitest'
import { NoticeDialog } from './NoticeDialog'

afterEach(cleanup)

function Harness() {
  const [open, setOpen] = useState(false)
  return <><button onClick={() => setOpen(true)}>abrir</button>{open && <NoticeDialog section="members" wordmark="/gdevs/members" eyebrow="AVISO" title="Aviso" onClose={() => setOpen(false)}><p>texto</p></NoticeDialog>}</>
}

test('focus moves into the notice, stays inside while tabbing, and returns to the opener on close', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const opener = screen.getByRole('button', { name: 'abrir' })
  await user.click(opener)

  const close = screen.getByRole('button', { name: 'Entendi' })
  expect(close).toHaveFocus()
  await user.tab()
  expect(screen.getByRole('button', { name: 'fechar aviso' })).toHaveFocus()
  await user.tab({ shift: true })
  expect(close).toHaveFocus()

  await user.click(close)
  await screen.findByRole('button', { name: 'abrir' })
  await new Promise(resolve => setTimeout(resolve, 400))
  expect(opener).toHaveFocus()
})
