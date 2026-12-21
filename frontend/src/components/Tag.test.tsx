// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Tag, TagList } from './Tag'

afterEach(cleanup)

test('a tag is neutral by default and takes the class of its tone', () => {
  render(<TagList label="informações"><Tag>única escolha</Tag><Tag tone="info">admin</Tag><Tag tone="negative">encerrada</Tag></TagList>)
  expect(screen.getByRole('group', { name: 'informações' })).toHaveClass('tag-list')
  expect(screen.getByText('única escolha').className).toBe('tag')
  expect(screen.getByText('admin')).toHaveClass('tag', 'tag--info')
  expect(screen.getByText('encerrada')).toHaveClass('tag', 'tag--negative')
})
