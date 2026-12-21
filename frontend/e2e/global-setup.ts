import { chromium, type FullConfig } from '@playwright/test'

const mailpit = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025'
// Começo do e-mail do administrador do seed de desenvolvimento (DevelopmentUserSeeder): é o único que casa.
const admin = 'admin.gdev'
const adminEmail = `${admin}@admin.test`

interface Message { ID: string }

/** Último código enviado ao admin: outros e-mails na caixa (de outra pessoa testando) não contam. */
async function latestMessageId(): Promise<string | undefined> {
  const query = encodeURIComponent(`to:${adminEmail} subject:"Seu código gaydevs"`)
  const { messages } = await (await fetch(`${mailpit}/api/v1/search?query=${query}&limit=1`)).json() as { messages: Message[] }
  return messages[0]?.ID
}

/** Entra uma vez como admin, pela própria tela de login, lendo o código no Mailpit. */
export default async function globalSetup(config: FullConfig) {
  const { baseURL } = config.projects[0].use
  const browser = await chromium.launch()
  const page = await browser.newPage()
  await page.goto(`${baseURL}members#login`)
  const before = await latestMessageId()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox').fill(admin)
  await dialog.getByRole('option').first().click()
  let id: string | undefined
  for (let attempt = 0; attempt < 60 && (!id || id === before); attempt++) {
    await page.waitForTimeout(500)
    id = await latestMessageId()
  }
  if (!id || id === before) throw new Error(`Nenhum código novo no Mailpit (${mailpit}).`)
  const message = await (await fetch(`${mailpit}/api/v1/message/${id}`)).json() as { Text: string }
  const code = message.Text.match(/\b\d{6}\b/)?.[0]
  if (!code) throw new Error('Código de acesso não encontrado no e-mail.')
  await dialog.locator('input').first().click()
  await page.keyboard.type(code)
  await page.getByRole('button', { name: 'menu' }).waitFor({ timeout: 60_000 })
  await page.context().storageState({ path: './test-results-auth/admin.json' })
  await browser.close()
}
