export const statusLabels = { active: 'ativo', inactive: 'inativo' } as const
export const memberTypeLabels = { member: 'membro', admin: 'admin' } as const

/** "28/11/2026 06:42" no fuso de quem olha. */
export function dateTime(value: string): string {
  const date = new Date(value)
  return `${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}
