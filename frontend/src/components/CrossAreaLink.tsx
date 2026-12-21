import type { ReactNode } from 'react'
import { canAccessArea, type RestrictedArea } from '../features/auth/areaAccess'
import { platformRoute } from '../routes'
import { followInternalLink } from './internalLink'

/**
 * Botão que leva de uma área para um registro de outra (da candidatura ao membro e de volta). Só aparece para quem
 * pode entrar na área de destino, então quem chama não repete a checagem de papel.
 */
export function CrossAreaLink({ viewer, area, id, onNavigate, children }: { viewer: { member_type?: string } | null | undefined; area: RestrictedArea; id: string; onNavigate?: (path: string) => void; children: ReactNode }) {
  if (!canAccessArea(viewer, area)) return null
  const path = `${platformRoute(window.location.pathname).path(area)}/${id}`
  return <a className="action-link action-link--secondary" href={path} onClick={event => followInternalLink(event, path, onNavigate ?? (() => undefined))}>{children}</a>
}
