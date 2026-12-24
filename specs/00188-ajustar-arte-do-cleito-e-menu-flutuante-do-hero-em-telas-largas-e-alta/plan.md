# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/188 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Aplicar a menor alteração necessária para atender a Issue, preservando os contratos existentes.

- `frontend/src/styles/landing.css`: em >= 1024px, `.hero-art` passa a ter `width: min(100%, 1600px)`, com `left: max(0px, (100% - 1600px) / 2 - 120px)` (largura do hero, sem a barra de rolagem, a mesma referência do `.container`): a arte nunca sai da tela pela esquerda, e com 120px de recuo o halo do Cleito (~94,5% da largura da arte) cai na borda do `.container`; em >= 1601px, a imagem ganha `mask-image` horizontal de 80px nas bordas; a borda esquerda começa depois de `clamp(0px, 100cqw - 1600px, 240px)` (o dobro do recuo, com `.hero` como container de `inline-size`), para as faixas escuras dos dois lados ficarem iguais. Em >= 768px, remover o `width: 768px` e a margem fixa de `.hero-art`, para valer a regra mobile (largura toda, `margin-top: -54vw`).
- `frontend/src/styles/global.css`: em >= 1024px, `.account-header` usa `right: calc(max(0px, (100% - 1180px) / 2) + 32px)`. Em `position: fixed`, `100%` é a largura da viewport sem a barra de rolagem, a mesma referência do `.container`. O estado `--scrolled` mantém `right: 0`.
- `frontend/src/sections/Hero.tsx`: `sizes` da arte desktop vira `(min-width: 1600px) 1600px, 100vw`, e o da arte mobile vira `100vw`.

## Validação

- Capturas com Playwright da página inicial em 390, 880 (retrato), 1000, 1280, 1440, 1920, 2560 e 3440px, conferindo a arte inteira e a posição do menu em relação ao `.container`.
- `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` em `frontend/`.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
