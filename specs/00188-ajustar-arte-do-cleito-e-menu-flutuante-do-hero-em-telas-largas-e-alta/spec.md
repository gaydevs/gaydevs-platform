# 00188 — Ajustar arte do Cleito e menu flutuante do hero em telas largas e altas

Issue: https://github.com/gaydevs/gaydevs-platform/issues/188
Estado: fast-track Low Risk aprovado para implementação.
SDD review: v1
Risk: Low
Fast-track risk: Low

## Objetivo

Ajustar arte do Cleito e menu flutuante do hero em telas largas e altas.

## Escopo

Seguir estritamente a Issue, sem ampliar o escopo. Só CSS do hero e do menu flutuante e o `sizes` das imagens do hero.

- Desktop (>= 1024px): a arte desktop (16:9) nunca é mais larga que 1600px, a largura em que ela cobre os 900px de altura máxima do hero sem corte vertical. Acima disso ela recua progressivamente até 120px para a esquerda do centro, e o halo do Cleito encosta na borda direita do `.container`. As bordas laterais se fundem ao fundo do hero com o mesmo degradê de 80px, e as faixas escuras dos dois lados ficam com a mesma largura (a borda esquerda esconde o dobro do recuo, que é só fundo vazio).
- Desktop (>= 1024px): o menu flutuante fica alinhado à borda direita do conteúdo do `.container` (1180px, padding 32px).
- Tablet (768–1023px): a arte mobile ocupa a largura toda da tela, como no mobile, em vez de travar em 768px.
- Mobile (< 768px): sem mudança.

## Critérios de aceite

- Em 1280, 1440, 1920, 2560 e 3440px de largura, o Cleito aparece inteiro (cabeça, headphones e pés), sem corte vertical da arte.
- Acima de 1600px, a arte não tem borda lateral dura e, a partir de 1840px, o halo do Cleito fica alinhado à borda direita do `.container` (tolerância de alguns px), sem encostar no texto do hero.
- Em desktop, a borda direita do menu flutuante coincide com a borda direita do conteúdo do `.container`; com rolagem, o header continua ocupando a largura toda.
- Entre 768 e 1023px, a arte ocupa a largura toda, sem borda lateral dura, e não é mais estreita que o texto das seções abaixo.
- Mobile (< 768px) não muda.
- O risco permanece no nível registrado ou é escalado antes de continuar.

## Aprovação

Fast-track aprovado por um gdev antes da implementação.
