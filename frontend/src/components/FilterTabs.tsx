export interface FilterTab<K extends string> {
  key: K
  label: string
  /** Quantos itens a aba tem. Aba sem itens some, a não ser que seja a atual. */
  count?: number
}

interface FilterTabsProps<K extends string> {
  tabs: FilterTab<K>[]
  current: K
  onSelect: (key: K) => void
  /** Descreve o grupo para leitores de tela ("candidaturas por situação"). */
  label: string
  /** Id do painel que as abas controlam. */
  panelId: string
}

/** Filtros em abas, no estilo das tags (candidaturas por situação, membros ativos/inativos). Estilo em filter-tabs.css. */
export function FilterTabs<K extends string>({ tabs, current, onSelect, label, panelId }: FilterTabsProps<K>) {
  const visible = tabs.filter(tab => tab.key === current || (tab.count ?? 0) > 0)
  return <div className="filter-tabs" role="tablist" aria-label={label}>{visible.map(tab => <button
    key={tab.key} type="button" role="tab" aria-selected={tab.key === current} aria-controls={panelId}
    className={`tag filter-tab${tab.key === current ? ' filter-tab--active' : ''}`} onClick={() => onSelect(tab.key)}>
    {tab.label} <span className="filter-tab__count">{tab.count ?? 0}</span>
  </button>)}</div>
}
