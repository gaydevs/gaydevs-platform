# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/147 · Plano: [plan.md](plan.md)

- [x] T001 Implementar: Atualizar Guzzle no develop pelo advisory GHSA-jxpx-53gf-mvvw. `guzzlehttp/guzzle` 8.7.0 → 8.8.1 e `guzzlehttp/psr7` 3.6.1 → 3.7.0, só no `backend/composer.lock`; os demais pacotes mantêm o bloco do lock de `develop`.
- [x] T002 Validar a mudança com os testes/verificações relevantes. `composer validate` e `composer audit` sem advisories; `composer install` a partir do lock sem mudanças; Pint OK; suíte do backend local (SQLite): 161 passaram, 2 ignorados e 7 falhas só nos testes de GeoIP, que dependem das bases MaxMind locais e falham igual sem esta mudança. A CI valida MySQL e o check agregado.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.
