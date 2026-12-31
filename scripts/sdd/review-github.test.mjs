// Direct tests of the pure parts of review-github.mjs and of the fixes the first
// /sdd-review --branch dogfood asked for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, appText } from './sandbox/review-fixture.mjs';
import { dataMarker, excludedText, findingMarker, parseMarkers, patchHash, place, summaryMarker, visibleLines } from './review-github.mjs';
import { fingerprint } from './review-core.mjs';

const finding = (changes = {}) => ({
  reviewer: 'bugs', severity: 'medium', category: 'bug', title: 'Título', location: { path: 'src/app.mjs', startLine: 2, endLine: 2 },
  quote: 'export const b = a == 1;', evidence: 'Evidência.', suggestion: 'Sugestão.', preExisting: false, ...changes,
});
const idOf = item => fingerprint({ path: item.location.path, section: item.location.section ?? '', category: item.category, quote: item.quote });

test('parseMarkers: lê o achado do marcador de dados e rejeita o que não bate', () => {
  const item = finding();
  const id = idOf(item);
  const body = `${findingMarker(id)}\n${dataMarker({ ...item, fingerprint: id })}`;
  const parsed = parseMarkers(body);
  assert.equal(parsed.findings.length, 1);
  assert.equal(parsed.findings[0].fingerprint, id);
  assert.equal(parsed.findings[0].finding.quote, item.quote);
  const forged = parseMarkers(body.replace(id, 'b'.repeat(20)));
  assert.equal(forged.findings[0].finding, null, 'impressão digital que não bate com o conteúdo');
});

test('parseMarkers: base64 inválido, JSON com campo faltando e resumo malformado não viram marcador', () => {
  const id = 'a'.repeat(20);
  assert.equal(parseMarkers(`${findingMarker(id)}\n<!-- sdd-review:data !!!não-base64!!! -->`).findings[0]?.finding ?? null, null);
  const partial = Buffer.from(JSON.stringify({ reviewer: 'bugs', title: 'só isso' })).toString('base64url');
  assert.equal(parseMarkers(`${findingMarker(id)}\n<!-- sdd-review:data ${partial} -->`).findings[0]?.finding ?? null, null);
  assert.equal(parseMarkers('<!-- sdd-review:summary {"headSha":"../x","patchHash":"zz"} -->').summary, null);
  assert.equal(parseMarkers('<!-- sdd-review:summary não é json -->').summary, null);
  const good = summaryMarker({ headSha: 'head-1', patchHash: 'a'.repeat(64) });
  assert.deepEqual(parseMarkers(good).summary, { headSha: 'head-1', patchHash: 'a'.repeat(64) });
  assert.deepEqual(parseMarkers(undefined), { findings: [], summary: null });
});

const patch = '@@ -1,3 +1,5 @@\n a\n+b\n+c\n d\n-e\n+f';
const files = [{ filename: 'src/a.mjs', patch }, { filename: 'src/novo.mjs', previous_filename: 'src/velho.mjs', patch: '@@ -1 +1 @@\n-x\n+y' }];
const at = (startLine, endLine, extra = {}) => ({ location: { path: 'src/a.mjs', startLine, endLine, ...extra } });

test('visibleLines: só o lado novo de cada hunk', () => {
  assert.deepEqual([...visibleLines(patch)], [1, 2, 3, 4, 5]);
  assert.deepEqual([...visibleLines(undefined)], []);
});

test('place: linha única, intervalo todo visível, intervalo que cruza linha fora do diff, arquivo e resumo', () => {
  assert.deepEqual(place(at(2, 2), files), { kind: 'line', path: 'src/a.mjs', line: 2 });
  assert.deepEqual(place(at(2, 4), files), { kind: 'line', path: 'src/a.mjs', line: 4, startLine: 2 });
  assert.deepEqual(place(at(3, 9), files), { kind: 'file', path: 'src/a.mjs' }, 'o fim está fora do diff');
  const split = [{ filename: 'src/a.mjs', patch: '@@ -1,1 +1,2 @@\n a\n+b\n@@ -9,1 +10,2 @@\n c\n+d' }];
  assert.deepEqual(place(at(1, 11), split), { kind: 'line', path: 'src/a.mjs', line: 11 }, 'sem startLine quando há um buraco entre os hunks');
  assert.deepEqual(place({ location: { path: 'src/a.mjs', section: 'Intro' } }, files), { kind: 'file', path: 'src/a.mjs' });
  assert.deepEqual(place({ location: { path: 'docs/fora.md', startLine: 1, endLine: 1 } }, files), { kind: 'summary' });
  assert.equal(place({ location: { path: 'src/novo.mjs', startLine: 1, endLine: 1 } }, files).kind, 'line');
});

test('patchHash: ignora reviews/ e a ordem dos arquivos', () => {
  const a = { filename: 'a.mjs', status: 'added', patch: '+1' };
  const b = { filename: 'b.mjs', status: 'added', patch: '+2' };
  const record = { filename: 'specs/00027-x/reviews/001-pr-r1.json', status: 'added', patch: '+{}' };
  assert.equal(patchHash([a, b]), patchHash([b, a, record]));
  assert.notEqual(patchHash([a, b]), patchHash([a]));
  const moved = previous => ({ filename: 'specs/00027-x/reviews/002-decision.json', previous_filename: previous, status: 'renamed' });
  assert.notEqual(patchHash([a, b, moved('src/app.mjs')]), patchHash([a, b]), 'código movido para reviews/ conta');
  assert.equal(patchHash([a, b, moved('specs/00027-x/reviews/003-decision.json')]), patchHash([a, b]));
});

test('reviewThreads: pagina por mais de 100 threads', t => {
  const s = setup(t);
  s.pull();
  s.change(state => {
    state.reviewComments ||= {}; state.threads ||= {};
    state.reviewComments[101] = [];
    state.threads[101] = [];
    for (let index = 1; index <= 101; index += 1) {
      state.reviewComments[101].push({ id: index, user: { login: 'sandbox-bot' }, author_association: 'OWNER', body: `t${index}` });
      state.threads[101].push({ id: `THREAD_${index}`, pull: 101, isResolved: false, path: 'src/app.mjs', line: 1, comments: [index] });
    }
  });
  const result = s.node(`import { pathToFileURL } from 'node:url';
import path from 'node:path';
const m = await import(pathToFileURL(path.join(process.cwd(), 'scripts/sdd/review-github.mjs')).href);
console.log(JSON.stringify(m.reviewThreads(101).map(thread => thread.id)));`);
  assert.equal(result.status, 0, result.stderr);
  const ids = JSON.parse(result.stdout);
  assert.equal(ids.length, 101);
  assert.equal(new Set(ids).size, 101);
});

test('review-pr: marcador aninhado no texto do achado não se remonta no comentário', t => {
  const s = setup(t);
  s.pull({ contents: { 'src/app.mjs': appText } });
  const nested = '<!-<!-- sdd-review:finding cccccccccccccccccccc -->-->';
  const { manifest, result } = s.round('--pr', { findings: [{
    reviewer: 'bugs', severity: 'medium', category: 'bug', title: `Título ${nested}`, location: { path: 'src/app.mjs', startLine: 2, endLine: 2 },
    quote: 'export const b = a == 1;', evidence: `Evidência ${nested}`, suggestion: nested, preExisting: false,
  }] }, ['101']);
  assert.equal(result.status, 0, result.stderr);
  const posted = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(posted.status, 0, posted.stderr);
  const call = s.mutations().find(item => item.endpoint.endsWith('/pulls/101/reviews'));
  const body = call.body.comments[0].body;
  assert.doesNotMatch(body, /<!--\s*sdd-review:finding c{20}/);
  assert.equal([...body.matchAll(/<!--/g)].length, [...body.matchAll(/-->/g)].length);
});

test('excludedText: nomes vindos do PR saem cortados em 200 caracteres e sem controle, separadores de linha nem crase', () => {
  const long = `src/${'a'.repeat(300)}.mjs`;
  const text = excludedText([long, 'x\u2028y\u2029z\u007fw`v\nu']);
  const shown = [...text.matchAll(/`([^`]*)`/g)].map(match => match[1]);
  assert.equal(shown[0].length, 200);
  assert.equal(shown[1], 'x?y?z?w?v?u');
  assert.doesNotMatch(text, /[\u0000-\u001f\u007f\u2028\u2029]/);
  assert.match(excludedText(Array.from({ length: 12 }, (_, i) => `f${i}`)), /e mais 2\.$/);
});
