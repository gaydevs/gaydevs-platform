export const statusLabels = { active: 'ativo', inactive: 'inativo' } as const
/** Todo gdev admitido é membro; só o papel de admin merece destaque. */
export const adminBadge = (memberType: 'member' | 'admin') => (memberType === 'admin' ? 'admin' : null)
