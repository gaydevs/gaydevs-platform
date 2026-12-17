import type { MouseEventHandler, Ref } from 'react'
import { sections, type SectionKey } from './sections'

interface SectionBrandProps {
  section: SectionKey
  /** Substitui o wordmark padrão, por exemplo /gdevs/polls/audit num diálogo. */
  wordmark?: string
  /** Versão grande, usada no título da página inicial da seção. */
  hero?: boolean
  /** Sem link, quando a marca é só título (hero, modal). */
  linked?: boolean
  href?: string
  onClick?: MouseEventHandler<HTMLAnchorElement>
  iconRef?: Ref<HTMLImageElement>
  className?: string
}

/** Marca de uma seção: no hero, na segunda linha do header e nos cabeçalhos de modal. */
export function SectionBrand({ section, wordmark, hero = false, linked = false, href = '#', onClick, iconRef, className }: SectionBrandProps) {
  const config = sections[section]
  const classes = ['section-brand', 'modifier' in config && config.modifier, hero && 'section-brand--hero', className].filter(Boolean).join(' ')
  const content = <><img ref={iconRef} src={`${import.meta.env.BASE_URL}${config.icon}`} alt="" aria-hidden="true" /><span>{wordmark ?? config.wordmark}</span></>

  return linked
    ? <a className={classes} href={href} aria-label={config.label} onClick={onClick}>{content}</a>
    : <span className={classes}>{content}</span>
}
