import { expect, test, type Page } from '@playwright/test'

interface Member { id: string; name: string; status: 'active' | 'inactive'; member_type?: string }

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true })

async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
}

/** Abre a lista e devolve o que a própria tela recebeu da API (os ids mudam a cada seed). */
async function openMembers(page: Page, path = 'members'): Promise<Member[]> {
  const response = page.waitForResponse(r => /\/api\/admin\/users(\?|$)/.test(r.url()) && r.ok())
  await page.goto(path)
  const { data } = await (await response).json() as { data: Member[] }
  return data
}

test('lista de membros: ativos, inativos e sem a aba quando não há inativos', async ({ page }) => {
  const members = await openMembers(page)
  await expect(page.getByRole('tab', { name: /^ativos/ })).toBeVisible()
  await noHorizontalOverflow(page)
  await shot(page, 'members-ativos')

  if (members.some(member => member.status === 'inactive')) {
    await page.goto('members?status=inactive')
    await expect(page.getByRole('tab', { name: /^inativos/ })).toHaveAttribute('aria-selected', 'true')
    await shot(page, 'members-inativos')
  }

  // Sem mexer no banco: a API responde só com os ativos.
  await page.route(/\/api\/admin\/users(\?|$)/, async route => {
    const response = await route.fetch()
    const body = await response.json() as { data: Member[] }
    await route.fulfill({ response, json: { data: body.data.filter(member => member.status === 'active') } })
  })
  await page.goto('members?status=inactive')
  await expect(page.getByText(members.find(member => member.status === 'active')!.name).first()).toBeVisible()
  await expect(page.getByRole('tab', { name: /^inativos/ })).toHaveCount(0)
  // A lista se atualiza sozinha: sem isto, um pedido em andamento falha o teste depois do fim.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('ficha de um admin e de um inativo: tags, histórico e confirmação de status', async ({ page }) => {
  const members = await openMembers(page)
  const other = members.find(member => member.status === 'active' && member.member_type === 'admin' && member.name !== 'Admin Gdev')
    ?? members.find(member => member.status === 'active' && member.name !== 'Admin Gdev')!
  const inactive = members.find(member => member.status === 'inactive')

  for (const [label, member] of [['ficha-ativo', other], ['ficha-inativo', inactive]] as const) {
    if (!member) continue
    await page.goto(`members/${member.id}`)
    await expect(page.getByRole('heading', { name: 'histórico' })).toBeVisible()
    await noHorizontalOverflow(page)
    await shot(page, label)

    await page.getByRole('button', { name: member.status === 'active' ? 'desativar membro' : 'reativar membro' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    // O título do modal não passa por cima do botão de fechar.
    const title = (await dialog.locator('.modal-header__row .section-brand').boundingBox())!
    const close = (await dialog.getByRole('button', { name: 'fechar confirmação' }).boundingBox())!
    expect(title.x + title.width).toBeLessThanOrEqual(close.x)
    await shot(page, `${label}-confirmacao`)
    // Só conferimos a confirmação: nada é alterado.
    await dialog.getByRole('button', { name: 'Cancelar' }).click()
    await expect(dialog).toHaveCount(0)
  }
})

test('candidaturas: esqueleto, contagens e troca de aba', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route(/\/api\/applications(\?|$)/, async route => { await held; await route.continue() })
  await page.goto('applicants')
  await expect(page.locator('[class*="skeleton"]').first()).toBeVisible()
  await shot(page, 'applicants-esqueleto')
  release()

  await expect(page.getByRole('tab', { name: /^pendentes \d+/ })).toBeVisible()
  await noHorizontalOverflow(page)
  await shot(page, 'applicants-pendentes')
  const approved = page.getByRole('tab', { name: /^aprovadas/ })
  await approved.click()
  await expect(approved).toHaveAttribute('aria-selected', 'true')
  await shot(page, 'applicants-aprovadas')
})

test('enquete com as tags e menu da conta com o link membros', async ({ page }) => {
  const response = page.waitForResponse(r => /\/api\/polls(\?|$)/.test(r.url()) && r.ok())
  await page.goto('polls')
  const { polls } = await (await response).json() as { polls: { slug: string }[] }
  await page.goto(`polls/${polls[0].slug}`)
  await expect(page.locator('.poll-tag, .tag').first()).toBeVisible()
  await noHorizontalOverflow(page)
  await shot(page, 'enquete')

  await page.getByRole('button', { name: 'menu' }).click()
  await expect(page.getByRole('link', { name: 'membros' }).or(page.getByRole('menuitem', { name: 'membros' }))).toBeVisible()
  await shot(page, 'menu')
})
