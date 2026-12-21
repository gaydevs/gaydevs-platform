import { memberInitials } from './memberInitials'

/** Círculo com as iniciais de um gdev. O tamanho vem de `--member-avatar-size` (48px por padrão); estilo em member-picker.css. */
export function MemberAvatar({ name }: { name: string }) {
  return <span className="member-avatar" aria-hidden="true">{memberInitials(name)}</span>
}
