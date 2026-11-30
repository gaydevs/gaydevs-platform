import type { ReactNode } from 'react'
import { SectionHero } from './SectionHero'
import type { SectionKey } from './sections'

/** Bloco com brilho animado; o tamanho vem da classe (skeleton__*). */
export function Shine({ className }: { className: string }) {
  return <span className={`${className} skeleton__shine`} />
}

/** Cards de carregamento no formato dos cards de lista (status, título, data e meta opcional). */
export function SkeletonCards({ count = 3, meta = true, className = 'poll-list' }: { count?: number; meta?: boolean; className?: string }) {
  return <div className={className} aria-hidden="true">{Array.from({ length: count }, (_, index) => <div className="poll-card skeleton-card" key={index}>
    <Shine className="skeleton__status" />
    <Shine className="skeleton__card-title" />
    <Shine className="skeleton__card-date" />
    {meta && <Shine className="skeleton__card-meta" />}
  </div>)}</div>
}

/** Esqueleto da página inicial de uma seção: o hero real da seção, a linha de resumo (`lead`, opcional) e cards de lista. */
export function SectionListSkeleton({ section, label, meta = true, lead = false }: { section: SectionKey; label: string; meta?: boolean; lead?: boolean }) {
  return <section className="section-page section-page--landing container skeleton-list" aria-busy="true" aria-live="polite">
    <div aria-hidden="true"><SectionHero section={section} /></div>
    {lead && <p className="section-lead" aria-hidden="true"><SkeletonText width="16em" /></p>}
    <SkeletonCards meta={meta} />
    <span className="sr-only">{label}</span>
  </section>
}

/**
 * Texto em carregamento: fica dentro da mesma tag da tela real (h1, p, dt...) e herda a altura
 * da linha dela, então o esqueleto ocupa exatamente o espaço do conteúdo.
 */
export function SkeletonText({ width }: { width: string }) {
  return <span className="skeleton__text skeleton__shine" style={{ width }} />
}

/**
 * Página interna em carregamento. `children` imita a tela real com as mesmas tags e classes
 * dela, trocando textos por SkeletonText e controles por Shine (cada bloco com aria-hidden).
 */
export function SectionDetailSkeleton({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <section className={['section-page container skeleton-detail', className].filter(Boolean).join(' ')} aria-busy="true" aria-live="polite">
    {children}
    <span className="sr-only">{label}</span>
  </section>
}
