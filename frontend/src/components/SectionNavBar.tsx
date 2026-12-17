import { SectionBrand } from './SectionBrand'
import type { SectionKey } from './sections'
import { SectionSubmenuBar } from './SectionSubmenuBar'
import { followInternalLink } from './internalLink'

/**
 * Segunda linha do header dentro de uma seção: a marca da seção, com link para a página inicial dela.
 * Fica sempre visível nas páginas internas e, na inicial, só depois que o SectionHero sai da tela
 * (veja sectionNavVisible).
 */
export function SectionNavBar({ section, visible, path, onNavigate }: { section: SectionKey; visible: boolean; path: string; onNavigate: (path: string) => void }) {
  return <SectionSubmenuBar visible={visible}><SectionBrand section={section} linked href={path} onClick={(event) => followInternalLink(event, path, onNavigate)} /></SectionSubmenuBar>
}

