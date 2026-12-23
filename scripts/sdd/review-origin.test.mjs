import './sandbox/guard.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { branchSpec, chooseOrigin, maxCandidates, originCandidates } from './review-origin.mjs';

const candidate = (name, files, lines, extra = {}) => ({ name, files, lines, contains: false, ...extra });

test('review-origin: só o nome tipo/NNNNN-... liga uma branch a uma spec', () => {
  assert.equal(branchSpec('feat/00031-criar-comando'), '00031');
  assert.equal(branchSpec('fix/00184-avisar.membro_x'), '00184');
  for (const name of ['develop', 'main', 'feat/31-curto', 'feat/00031', 'feat/abc-00031-x', 'feat/00031-x/y', '00031-x', '', null, undefined, 12]) assert.equal(branchSpec(name), null, String(name));
});

test('review-origin: as candidatas são as branches de outras specs, sem a própria nem as de nome livre', () => {
  const result = originCandidates(['develop', 'main', 'feat/00031-a', 'feat/00031-b', 'feat/00150-x', 'fix/00184-y', 'hotfix-solto', 'feat/00150-x'], '00184', 'fix/00184-y');
  assert.deepEqual(result.names, ['feat/00031-a', 'feat/00031-b', 'feat/00150-x']);
  assert.deepEqual(originCandidates([], '00184').names, []);
});

test('review-origin: mais de 20 candidatas não se cortam, voltam ao PR inteiro com o motivo', () => {
  const names = Array.from({ length: maxCandidates }, (_, index) => `feat/${String(10000 + index)}-x`);
  assert.equal(originCandidates(names, '00184').names.length, maxCandidates);
  const over = originCandidates([...names, 'feat/20000-x'], '00184');
  assert.equal(over.names, undefined);
  assert.match(over.reason, /mais que o limite de 20/);
  assert.equal(maxCandidates, 20);
});

test('review-origin: escolhe o menor diff, por arquivos e depois por linhas', () => {
  const picked = chooseOrigin({ ownFiles: 132, candidates: [candidate('feat/00031-a', 9, 400), candidate('feat/00150-b', 3, 900), candidate('feat/00120-c', 3, 80)] });
  assert.equal(picked.origin.name, 'feat/00120-c');
  assert.equal(chooseOrigin({ ownFiles: 132, candidates: [candidate('feat/00031-a', 9, 400), candidate('feat/00150-b', 3, 900)] }).origin.name, 'feat/00150-b');
});

test('review-origin: o empate em arquivos e linhas vai para o commit mais recente, e só aí a data é lida', () => {
  const read = [];
  const date = item => { read.push(item.name); return item.date; };
  const tied = chooseOrigin({ ownFiles: 50, date, candidates: [candidate('feat/00031-a', 4, 40, { date: '2026-12-01T10:00:00Z' }), candidate('feat/00150-b', 4, 40, { date: '2026-12-20T10:00:00Z' }), candidate('feat/00120-c', 6, 10, { date: '2026-12-22T10:00:00Z' })] });
  assert.equal(tied.origin.name, 'feat/00150-b');
  assert.deepEqual(read.sort(), ['feat/00031-a', 'feat/00150-b']);
  // Three tied: each date is read once, however many comparisons the sort makes.
  read.length = 0;
  chooseOrigin({ ownFiles: 50, date, candidates: ['a', 'b', 'c', 'd'].map((letter, index) => candidate(`feat/0010${index}-${letter}`, 4, 40, { date: `2026-12-0${index + 1}T00:00:00Z` })) });
  assert.deepEqual([...read].sort(), ['feat/00100-a', 'feat/00101-b', 'feat/00102-c', 'feat/00103-d']);
  read.length = 0;
  chooseOrigin({ ownFiles: 50, date, candidates: [candidate('feat/00031-a', 4, 40), candidate('feat/00150-b', 5, 40)] });
  assert.deepEqual(read, []);
  // Sem data nenhuma, o nome decide: o resultado não depende da ordem de entrada.
  const names = ['feat/00150-b', 'feat/00031-a'].map(name => candidate(name, 4, 40));
  assert.equal(chooseOrigin({ ownFiles: 50, candidates: names }).origin.name, 'feat/00031-a');
  assert.equal(chooseOrigin({ ownFiles: 50, candidates: [...names].reverse() }).origin.name, 'feat/00031-a');
});

test('review-origin: candidata que contém o head ou de diff vazio não é origem', () => {
  const descendant = candidate('feat/00200-filha', 0, 0, { contains: true });
  const empty = candidate('feat/00201-igual', 0, 0);
  assert.match(chooseOrigin({ ownFiles: 10, candidates: [descendant, empty] }).reason, /nenhuma outra branch/);
  assert.equal(chooseOrigin({ ownFiles: 10, candidates: [descendant, empty, candidate('feat/00031-a', 4, 40)] }).origin.name, 'feat/00031-a');
  // Uma descendente com diff não vazio também não vale.
  assert.match(chooseOrigin({ ownFiles: 10, candidates: [candidate('feat/00200-filha', 2, 20, { contains: true })] }).reason, /nenhuma outra branch/);
});

test('review-origin: só vale se o diff tiver menos arquivos que o da branch contra develop', () => {
  assert.equal(chooseOrigin({ ownFiles: 10, candidates: [candidate('feat/00031-a', 9, 1)] }).origin.name, 'feat/00031-a');
  for (const files of [10, 11]) {
    const result = chooseOrigin({ ownFiles: 10, candidates: [candidate('feat/00031-a', files, 1)] });
    assert.equal(result.origin, undefined);
    assert.match(result.reason, /feat\/00031-a.*não reduz o diff/);
  }
  assert.match(chooseOrigin({ ownFiles: 10, candidates: [] }).reason, /nenhuma outra branch/);
});
