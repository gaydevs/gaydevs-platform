import { Fragment, type MouseEventHandler, type Ref } from 'react'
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

// Um caminho longo (/gdevs/members/deactivate) pode quebrar de linha nas barras em telas estreitas.
const breakAtSlashes = (text: string) => text.split(/(?=\/)/).map((part, index) => <Fragment key={index}>{index > 0 && <wbr />}{part}</Fragment>)

/** Marca de uma seção: no hero, na segunda linha do header e nos cabeçalhos de modal. */
export function SectionBrand({ section, wordmark, hero = false, linked = false, href = '#', onClick, iconRef, className }: SectionBrandProps) {
  const config = sections[section]
  const classes = ['section-brand', 'modifier' in config && config.modifier, hero && 'section-brand--hero', className].filter(Boolean).join(' ')
  const content = <><img ref={iconRef} src={`${import.meta.env.BASE_URL}${config.icon}`} alt="" aria-hidden="true" /><span>{hero || linked ? wordmark ?? config.wordmark : breakAtSlashes(wordmark ?? config.wordmark)}</span></>

  return linked
    ? <a className={classes} href={href} aria-label={config.label} onClick={onClick}>{content}</a>
    : <span className={classes}>{content}</span>
}
