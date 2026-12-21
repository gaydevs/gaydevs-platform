# Seções do frontend

Uma **seção** é uma área da plataforma com marca própria (`/gdevs/polls`,
`/gdevs/applicants`, `/gdevs/members`): ícone + wordmark, página inicial com título grande e
páginas internas. Toda seção usa as mesmas peças, em `frontend/src/components/`.

| Peça | Arquivo | Para que serve |
| --- | --- | --- |
| Registro | `sections.ts` | Ícone, wordmark e rótulo do link de cada seção; regra de visibilidade da segunda linha (`sectionNavVisible`). |
| Marca | `SectionBrand.tsx` | Ícone + wordmark. `hero` no título da página inicial; `linked` na segunda linha do header; `wordmark` para sobrescrever em modais (`/gdevs/polls/audit`). |
| Título grande | `SectionHero.tsx` | `h1` da página inicial com a marca em tamanho hero. Ações (ex.: `+` de nova enquete) entram como `children`. |
| Segunda linha do header | `SectionNavBar.tsx` | Barra fixa abaixo do header com a marca linkando para a página inicial da seção. É a navegação de volta: páginas internas não têm botão "voltar". |
| Exigir login | `SectionAuthGate.tsx` | Sem sessão: abre o login por cima do esqueleto (`fallback`). Fechar o login sem entrar volta para a home (`requiredLoginExit` em `App.tsx`). Vale também quando a sessão acaba com a página aberta (outra aba, candidatura confirmada no mesmo navegador, expiração): um 401 faz o `useAuth` conferir a sessão (`onUnauthorized` em `features/auth/api.ts`). Testes em `AppSessionEnd.test.tsx`. |
| Esqueletos | `SectionSkeletons.tsx` | `SectionListSkeleton` (hero real + cards) para a página inicial; `SectionDetailSkeleton` para páginas internas, com a própria tela como `children`; `SkeletonText` (texto), `Shine` (controles) e `SkeletonCards` como blocos. |
| Status | `StatusLabel.tsx` | Linha de status acima do título (card e cabeçalho de detalhe). O tom diz o significado, não a seção: `info` (aguardando, aberta), `positive` (aprovada), `negative` (encerrada, recusada), `warning` (em andamento), `neutral` (sem efeito). As cores ficam em `.status-label--*`. |
| Card de lista | `ListCard.tsx` | Card de enquete e de candidatura: status, título, tempo (`list-card__time`), meta e ações. Abre no clique ou Enter/Espaço; Ctrl/⌘ ou clique do meio abre em nova aba; links dentro do título continuam funcionando. Os cards ficam dentro de `.card-list`. |
| Seleção de gdevs | `MemberPicker.tsx`, `useMemberList.ts` | Cards alfabéticos com iniciais, nome e uma linha secundária opcional (status, tipo...), com esqueleto (`MemberPickerSkeleton`), vazio e links reais. `useMemberList` carrega a lista, atualiza em silêncio a cada 15 s e ao voltar para a aba, e mantém o último resultado se uma atualização falhar. Usado por `/gdevs/members`; as Anotações (#115) adotam o mesmo componente quando forem retomadas. |
| Avatar e card de gdev | `MemberAvatar.tsx`, `MemberCard.tsx` | Círculo com iniciais e card-link com avatar, nome e linha secundária; usáveis fora do `MemberPicker`. Estilo em `member-picker.css`. |
| Linha do tempo | `Timeline.tsx` (+ `TimelineSkeleton`) | Entradas com data, selo colorido (`kind`: família `commit-*`), texto, notas e, com várias linhas, lista. Usada pelo registro da candidatura e pelo histórico do membro; o esqueleto tem marcador cinza opaco. Estilo em `timeline.css`. |
| Registro de alterações | `ChangeHistory.tsx` | O histórico de um registro ("o que mudou, quem, quando e motivo") sobre a `Timeline`, mais recente primeiro, com esqueleto. |
| Tags | `Tag.tsx` | `Tag` (tons `neutral`, `info`, `negative`, `strong`; com `href` vira link) e `TagList` (grupo rotulado sob o título), como as tags da enquete. `.poll-tag` ainda existe na enquete e nas abas de candidaturas e migra para `.tag` depois. |
| Filtros em abas | `FilterTabs.tsx` | Abas em pílula com contagem; aba sem itens some, menos a atual. Usado nas candidaturas (por situação) e nos membros (ativos/inativos, `?status=` no endereço). Estilo em `filter-tabs.css`. |
| Confirmação | `ConfirmDialog.tsx` | Modal padrão antes de uma ação que muda estado (encerrar enquete, ocultar opção, aprovar ou recusar candidatura): marca da seção, o que será feito, cancelar e confirmar. Tom `danger` ou `positive`; se a ação falhar, o erro aparece no próprio modal, que continua aberto. O fechamento (Esc, clique fora, animação) vem de `useDialogClose.ts`, usado também pelos outros modais de enquete. |
| Aviso | `NoticeDialog.tsx` | Mesma casca do `ConfirmDialog`, sem ação a confirmar: explica por que algo não pode (ex.: desativar a si mesmo) e fecha com "Entendi". |
| Link entre áreas | `CrossAreaLink.tsx` + `features/auth/areaAccess.ts` | Botão que leva de um registro a outro (candidatura ↔ membro). `areaAccess.ts` é o único mapa de quem entra em cada área restrita (`canAccessArea`); telas, menu e links o consultam, então um papel novo é uma linha ali. O servidor continua barrando de verdade. |
| Visibilidade do hero | `useSectionBrandVisibility.ts` | Observa o ícone do hero e avisa quando ele sai da tela, para a segunda linha aparecer. |

## Regras

- **Página inicial da seção**: `section-page section-page--landing` + `SectionHero`.
  A segunda linha do header só aparece depois que o hero sai da tela.
- **Página interna**: `section-page` (o espaço do topo já considera a barra) e
  a segunda linha do header sempre visível. Sem hero e sem botão "voltar".
- **Carregamento**: cada tela tem o esqueleto do próprio layout (lista → cards;
  detalhe → o mesmo cabeçalho e o mesmo corpo da tela real). No detalhe, repita
  as tags e classes da tela real e troque cada texto por `SkeletonText` dentro
  da mesma tag: a altura sai igual à do conteúdo, sem medidas fixas. O esqueleto
  também é o fundo do login quando a seção exige sessão.
- **Navegação para páginas** (menu, cards, marca): sempre links reais, com `followInternalLink`, para o clique
  do meio e Ctrl/⌘ abrirem em nova aba. Botões ficam para ações (ex.: sair).
- **Sem permissão** (logado, mas sem acesso): só avisar
  "você não tem permissão para acessar esta área.", sem botão de login.
- Classes CSS genéricas: `.section-page`, `.section-hero`, `.section-brand`, `.status-label`, `.list-card`, `.card-list`
  (`--hero`, `--apply`), `.section-submenu-bar`, `.skeleton*`. Classes com
  prefixo da seção (`poll-*`, `application-*`) são só do conteúdo dela.

## Criar uma seção nova

1. Registre a seção em `sections.ts` (ícone em `frontend/public/`).
2. Na página inicial, use `SectionHero` com `iconRef` e chame
   `useSectionBrandVisibility` repassando `onBrandVisibilityChange`.
3. Em `App.tsx`, inclua a rota em `currentSection` (chave, caminho da página
   inicial e se a rota atual é a inicial). A `SectionNavBar` passa a funcionar.
4. Se exigir login, envolva a página em `SectionAuthGate` com o esqueleto da
   tela atual e abra o login por uma função que defina `requiredLoginExit`.
5. Crie os esqueletos com `SectionListSkeleton` e `SectionDetailSkeleton`.
6. Inclua a página em `frontend/src/routes.ts` (`PlatformPage` e `matchPage`) e em
   `frontend/public/.htaccess`. Só caminhos listados ali, logo abaixo do BASE_URL,
   abrem uma página; qualquer outro mostra "página não encontrada".
