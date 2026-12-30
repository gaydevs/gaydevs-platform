import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { assertCovered, maxParts, partLimit, splitDiff, withoutHunks } from './review-parts.mjs';
import { dir, setup } from './sandbox/review-fixture.mjs';

const section = (file, lines) => [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, `@@ -1,0 +1,${lines.length} @@`, ...lines.map(line => `+${line}`)].join('\n');
const content = parts => parts.flatMap(part => part.patch.split('\n')).filter(line => /^\+(?!\+\+ )/.test(line));

test('splitDiff: o que cabe não é dividido; o que não cabe é dividido entre arquivos, sem perder nenhum', () => {
  const diff = ['a', 'b', 'c'].map(name => section(`src/${name}.mjs`, ['x'.repeat(40)])).join('\n');
  assert.deepEqual(splitDiff(diff, { limit: diff.length }), []);
  const parts = splitDiff(diff, { limit: 260 });
  assert.deepEqual(parts.map(part => [part.number, part.files]), [[1, ['src/a.mjs', 'src/b.mjs']], [2, ['src/c.mjs']]]);
  assert.equal(parts.map(part => part.patch).join('\n'), diff);
  for (const part of parts) assert.ok(part.patch.length <= 260);
});

test('splitDiff: um arquivo maior que a parte é cortado entre linhas, com a numeração certa na continuação', () => {
  const lines = Array.from({ length: 30 }, (_, i) => `linha ${String(i + 1).padStart(2, '0')}`);
  const parts = splitDiff(section('src/grande.mjs', lines), { limit: 200, max: 10 });
  assert.ok(parts.length > 1);
  assert.deepEqual(content(parts), lines.map(line => `+${line}`));
  for (const part of parts.slice(1)) {
    assert.deepEqual(part.files, ['src/grande.mjs']);
    const [, start, first] = /@@ -\d+ \+(\d+) @@ continuação\n\+linha (\d+)/.exec(part.patch);
    assert.equal(Number(start), Number(first));
  }
});

test('splitDiff: continuação de hunk com contexto, remoção e adição, fora da linha 1, numera os dois lados', () => {
  // Each line carries its own old (o) and new (n) number, so every cut can be checked.
  let old = 50;
  let now = 60;
  const body = [];
  for (let i = 0; i < 20; i += 1) {
    body.push(` ctx o${old} n${now}`); old += 1; now += 1;
    body.push(`-rem o${old}`); old += 1;
    body.push(`+add n${now}`); now += 1;
    body.push(`+add n${now}`); now += 1;
  }
  const diff = ['diff --git a/src/m.mjs b/src/m.mjs', '--- a/src/m.mjs', '+++ b/src/m.mjs', `@@ -50,40 +60,60 @@`, ...body].join('\n');
  const parts = splitDiff(diff, { limit: 200, max: 20 });
  assert.ok(parts.length > 2);
  for (const part of parts.slice(1)) {
    const [, before, after, next] = /@@ -(\d+) \+(\d+) @@ continuação\n(.*)/.exec(part.patch);
    const o = /o(\d+)/.exec(next)?.[1];
    const n = /n(\d+)/.exec(next)?.[1];
    if (o) assert.equal(Number(before), Number(o), next);
    if (n) assert.equal(Number(after), Number(n), next);
  }
});

test('splitDiff: conteúdo que imita um cabeçalho não cria arquivo', () => {
  const diff = section('src/a.md', ['diff --git a/x b/x', 'y'.repeat(100)]);
  assert.deepEqual(splitDiff(`${diff}\n${section('src/b.md', ['z'])}`, { limit: 220 }).flatMap(part => part.files), ['src/a.md', 'src/b.md']);
});

test('splitDiff: acima do teto, ou com uma linha maior que a parte, recusa em vez de revisar pela metade', () => {
  const many = Array.from({ length: 6 }, (_, i) => section(`src/${i}.mjs`, ['x'.repeat(100)])).join('\n');
  assert.throws(() => splitDiff(many, { limit: 200 }), new RegExp(`precisaria de 6 partes .*máximo é ${maxParts}`));
  assert.throws(() => splitDiff(section('min.js', ['x'.repeat(500)]), { limit: 200 }), /min\.js tem uma linha maior/);
});

test('assertCovered e withoutHunks apontam o arquivo que ficou de fora e o que veio sem conteúdo', () => {
  assert.doesNotThrow(() => assertCovered(['a'], [{ files: ['a'] }]));
  assert.throws(() => assertCovered(['a', 'b'], [{ files: ['a'] }]), /fora de todas as partes.*: b\./);
  const binary = 'diff --git a/logo.png b/logo.png\nindex 1..2 100644\nBinary files a/logo.png and b/logo.png differ';
  assert.deepEqual(withoutHunks(`${section('a.mjs', ['x'])}\n${binary}`), ['logo.png']);
});

// Two files of 2/3 of a part each: two parts.
function large(s, count = 2) {
  const files = Array.from({ length: count }, (_, i) => `src/grande${i + 1}.txt`);
  for (const file of files) s.write(file, `${file} ${'x'.repeat(90)}\n`.repeat(Math.ceil(partLimit / 1.5 / 110)));
  s.commit('mudança grande', ...files);
  return files;
}
const proposing = ['general', 'bugs', 'acceptance', 'tests', 'security'];
const answer = (manifest, name, findings = []) => writeFileSync(path.join(manifest.runDir, 'raw', `${name}.json`), JSON.stringify({ findings }));

test('rodada dividida: um contexto por revisor e parte, e o registro só sai com todas as partes respondidas', t => {
  const s = setup(t);
  const files = large(s);
  const manifest = s.json('review-context', ['--branch']);
  assert.equal(manifest.parts.length, 2);
  assert.deepEqual([...new Set(manifest.parts.flatMap(part => part.files))].sort(), [...manifest.files].sort());
  const read = name => readFileSync(path.join(manifest.runDir, name), 'utf8');
  for (const part of manifest.parts) {
    assert.ok(read(part.patch).length <= partLimit + 1);
    for (const id of proposing) {
      const text = read(`context/${id}.part${part.number}.md`);
      assert.match(text, new RegExp(`parte ${part.number} de 2`));
      assert.ok(text.includes(part.patch) && text.includes(`raw/${id}.part${part.number}.json`));
    }
  }
  assert.ok(!existsSync(path.join(manifest.runDir, 'context/bugs.md')));
  assert.match(read('context/verifier.md'), /dividida em 2 partes/);

  const found = { severity: 'medium', category: 'bug', title: 'Texto repetido', location: { path: files[1], startLine: 1, endLine: 1 }, quote: `${files[1]} xxx`, evidence: 'Repete.', suggestion: 'Reduzir.', preExisting: false };
  for (const id of proposing) for (const part of manifest.parts) answer(manifest, `${id}.part${part.number}`, id === 'bugs' && part.number === 2 ? [found] : []);
  const meta = findings => writeFileSync(path.join(manifest.runDir, 'meta.json'), JSON.stringify({
    independence: 'isolated', timings: Object.fromEntries(manifest.reviewers.map(id => [id, { durationMs: 9 }])),
    triage: { findings }, verifier: { findings },
  }));
  // A finding of any part is accounted for, like in a whole round.
  meta([]);
  assert.match(s.cli('review-run', ['--run', manifest.runDir]).stderr, /bugs: Texto repetido/);
  meta([{ ...found, reviewer: 'bugs' }]);
  const last = path.join(manifest.runDir, 'raw/security.part2.json');
  rmSync(last);
  assert.match(s.cli('review-run', ['--run', manifest.runDir]).stderr, /security\.part2\.json não encontrado/);
  // The gate is in the recorder too, whoever assembled the round.
  for (const id of proposing) answer(manifest, id);
  s.fill(manifest);
  assert.match(s.cli('review-record', ['--run', manifest.runDir]).stderr, /não foi revisada por inteiro: faltam raw\/security\.part2\.json/);
  assert.deepEqual(s.reviews(), []);

  answer(manifest, 'security.part2');
  const done = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(done.status, 0, done.stderr);
  const round = s.reviewJson('001-branch-r1.json');
  assert.equal(round.findings[0].title, 'Texto repetido');
  assert.match(round.checks.partes, /2 partes/);
  assert.equal(round.reviewers.find(item => item.id === 'bugs').rawFindings, 1);
});

test('rodada acima do teto é recusada, sem pasta de rodada; documentos grandes demais também', t => {
  const s = setup(t);
  const original = s.read(`${dir}/spec.md`);
  s.write(`${dir}/spec.md`, `${original}\n${'texto da spec\n'.repeat(Math.ceil(partLimit / 13))}`);
  const documents = s.cli('review-context', ['--spec']);
  assert.equal(documents.status, 1);
  assert.match(documents.stderr, /documentos somam .* não se dividem/);
  s.write(`${dir}/spec.md`, original);
  large(s, 9);
  const branch = s.cli('review-context', ['--branch']);
  assert.equal(branch.status, 1);
  assert.match(branch.stderr, /precisaria de \d+ partes .*Nada foi revisado/);
  assert.ok(!existsSync(path.join(s.repo, '.tmp/sdd-review')));
});

test('rodada dividida com arquivo renomeado: o nome antigo também está coberto', t => {
  const s = setup(t);
  const text = 'conteúdo estável o bastante para o Git ver a renomeação\n'.repeat(20);
  s.write('src/old name.txt', text);
  s.write('src/ação.txt', text.replaceAll('estável', 'firme'));
  s.commit('old', 'src');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('rm', '-q', '--', 'src/old name.txt', 'src/ação.txt');
  s.write('src/new name.txt', text);
  s.write('src/reação.txt', text.replaceAll('estável', 'firme'));
  s.commit('rename', 'src');
  large(s);
  const manifest = s.json('review-context', ['--branch']);
  const covered = manifest.parts.flatMap(part => part.files);
  for (const file of ['src/old name.txt', 'src/new name.txt', 'src/ação.txt', 'src/reação.txt']) assert.ok(covered.includes(file), file);
});

test('rodada --pr dividida: pr-threads fica inteiro, os de código por parte, e a rodada grava e publica', t => {
  const s = setup(t);
  const text = name => `${name} ${'x'.repeat(90)}\n`.repeat(Math.ceil(partLimit / 1.5 / 110));
  const names = ['src/grande1.txt', 'src/grande2.txt'];
  const files = names.map(name => ({ filename: name, status: 'added', additions: text(name).split('\n').length - 1, deletions: 0,
    patch: `@@ -0,0 +1,${text(name).split('\n').length - 1} @@\n${text(name).trimEnd().split('\n').map(line => `+${line}`).join('\n')}` }));
  s.pull({ files, contents: Object.fromEntries(names.map(name => [name, text(name)])) });
  const manifest = s.json('review-context', ['--pr', '101']);
  assert.equal(manifest.parts.length, 2);
  const has = name => existsSync(path.join(manifest.runDir, 'context', name));
  assert.ok(has('pr-threads.md') && !has('pr-threads.part1.md'));
  for (const part of manifest.parts) assert.ok(has(`bugs.part${part.number}.md`));
  assert.ok(manifest.checks.ci, 'o resumo de CI continua no manifesto');
  assert.match(manifest.checks.partes, /2 partes/);
  for (const id of proposing) for (const part of manifest.parts) answer(manifest, `${id}.part${part.number}`);
  answer(manifest, 'pr-threads');
  writeFileSync(path.join(manifest.runDir, 'meta.json'), JSON.stringify({
    independence: 'isolated', timings: Object.fromEntries(manifest.reviewers.map(id => [id, { durationMs: 9 }])),
    triage: { findings: [] }, verifier: { findings: [] },
  }));
  const done = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(done.status, 0, done.stderr);
  assert.match(s.reviewJson('001-pr-r1.json').checks.partes, /2 partes/);
  const posted = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(posted.status, 0, posted.stderr);
});
