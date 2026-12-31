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
  // The output the reviewer is asked for is the one review-run accepts: durationMs 0, measured by the orchestrator.
  assert.match(readFileSync(path.join(run, 'context', 'spec-quality.md'), 'utf8'), /"durationMs": 0, "findings"/);
  // triage and verifier answer the orchestrator and do not write raw/.
  for (const id of ['triage', 'verifier']) assert.match(readFileSync(path.join(run, 'context', `${id}.md`), 'utf8'), /Não grave `raw\/`/);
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

test('review-context --branch depois da primeira rodada revisa só o que mudou desde ela; --full revisa a branch inteira', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  const first = s.round('--branch');
  assert.equal(first.result.status, 0, first.result.stderr);
  assert.match(first.manifest.incrementalNote, /primeira rodada da branch/);
  s.commit('record', dir);
  const reviewed = first.manifest.scope.headCommit;
  s.write('src/more.mjs', 'export const more = 2;\n');
  s.commit('more', 'src/more.mjs');

  const next = s.json('review-context', ['--branch']);
  assert.deepEqual(next.files, ['src/more.mjs']);
  assert.match(next.incrementalNote, new RegExp(`revisão incremental: só o que mudou desde ${reviewed}`));
  const diff = readFileSync(path.join(next.runDir, 'diff.patch'), 'utf8');
  assert.match(diff, /src\/more\.mjs/);
  assert.doesNotMatch(diff, /src\/app\.mjs/);
  assert.match(readFileSync(path.join(next.runDir, 'full.patch'), 'utf8'), /src\/app\.mjs[\s\S]*src\/more\.mjs|src\/more\.mjs[\s\S]*src\/app\.mjs/);
  assert.match(readFileSync(path.join(next.runDir, 'context', 'general.md'), 'utf8'), /revisão incremental/);
  // The scope is still the whole branch's, so the stage goes current as before.
  assert.equal(next.scope.diffHash, s.report(['--stage', 'pr']).current.branch);

  const full = s.json('review-context', ['--branch', '--full']);
  assert.ok(full.files.includes('src/app.mjs') && full.files.includes('src/more.mjs'));
  assert.match(full.incrementalNote, /--full/);
  assert.equal(existsSync(path.join(full.runDir, 'full.patch')), false);
});

test('review-context --branch: sem nada novo desde a última rodada recusa; commit da última rodada fora do histórico revisa a branch inteira', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  assert.equal(s.round('--branch').result.status, 0);
  s.commit('record', dir);
  const nothing = s.cli('review-context', ['--branch']);
  assert.equal(nothing.status, 1);
  assert.match(nothing.stderr, /Nada mudou na branch[\s\S]*--branch --full/);
  // A round whose commit is gone (a rebase) cannot anchor an increment.
  const [name] = s.reviews();
  const record = s.reviewJson(name);
  s.record('002-branch-r2.json', { ...record, sequence: 2, round: 2, scope: { ...record.scope, headCommit: 'f'.repeat(40) } });
  s.commit('stale round', dir);
  const whole = s.json('review-context', ['--branch']);
  assert.match(whole.incrementalNote, /não está no histórico/);
  assert.ok(whole.files.includes('src/app.mjs'));
});

test('review-context --branch: risco que subiu desde a última rodada revisa a branch inteira; touchesReviewer olha a branch inteira', t => {
  const s = setup(t, { risk: 'Low' });
  s.write('.agents/skills/sdd-review/reviewers/extra.md', 'Regra nova.\n');
  s.commit('reviewer', '.agents/skills/sdd-review/reviewers/extra.md');
  assert.equal(s.round('--branch').result.status, 0);
  s.commit('record', dir);
  s.write('src/more.mjs', 'export const more = 2;\n');
  s.commit('more', 'src/more.mjs');
  const incremental = s.json('review-context', ['--branch']);
  assert.deepEqual(incremental.files, ['src/more.mjs']);
  assert.equal(incremental.touchesReviewer, true, 'a branch alterou o revisor num commit anterior');
  s.write(`${dir}/spec.md`, s.read(`${dir}/spec.md`).replace('Risk: Low', 'Risk: High'));
  s.commit('escalate', `${dir}/spec.md`);
  const whole = s.json('review-context', ['--branch']);
  assert.match(whole.incrementalNote, /o risco subiu de low para high/);
  assert.ok(whole.files.includes('.agents/skills/sdd-review/reviewers/extra.md') && whole.files.includes('src/more.mjs'));
});

// ---- the first --branch round of a branch built on another work branch (REQ-049) ---------------
const sha = s => s.git('rev-parse', 'HEAD').trim();
const remoteBranch = (s, name, commit) => s.git('update-ref', `refs/remotes/origin/${name}`, commit);
// Two files imported from another branch, then one of the branch's own.
function stacked(t) {
  const s = setup(t);
  s.write('src/imported1.mjs', 'export const one = 1;\n');
  s.commit('imported 1', 'src/imported1.mjs');
  s.write('src/imported2.mjs', 'export const two = 2;\n');
  s.commit('imported 2', 'src/imported2.mjs');
  const tip = sha(s);
  s.write('src/own.mjs', 'export const own = 3;\n');
  s.commit('own', 'src/own.mjs');
  return { s, tip };
}

test('review-context --branch: a primeira rodada de uma branch empilhada revisa só o que ela acrescentou à outra', t => {
  const { s, tip } = stacked(t);
  remoteBranch(s, 'feat/00031-base', tip);
  const out = s.json('review-context', ['--branch']);
  assert.deepEqual(out.files, ['src/own.mjs']);
  assert.match(out.incrementalNote, new RegExp(`parte de feat/00031-base[\\s\\S]*desde ${tip}`));
  assert.doesNotMatch(readFileSync(path.join(out.runDir, 'diff.patch'), 'utf8'), /imported/);
  assert.match(readFileSync(path.join(out.runDir, 'full.patch'), 'utf8'), /imported1/);
  // The scope is still the whole branch's.
  assert.equal(out.scope.diffHash, s.report(['--stage', 'pr']).current.branch);
  // --full reviews everything, and a branch outside the name pattern is not an origin.
  assert.ok(s.json('review-context', ['--branch', '--full']).files.includes('src/imported1.mjs'));
  s.git('update-ref', '-d', 'refs/remotes/origin/feat/00031-base');
  remoteBranch(s, 'solta', tip);
  const loose = s.json('review-context', ['--branch']);
  assert.ok(loose.files.includes('src/imported1.mjs'));
  assert.match(loose.incrementalNote, /primeira rodada da branch: revisão da branch inteira/);
});

test('review-context --branch: a origem que seguiu adiante conta a partir do ponto em que as branches se separaram', t => {
  const { s, tip } = stacked(t);
  const own = sha(s);
  // The origin moved on after the branch left it: its tip is not an ancestor of HEAD.
  s.git('switch', '-q', '-c', 'lado', tip);
  s.write('src/depois.mjs', 'export const depois = 4;\n');
  s.commit('depois', 'src/depois.mjs');
  remoteBranch(s, 'feat/00031-base', sha(s));
  s.git('switch', '-q', branch);
  assert.equal(sha(s), own);
  const out = s.json('review-context', ['--branch']);
  assert.deepEqual(out.files, ['src/own.mjs']);
  assert.match(out.incrementalNote, new RegExp(`desde ${tip}`));
});

test('review-context --branch: sem candidata, origem que não reduz o diff, descendente e mais de 20 candidatas revisam a branch inteira', t => {
  const { s, tip } = stacked(t);
  const whole = () => s.json('review-context', ['--branch']);
  assert.match(whole().incrementalNote, /^primeira rodada da branch: revisão da branch inteira$/);
  // Another branch off develop, not merged: the diff is the same size, so it is not an origin.
  s.git('switch', '-q', '-c', 'lado-solto', 'origin/develop');
  s.write('src/solto.mjs', 'export const solto = 0;\n');
  s.commit('solto', 'src/solto.mjs');
  remoteBranch(s, 'feat/00031-base', sha(s));
  s.git('switch', '-q', branch);
  const same = whole();
  assert.match(same.incrementalNote, /feat\/00031-base\) não reduz o diff[\s\S]*revisão da branch inteira/);
  assert.ok(same.files.includes('src/imported1.mjs'));
  // A branch built on top of this one holds the head: it is not an origin.
  s.git('switch', '-q', '-c', 'filha');
  s.write('src/filha.mjs', 'export const filha = 5;\n');
  s.commit('filha', 'src/filha.mjs');
  const child = sha(s);
  s.git('switch', '-q', branch);
  remoteBranch(s, 'feat/00031-base', child);
  assert.match(whole().incrementalNote, /nenhuma outra branch de trabalho serve de origem/);
  s.git('update-ref', '-d', 'refs/remotes/origin/feat/00031-base');
  // More candidates than the limit are not measured, nor cut.
  for (let index = 0; index < 41; index += 1) remoteBranch(s, `feat/${10000 + index}-x`, tip);
  const many = whole();
  assert.match(many.incrementalNote, /41 branches de trabalho de outras specs ainda fora de develop, mais que o limite de 40; use --max-candidates N \(até 200\)[\s\S]*revisão da branch inteira/);
  assert.ok(many.files.includes('src/imported1.mjs'));
  // The limit is the caller's to raise.
  const raised = s.json('review-context', ['--branch', '--max-candidates', '41']);
  assert.deepEqual(raised.files, ['src/own.mjs']);
  assert.match(s.json('review-context', ['--branch', '--max-candidates', '40']).incrementalNote, /41 branches[\s\S]*limite de 40/);
});

test('review-context --branch: branch com ponta anterior à develop atual conta como integrada; acima de 200 a revisão é inteira', t => {
  const { s, tip } = stacked(t);
  const old = s.git('rev-parse', 'origin/develop').trim();
  // develop moved on after those branches were merged: their tip is an ancestor of it.
  s.git('switch', '-q', '-c', 'scratch-develop', 'origin/develop');
  s.write('src/depois.mjs', 'export const depois = 1;\n');
  s.commit('develop avançou', 'src/depois.mjs');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', branch);
  s.git('branch', '-q', '-D', 'scratch-develop');
  for (let index = 0; index < 3; index += 1) remoteBranch(s, `feat/${30000 + index}-antiga`, old);
  remoteBranch(s, 'feat/00031-base', tip);
  const out = s.json('review-context', ['--branch']);
  assert.deepEqual(out.files, ['src/own.mjs']);
  assert.match(out.incrementalNote, /3 branches já integradas em develop foram ignoradas/);
  for (let index = 3; index < 201; index += 1) remoteBranch(s, `feat/${30000 + index}-antiga`, old);
  assert.match(s.json('review-context', ['--branch']).incrementalNote, /há 202 branches de trabalho de outras specs para verificar, mais que o teto de 200[\s\S]*revisão da branch inteira/);
});

test('review-context --branch: as branches já integradas em develop ficam de fora e não contam para o limite (REQ-050)', t => {
  const { s, tip } = stacked(t);
  const develop = s.git('rev-parse', 'origin/develop').trim();
  // Merged: their tip is develop's or an ancestor of it.
  for (let index = 0; index < 45; index += 1) remoteBranch(s, `feat/${20000 + index}-feito`, develop);
  remoteBranch(s, 'feat/00031-base', tip);
  const out = s.json('review-context', ['--branch']);
  assert.deepEqual(out.files, ['src/own.mjs']);
  assert.match(out.incrementalNote, /parte de feat\/00031-base[\s\S]*45 branches já integradas em develop foram ignoradas/);
  // Only merged branches: nothing to choose from, and no extra note.
  s.git('update-ref', '-d', 'refs/remotes/origin/feat/00031-base');
  const none = s.json('review-context', ['--branch']);
  assert.match(none.incrementalNote, /^primeira rodada da branch: revisão da branch inteira$/);
  assert.ok(none.files.includes('src/imported1.mjs'));
});

const refused = (s, args) => { const result = s.cli('review-context', args); assert.equal(result.status, 1, args.join(' ')); return result.stderr; };

test('review-context --branch: --max-candidates só aceita inteiro de 1 a 200 e só com --branch e --pr', t => {
  const { s } = stacked(t);
  for (const bad of ['0', '201', 'abc', '1.5', '-1']) {
    assert.match(refused(s, ['--branch', '--max-candidates', bad]), /--max-candidates exige um inteiro de 1 a 200/, bad);
  }
  assert.match(refused(s, ['--branch', '--max-candidates']), /--max-candidates exige um inteiro de 1 a 200/);
  assert.match(refused(s, ['--branch', '--max-candidates', '5', '--max-candidates', '6']), /Opção repetida: --max-candidates/);
  for (const mode of [['--spec'], ['--plan'], ['--tasks'], ['--staged']]) {
    assert.match(refused(s, [...mode, '--max-candidates', '5']), /--max-candidates só vale com --branch e --pr/, mode.join(' '));
  }
  assert.doesNotThrow(() => s.json('review-context', ['--branch', '--max-candidates', '200']));
});

test('review-context --branch: entre várias candidatas escolhe a de menor diff, e o empate vai para o commit mais recente', t => {
  const { s, tip } = stacked(t);
  const first = s.git('rev-parse', 'HEAD~2').trim();
  remoteBranch(s, 'feat/00031-longe', first);
  remoteBranch(s, 'feat/00150-perto', tip);
  const near = s.json('review-context', ['--branch']);
  assert.deepEqual(near.files, ['src/own.mjs']);
  assert.match(near.incrementalNote, /feat\/00150-perto/);
  // Same point, so same files and lines: the tip with the most recent commit wins, in either order.
  const dated = (name, date) => {
    s.git('switch', '-q', '-c', `lado-${name}`, tip);
    s.run('git', ['commit', '-q', '--allow-empty', '-m', name], s.repo, { GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date });
    const commit = sha(s);
    s.git('switch', '-q', branch);
    return commit;
  };
  s.git('update-ref', '-d', 'refs/remotes/origin/feat/00031-longe');
  s.git('update-ref', '-d', 'refs/remotes/origin/feat/00150-perto');
  remoteBranch(s, 'feat/00160-velha', dated('velha', '2020-01-01T00:00:00Z'));
  remoteBranch(s, 'feat/00170-nova', dated('nova', '2030-01-01T00:00:00Z'));
  const tied = s.json('review-context', ['--branch']);
  assert.deepEqual(tied.files, ['src/own.mjs']);
  assert.match(tied.incrementalNote, /parte de feat\/00170-nova/);
  s.git('update-ref', '-d', 'refs/remotes/origin/feat/00170-nova');
  remoteBranch(s, 'feat/00170-nova', dated('nova2', '2010-01-01T00:00:00Z'));
  assert.match(s.json('review-context', ['--branch']).incrementalNote, /parte de feat\/00160-velha/);
});

test('review-context: --max-candidates não vale com --full e, depois da primeira rodada da branch, é anunciado como ignorado', t => {
  const s = setup(t);
  s.write('src/a.mjs', 'export const a = 1;\n');
  s.commit('a', 'src/a.mjs');
  const refused = s.cli('review-context', ['--branch', '--full', '--max-candidates', '5']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /--max-candidates não vale com --full/);
  const { result } = s.round('--branch');
  assert.equal(result.status, 0, result.stderr);
  s.commit('registro', dir);
  s.write('src/a.mjs', 'export const a = 2;\n');
  s.commit('a2', 'src/a.mjs');
  assert.match(s.json('review-context', ['--branch', '--max-candidates', '5']).incrementalNote, /--max-candidates foi ignorado/);
  assert.doesNotMatch(s.json('review-context', ['--branch']).incrementalNote, /ignorado/);
  // A merge of develop sends the round back to the whole branch: the limit is still ignored, and said so.
  s.git('switch', '-q', '-c', 'scratch-develop', 'origin/develop');
  s.write('src/develop.mjs', 'export const d = 1;\n');
  s.commit('develop', 'src/develop.mjs');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', '-');
  s.git('branch', '-q', '-D', 'scratch-develop');
  s.git('merge', '-q', '--no-edit', 'origin/develop');
  const whole = s.json('review-context', ['--branch', '--max-candidates', '5']).incrementalNote;
  assert.match(whole, /revisão da branch inteira[\s\S]*--max-candidates foi ignorado/);
});
