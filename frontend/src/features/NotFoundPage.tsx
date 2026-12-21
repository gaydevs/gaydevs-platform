import { NotFound } from '../components/NotFound'

/** Any path that is not a platform page (routes.ts): say so and offer the way home. */
export function NotFoundPage({ home, onNavigate }: { home: string; onNavigate: (path: string) => void }) {
  return <NotFound titleId="not-found-title" title="página não encontrada" href={home} linkLabel="ir para o início" onNavigate={onNavigate} />
}
