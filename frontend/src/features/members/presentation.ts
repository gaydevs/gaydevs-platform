export const statusLabels = { active: 'ativo', inactive: 'inativo' } as const
/** Todo gdev admitido é membro; só o papel de admin merece destaque. */
export const adminBadge = (memberType: 'member' | 'admin') => (memberType === 'admin' ? 'admin' : null)

/** "28/11/2026 06:42" no fuso de quem olha. */
export function dateTime(value: string): string {
  const date = new Date(value)
  return `${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}
