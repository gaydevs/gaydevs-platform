import type { ReactNode, Ref } from 'react'
import { SectionBrand } from './SectionBrand'
import type { SectionKey } from './sections'

/**
 * Título grande da página inicial de uma seção (marca em tamanho hero).
 * Quando ele sai da tela, a marca passa para a segunda linha do header (SectionNavBar);
 * para isso a página observa `iconRef` com useSectionBrandVisibility.
 */
export function SectionHero({ section, titleId, iconRef, children }: { section: SectionKey; titleId?: string; iconRef?: Ref<HTMLImageElement>; children?: ReactNode }) {
  return <div className="section-heading section-hero">
    <h1 className="section-hero__title" id={titleId}><SectionBrand section={section} hero iconRef={iconRef} /></h1>
    {children}
  </div>
}
