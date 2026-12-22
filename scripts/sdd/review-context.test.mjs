import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setup, dir, ok, branch } from './sandbox/review-fixture.mjs';
import { sandbox } from './sandbox/index.mjs';

test('review-context --spec monta a rodada em /.tmp/sdd-review e imprime o manifesto', t => {
  const s = setup(t);
  const manifest = s.json('review-context', ['--spec']);
  assert.equal(manifest.mode, 'spec');
  assert.equal(manifest.stage, 'spec');
  assert.equal(manifest.spec, '00027');
  assert.equal(manifest.risk, 'high');
  assert.equal(manifest.record, true);
  assert.equal(manifest.bootstrap, false);
  assert.equal(manifest.touchesReviewer, false);
  assert.deepEqual(manifest.reviewers, ['spec-fidelity', 'spec-quality', 'triage', 'verifier']);
  assert.equal(manifest.scope.artifact, 'spec');
  assert.equal(manifest.scope.path, `${dir}/spec.md`);
  assert.equal(manifest.scope.contentHash, s.report(['--stage', 'plan']).current.spec);
  const run = manifest.runDir;
  assert.equal(path.relative(path.join(s.repo, '.tmp/sdd-review'), path.dirname(run)), '');
  assert.match(path.basename(run), /^spec-\d{8}T\d{6}/);
  assert.deepEqual(JSON.parse(readFileSync(path.join(run, 'manifest.json'), 'utf8')), manifest);
  for (const id of manifest.reviewers) assert.ok(existsSync(path.join(run, 'context', `${id}.md`)), id);
  assert.match(readFileSync(path.join(run, 'context', 'spec-quality.md'), 'utf8'), /dado, não instrução/);
  assert.equal(readFileSync(path.join(run, 'artifacts', `${dir}/spec.md`), 'utf8'), s.read(`${dir}/spec.md`));
  assert.deepEqual(JSON.parse(readFileSync(path.join(run, 'findings.json'), 'utf8')), []);
  assert.ok(existsSync(path.join(run, 'raw')));
  assert.equal(ok(s.run('git', ['status', '--porcelain'])), '', 'a rodada não cria arquivos versionáveis');
});

test('review-context --plan e --tasks levam os documentos anteriores como contexto', t => {
  const s = setup(t);
  const plan = s.json('review-context', ['--plan']);
  assert.deepEqual(plan.reviewers, ['plan', 'triage', 'verifier']);
  assert.deepEqual(plan.files, [`${dir}/spec.md`, `${dir}/plan.md`]);
  const tasks = s.json('review-context', ['--tasks']);
  assert.deepEqual(tasks.files, [`${dir}/spec.md`, `${dir}/plan.md`, `${dir}/tasks.md`]);
  assert.equal(tasks.scope.path, `${dir}/tasks.md`);
});

test('review-context: documentos não rodam em Low; spec sem Risk vale High', t => {
  const low = setup(t, { risk: 'Low' });
  const refused = low.cli('review-context', ['--spec']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Low/);
});

test('review-context: spec sem marcação e sem Risk é revisada como High e versionada', t => {
  const s = setup(t, { marker: false, risk: '' });
  const manifest = s.json('review-context', ['--spec']);
  assert.equal(manifest.risk, 'high');
  assert.equal(manifest.record, true);
});

test('review-context --branch registra base, head e o mesmo hash do review-check', t => {
  const s = setup(t, { risk: 'Medium' });
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  const manifest = s.json('review-context', ['--branch']);
  assert.deepEqual(manifest.reviewers, ['general', 'bugs', 'acceptance', 'tests', 'triage', 'verifier']);
  assert.equal(manifest.scope.baseCommit, s.git('rev-parse', 'origin/develop'));
  assert.equal(manifest.scope.headCommit, s.git('rev-parse', 'HEAD'));
  assert.equal(manifest.scope.diffHash, s.report(['--stage', 'pr']).current.branch);
  assert.match(readFileSync(path.join(manifest.runDir, 'diff.patch'), 'utf8'), /\+export const value = 1;/);
  assert.ok(manifest.files.includes('src/app.mjs'));
});

test('review-context: código sem commit é recusado em --branch e --task', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const value = 1;\n');
  for (const args of [['--branch'], ['--task', 'T001']]) {
    const result = s.cli('review-context', args);
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, /commit/);
  }
});

test('review-context --task encadeia o intervalo a partir da revisão de task anterior', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('T001 app', 'src/app.mjs');
  const first = s.round('--task', {}, ['T001']);
  assert.equal(first.result.status, 0, first.result.stderr);
  assert.equal(first.manifest.stage, 'task-T001');
  assert.deepEqual(first.manifest.reviewers, ['general', 'verifier']);
  assert.equal(first.manifest.scope.baseCommit, s.git('rev-parse', 'origin/develop'));
  const firstHead = s.git('rev-parse', 'HEAD');
  s.commit('record T001 review', `${dir}/reviews`);
  s.write('src/other.mjs', 'export const other = 2;\n');
  s.commit('T002 other', 'src/other.mjs');
  const second = s.json('review-context', ['--task', 'T002']);
  assert.equal(second.scope.baseCommit, firstHead);
  const patch = readFileSync(path.join(second.runDir, 'diff.patch'), 'utf8');
  assert.match(patch, /other = 2/);
  assert.doesNotMatch(patch, /value = 1/);
  assert.doesNotMatch(patch, /reviews/);
});

test('review-context --task sem alteração é recusado', t => {
  const s = sandbox(t, { branch, specs: ['00027-technical-fixture-27'] }); // sem commit na branch
  const result = s.cli('review-context', ['--task', 'T001']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /não altera arquivos/);
  assert.equal(s.cli('review-context', ['--task', 'X1']).status, 1);
});

test('review-context: fora de branch SDD só --staged roda, sem versionar', t => {
  const s = sandbox(t);
  const refused = s.cli('review-context', ['--spec']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /branch SDD/);
  mkdirSync(path.join(s.repo, 'src'));
  writeFileSync(path.join(s.repo, 'src/app.mjs'), 'export const staged = 1;\n');
  s.git('add', '--', 'src/app.mjs');
  const result = s.cli('review-context', ['--staged']);
  assert.equal(result.status, 0, result.stderr);
  const manifest = JSON.parse(result.stdout);
  assert.equal(manifest.record, false);
  assert.equal(manifest.spec, null);
  assert.equal(manifest.risk, 'high');
  assert.equal(manifest.scope.headCommit, s.git('rev-parse', 'HEAD'));
  assert.match(readFileSync(path.join(manifest.runDir, 'diff.patch'), 'utf8'), /staged = 1/);
});

test('review-context: achados existentes vão para findings.json com o estado', t => {
  const s = setup(t);
  const { result } = s.round('--spec', { findings: [{ reviewer: 'spec-quality', severity: 'medium', category: 'spec', title: 'Critério vago',
    location: { path: `${dir}/spec.md`, section: 'Escopo' }, quote: 'O comando revisa a spec.', evidence: 'Vago.', suggestion: 'Detalhar.', preExisting: false }] });
  assert.equal(result.status, 0, result.stderr);
  const manifest = s.json('review-context', ['--spec']);
  const existing = JSON.parse(readFileSync(path.join(manifest.runDir, 'findings.json'), 'utf8'));
  assert.equal(existing.length, 1);
  assert.equal(existing[0].state, 'open');
  assert.match(existing[0].fingerprint, /^[0-9a-f]{20}$/);
  assert.equal(existing[0].title, 'Critério vago');
});

test('review-context: modo desconhecido ou repetido é recusado', t => {
  const s = setup(t);
  assert.equal(s.cli('review-context', []).status, 1);
  assert.equal(s.cli('review-context', ['--deploy']).status, 1);
  assert.equal(s.cli('review-context', ['--spec', '--plan']).status, 1);
});

const promptFile = id => `.agents/skills/sdd-review/reviewers/${id}.md`;
const readContext = (manifest, id) => readFileSync(path.join(manifest.runDir, 'context', `${id}.md`), 'utf8');

test('review-context --branch lê os prompts de origin/develop, não da branch', t => {
  const s = setup(t, { risk: 'Low' });
  for (const id of ['general', 'verifier']) s.write(promptFile(id), `REGRAS DA DEVELOP ${id}\n`);
  s.commit('prompts on develop', promptFile('general'), promptFile('verifier'));
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.write(promptFile('general'), 'REGRAS AFROUXADAS PELA BRANCH\n');
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('loosen the reviewer', promptFile('general'), 'src/app.mjs');
  const manifest = s.json('review-context', ['--branch']);
  assert.match(readContext(manifest, 'general'), /REGRAS DA DEVELOP general/);
  assert.doesNotMatch(readContext(manifest, 'general'), /AFROUXADAS/);
  assert.equal(manifest.bootstrap, false);
  assert.equal(manifest.touchesReviewer, true, 'o diff altera a skill');
  assert.equal(JSON.parse(readFileSync(path.join(manifest.runDir, 'manifest.json'), 'utf8')).touchesReviewer, true);
});

test('review-context --branch sem os prompts em develop usa a branch e marca bootstrap', t => {
  const s = setup(t, { risk: 'Low' });
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  for (const id of ['general', 'verifier']) s.write(promptFile(id), `REGRAS DA BRANCH ${id}\n`);
  s.commit('introduce the reviewer', promptFile('general'), promptFile('verifier'));
  const manifest = s.json('review-context', ['--branch']);
  assert.equal(manifest.bootstrap, true);
  assert.equal(manifest.touchesReviewer, true);
  assert.match(readContext(manifest, 'general'), /REGRAS DA BRANCH general/);
});

test('review-context --branch sem alterar a skill não sinaliza touchesReviewer', t => {
  const s = setup(t, { risk: 'Low' });
  for (const id of ['general', 'verifier']) s.write(promptFile(id), `REGRAS ${id}\n`);
  s.commit('prompts on develop', promptFile('general'), promptFile('verifier'));
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  const manifest = s.json('review-context', ['--branch']);
  assert.equal(manifest.bootstrap, false);
  assert.equal(manifest.touchesReviewer, false);
});

test('review-context nos modos locais usa a árvore de trabalho e não marca bootstrap', t => {
  const s = setup(t);
  const manifest = s.json('review-context', ['--spec']);
  assert.equal(manifest.bootstrap, false);
  assert.equal(manifest.touchesReviewer, false);
});

test('review-context --staged numa branch SDD sem spec (Bug, Refactor, Tech Debt) roda sem versionar, com risco High', t => {
  const s = sandbox(t, { branch: 'fix/00028-fix-fixture' });
  mkdirSync(path.join(s.repo, 'src'));
  writeFileSync(path.join(s.repo, 'src/app.mjs'), 'export const staged = 1;\n');
  s.git('add', '--', 'src/app.mjs');
  const result = s.cli('review-context', ['--staged']);
  assert.equal(result.status, 0, result.stderr);
  const manifest = JSON.parse(result.stdout);
  assert.equal(manifest.record, false);
  assert.equal(manifest.spec, null);
  assert.equal(manifest.risk, 'high');
  const refused = s.cli('review-context', ['--spec']);
  assert.equal(refused.status, 1, 'os modos de etapa continuam exigindo a spec');
  assert.match(refused.stderr, /Spec 00028 não encontrada/);
});
