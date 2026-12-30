import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { setup, dir } from './sandbox/review-fixture.mjs';

// Direct calls into review-scope.mjs, loaded from the sandbox copy of the repository
// (its git() runs in the sandbox). The other review tests cover the same module
// through the scripts; these pin each function down on its own.
function call(s, expression) {
  const result = s.node(`import { pathToFileURL } from 'node:url';
import path from 'node:path';
const m = await import(pathToFileURL(path.join(process.cwd(), 'scripts/sdd/review-scope.mjs')).href);
console.log(JSON.stringify(await (${expression})));`);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}
const failure = (s, expression) => {
  const result = s.node(`import { pathToFileURL } from 'node:url';
import path from 'node:path';
const m = await import(pathToFileURL(path.join(process.cwd(), 'scripts/sdd/review-scope.mjs')).href);
${expression};`);
  assert.notEqual(result.status, 0);
  return result.stderr;
};
const round = (stage, headCommit) => ({ schema: 'sdd-review/round@1', stage, scope: { baseCommit: 'x', headCommit, diffHash: 'h' } });
const promptFile = id => `.agents/skills/sdd-review/reviewers/${id}.md`;

test('review-scope: touchesReviewer reconhece os arquivos da skill e os scripts da revisão', t => {
  const s = setup(t);
  assert.equal(call(s, 'm.touchesReviewer(["src/app.mjs", "scripts/sdd/issue.mjs"])'), false);
  for (const file of ['scripts/sdd/review-scope.mjs', 'scripts/sdd/core.mjs', 'scripts/sdd/pr-check.mjs']) assert.equal(call(s, `m.touchesReviewer(["${file}"])`), true, file);
  assert.equal(call(s, `m.touchesReviewer(["src/app.mjs", "${promptFile('general')}"])`), true);
  assert.equal(call(s, 'm.touchesReviewer([".agents/skills/sdd-review/SKILL.md"])'), true);
  assert.equal(call(s, 'm.touchesReviewer([".claude/skills/sdd-review/SKILL.md"])'), true);
  assert.equal(call(s, 'm.touchesReviewer([".agents/skills/outra-skill/SKILL.md"])'), false);
  assert.equal(call(s, 'm.touchesReviewer([])'), false);
});

test('review-scope: developPrompt lê origin/develop e devolve null quando falta', t => {
  const s = setup(t);
  assert.equal(call(s, 'm.developPrompt("general")'), null);
  s.write(promptFile('general'), 'REGRAS DA DEVELOP\n');
  s.commit('prompt on develop', promptFile('general'));
  assert.equal(call(s, 'm.developPrompt("general")'), null, 'o commit só da branch não conta como develop');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  assert.equal(call(s, 'm.developPrompt("general")'), 'REGRAS DA DEVELOP');
  assert.equal(call(s, 'm.developPrompt("bugs")'), null);
});

test('review-scope: uncommittedFiles lista o que falta commitar e ignora reviews/', t => {
  const s = setup(t);
  assert.deepEqual(call(s, 'm.uncommittedFiles()'), []);
  s.write('src/tracked.mjs', 'export const a = 1;\n');
  s.commit('tracked', 'src/tracked.mjs');
  s.write('src/tracked.mjs', 'export const a = 2;\n');
  s.write('src/new file.mjs', 'export const b = 1;\n');
  s.write(`${dir}/reviews/001-spec-r1.json`, '{}');
  assert.deepEqual(call(s, 'm.uncommittedFiles().sort()'), ['src/new file.mjs', 'src/tracked.mjs']);
});

test('review-scope: uncommittedFiles segue a renomeação preparada para o commit', t => {
  const s = setup(t);
  s.write('src/old.mjs', 'export const stable = "conteúdo estável o bastante para o Git ver a renomeação";\n');
  s.commit('old', 'src/old.mjs');
  s.git('rm', '--', 'src/old.mjs');
  s.write('src/renamed.mjs', 'export const stable = "conteúdo estável o bastante para o Git ver a renomeação";\n');
  s.git('add', '--', 'src/renamed.mjs');
  assert.deepEqual(call(s, 'm.uncommittedFiles()'), ['src/renamed.mjs']);
});

test('review-scope: assertCommitted recusa com a lista e aceita só reviews/ pendente', t => {
  const s = setup(t);
  s.write(`${dir}/reviews/001-spec-r1.json`, '{}');
  assert.equal(call(s, '(m.assertCommitted(), "ok")'), 'ok');
  s.write('src/app.mjs', 'export const value = 1;\n');
  assert.match(failure(s, 'm.assertCommitted()'), /alterações sem commit \(src\/app\.mjs\)/);
});

test('review-scope: branchFiles e taskDiff cobrem a branch e deixam reviews/ de fora', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.write(`${dir}/reviews/001-spec-r1.json`, '{"registro": "da rodada"}');
  s.commit('app and record', 'src/app.mjs', `${dir}/reviews`);
  const files = call(s, 'm.branchFiles()');
  assert.ok(files.includes('src/app.mjs'));
  assert.ok(files.includes(`${dir}/spec.md`), 'os artefatos da spec alterados pela branch contam');
  assert.equal(files.some(file => file.includes('/reviews/')), false);
  const base = s.git('rev-parse', 'origin/develop');
  const diff = call(s, `m.taskDiff(${JSON.stringify(base)})`);
  assert.match(diff, /export const value = 1/);
  assert.doesNotMatch(diff, /da rodada/);
});

test('review-scope: taskDiff mostra o que a branch fez, inclusive o que ela desfez, e nomes com acento', t => {
  const s = setup(t);
  s.write('src/a.mjs', 'export const a = 1;\n');
  s.commit('add a', 'src/a.mjs');
  const base = s.git('rev-parse', 'origin/develop');
  s.write('src/ação.mjs', 'export const b = 1;\n');
  s.commit('add b with accent', 'src/ação.mjs');
  s.git('rm', '-q', '--', 'src/a.mjs');
  s.git('commit', '-q', '-m', 'remove a');
  const diff = call(s, `m.taskDiff(${JSON.stringify(base)})`);
  assert.match(diff, /export const a = 1/, 'o que foi adicionado e depois removido aparece nos patches dos commits');
  assert.match(diff, /export const b = 1/);
  assert.match(diff, /a(ç|\\303\\247)(ã|\\303\\243)o\.mjs/, 'o arquivo com acento está no diff');
});

test('review-scope: spec sem marcação com Risk: N/A é isenta e não lança', t => {
  const s = setup(t, { marker: false, risk: 'N/A' });
  const target = call(s, 'm.reviewTarget({ required: true })');
  assert.equal(target.marked, false);
});

test('review-scope: taskDiff vazio quando nada mudou desde a base', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  const head = s.git('rev-parse', 'HEAD');
  assert.equal(call(s, `m.taskDiff(${JSON.stringify(head)})`), '');
  const scope = call(s, `m.taskScope(${JSON.stringify(head)})`);
  assert.deepEqual(Object.keys(scope.scope), ['baseCommit', 'headCommit', 'diffHash']);
  assert.equal(scope.scope.baseCommit, head);
  assert.equal(scope.diff, '');
});

test('review-scope: taskDiff traz o texto novo de spec, plan e tasks, mas não a task marcada como feita', t => {
  const s = setup(t);
  const head = s.git('rev-parse', 'HEAD').trim();
  // Only the checkbox: administrative, nothing to review.
  s.write(`${dir}/tasks.md`, '# Tasks\n\n- [x] T001 Criar o app.\n- [ ] T002 Ajustar o app.\n');
  s.commit('marca T001', `${dir}/tasks.md`);
  assert.equal(call(s, `m.taskDiff(${JSON.stringify(head)})`), '');
  // New text in tasks.md: it enters the task review, with the checkbox in the same diff.
  s.write(`${dir}/tasks.md`, '# Tasks\n\n- [x] T001 Criar o app.\n- [ ] T002 Ajustar o app.\n- [ ] T003 Documentar.\n');
  s.commit('T003', `${dir}/tasks.md`);
  const diff = call(s, `m.taskDiff(${JSON.stringify(head)})`);
  assert.match(diff, /^\+- \[ \] T003 Documentar\.$/m);
  // With code in the same range, both come in, code first.
  s.write('src/doc.mjs', 'export const doc = 1;\n');
  s.commit('doc', 'src/doc.mjs');
  const mixed = call(s, `m.taskDiff(${JSON.stringify(head)})`);
  assert.ok(mixed.indexOf('src/doc.mjs') < mixed.indexOf('T003 Documentar'));
  // The spec of another Issue that arrives by a merge of develop is not this task's.
  const tip = s.git('rev-parse', 'HEAD').trim();
  s.git('switch', '-q', '-c', 'scratch-develop', 'origin/develop');
  s.write('specs/00040-outra/spec.md', '# 00040 — Outra\n\nTexto de outra Issue.\n');
  s.commit('outra spec', 'specs/00040-outra');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', '-');
  s.git('branch', '-q', '-D', 'scratch-develop');
  s.git('merge', '-q', '--no-edit', 'origin/develop');
  assert.doesNotMatch(call(s, `m.taskDiff(${JSON.stringify(tip)})`), /00040-outra/);
  assert.doesNotMatch(call(s, `m.taskDiff(${JSON.stringify(head)})`), /00040-outra/);
  // develop brings new text into this spec's own plan.md; after the merge the branch only marks a
  // task in it: the document counts per own commit, so neither develop's text nor the mark enter.
  const merged = s.git('rev-parse', 'HEAD').trim();
  // develop already has this branch's commits (an earlier PR of the same Issue) and edits plan.md.
  s.git('switch', '-q', '-c', 'scratch-develop', 'HEAD');
  s.write(`${dir}/plan.md`, '# Plano\n\nTexto vindo da develop.\n\n- [ ] P1 Passo.\n');
  s.commit('plan na develop', `${dir}/plan.md`);
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', '-');
  s.git('branch', '-q', '-D', 'scratch-develop');
  const before = merged;
  s.git('merge', '-q', '--no-ff', '--no-edit', 'origin/develop');
  s.write(`${dir}/plan.md`, s.read(`${dir}/plan.md`).replace('- [ ] P1', '- [x] P1'));
  s.commit('marca P1', `${dir}/plan.md`);
  s.write(`${dir}/tasks.md`, s.read(`${dir}/tasks.md`).replace('- [ ] T002', '- [x] T002'));
  s.commit('marca T002', `${dir}/tasks.md`);
  const afterMerge = call(s, `m.taskDiff(${JSON.stringify(before)})`);
  assert.doesNotMatch(afterMerge, /Texto vindo da develop/);
  assert.doesNotMatch(afterMerge, /tasks\.md/);
  // A path git would quote (accent) still enters, with core.quotePath on.
  const quoted = 'specs/00027-ação/spec.md';
  s.write(quoted, '# Spec\n\nTexto da ação.\n');
  s.commit('spec com acento', quoted);
  s.git('config', 'core.quotePath', 'true');
  assert.match(call(s, `m.taskDiff(${JSON.stringify(before)})`), /Texto da ação/);
});

test('review-scope: o diff da task não depende da configuração git de quem roda', t => {
  const s = setup(t);
  const head = s.git('rev-parse', 'HEAD').trim();
  s.write('src/app.mjs', 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\nexport const d = 4;\nexport const e = 5;\n');
  s.commit('app', 'src/app.mjs');
  s.write('src/app.mjs', 'export const a = 1;\nexport const b = 20;\nexport const c = 3;\nexport const d = 40;\nexport const e = 5;\n');
  s.write(`${dir}/tasks.md`, '# Tasks\n\n- [ ] T001 Criar o app.\n- [ ] T002 Ajustar o app.\n- [ ] T003 Novo.\n');
  s.commit('app 2', 'src/app.mjs', `${dir}/tasks.md`);
  s.write('src/z.mjs', 'export const z = 1;\n');
  s.write('src/app.mjs', 'export const a = 2;\n');
  s.commit('z', 'src/z.mjs', 'src/app.mjs');
  const before = call(s, `m.taskDiff(${JSON.stringify(head)})`);
  s.write('.git-order', 'src/z.mjs\nsrc/app.mjs\n');
  for (const [key, value] of [['core.abbrev', '12'], ['diff.context', '1'], ['diff.algorithm', 'histogram'], ['diff.interHunkContext', '5'], ['diff.renames', 'copies'], ['diff.noprefix', 'true'], ['diff.mnemonicPrefix', 'true'], ['log.showSignature', 'false'], ['diff.orderFile', path.join(s.repo, '.git-order')]]) {
    s.git('config', key, value);
  }
  assert.equal(call(s, `m.taskDiff(${JSON.stringify(head)})`), before);
});

test('review-scope: taskBase parte da revisão de task anterior ou de origin/develop', t => {
  const s = setup(t);
  const develop = s.git('rev-parse', 'origin/develop');
  s.write('src/a.mjs', 'export const a = 1;\n');
  s.commit('a', 'src/a.mjs');
  const first = s.git('rev-parse', 'HEAD');
  s.write('src/b.mjs', 'export const b = 1;\n');
  s.commit('b', 'src/b.mjs');
  const taskBase = records => call(s, `m.taskBase(${JSON.stringify(records)})`);
  assert.equal(taskBase([]), develop, 'sem revisão de task, a base é origin/develop');
  assert.equal(taskBase([round('spec', first)]), develop, 'rodadas de documento não contam');
  assert.equal(taskBase([round('task-T001', first)]), first);
  assert.equal(taskBase([round('task-T001', develop), round('task-T002', first)]), first, 'vale a última revisão de task');
  assert.equal(taskBase([round('task-T001', 'a'.repeat(40))]), develop, 'commit que deixou de ser ancestral volta a origin/develop');
});

test('review-scope: uncoveredTaskChanges só acusa código novo desde a última revisão de task', t => {
  const s = setup(t);
  s.write('src/a.mjs', 'export const a = 1;\n');
  s.commit('a', 'src/a.mjs');
  const uncovered = records => call(s, `m.uncoveredTaskChanges(${JSON.stringify(records)})`);
  assert.equal(uncovered([]), true);
  assert.equal(uncovered([round('task-T001', s.git('rev-parse', 'HEAD'))]), false);
  s.write('src/b.mjs', 'export const b = 1;\n');
  s.commit('b', 'src/b.mjs');
  assert.equal(uncovered([round('task-T001', s.git('rev-parse', 'HEAD~1'))]), true);
});

test('review-scope: stagedScope usa o diff do índice, não o da árvore de trabalho', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const staged = 1;\n');
  s.git('add', '--', 'src/app.mjs');
  s.write('src/app.mjs', 'export const staged = 1;\nexport const solto = 2;\n');
  const { scope, diff } = call(s, 'm.stagedScope()');
  assert.match(diff, /staged = 1/);
  assert.doesNotMatch(diff, /solto/);
  assert.deepEqual(Object.keys(scope), ['headCommit', 'diffHash']);
  assert.equal(scope.headCommit, s.git('rev-parse', 'HEAD'));
});

test('review-scope: reviewedContent lê o commit revisado, não a árvore de trabalho', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const committed = 1;\n');
  s.commit('app', 'src/app.mjs');
  const head = s.git('rev-parse', 'HEAD');
  s.write('src/app.mjs', 'export const worktree = 2;\n');
  const scope = JSON.stringify({ headCommit: head });
  assert.match(call(s, `m.reviewedContent('branch', ${scope}, 'src/app.mjs')`), /committed/);
  assert.equal(call(s, `m.reviewedContent('branch', ${scope}, 'src/nao-existe.mjs')`), null);
  assert.match(call(s, `m.reviewedContent('spec', ${scope}, '${dir}/spec.md')`), /./, 'documentos vêm da árvore de trabalho');
  assert.equal(call(s, `m.reviewedContent('spec', ${scope}, '${dir}/nada.md')`), null);
});

test('review-scope: branchFiles traz o nome literal com acento e as duas pontas de um arquivo renomeado', t => {
  const s = setup(t);
  const text = 'export const stable = "conteúdo estável o bastante para o Git ver a renomeação";\n';
  s.write(promptFile('general'), text);
  s.commit('prompt', promptFile('general'));
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('rm', '-q', '--', promptFile('general'));
  s.write('docs/general.md', text);
  s.write('src/ação.mjs', 'export const a = 1;\n');
  s.commit('move the prompt away', 'docs', 'src');
  const files = call(s, 'm.branchFiles()');
  for (const file of [promptFile('general'), 'docs/general.md', 'src/ação.mjs']) assert.ok(files.includes(file), file);
  assert.equal(s.json('review-context', ['--branch']).touchesReviewer, true);
});

test('review-scope: incrementDiff com a lista de arquivos fica só neles (origem em outra branch de trabalho, REQ-049)', t => {
  const s = setup(t);
  s.write('src/own.mjs', 'export const own = 1;\n');
  s.commit('own', 'src/own.mjs');
  const base = s.git('rev-parse', 'HEAD').trim();
  s.write('src/own.mjs', 'export const own = 2;\n');
  s.write('src/alheio.mjs', 'export const alheio = 9;\n');
  s.commit('mais', 'src/own.mjs', 'src/alheio.mjs');
  const all = call(s, `m.incrementDiff(${JSON.stringify(base)})`);
  assert.match(all, /src\/own\.mjs/);
  assert.match(all, /src\/alheio\.mjs/);
  const only = call(s, `m.incrementDiff(${JSON.stringify(base)}, ['src/own.mjs'])`);
  assert.match(only, /src\/own\.mjs/);
  assert.doesNotMatch(only, /alheio/);
});

// develop gets a commit of its own and the branch merges it with a merge commit.
function mergeDevelop(s) {
  s.git('switch', '-q', '-c', 'scratch-develop', 'origin/develop');
  s.write('src/dev.mjs', 'export const dev = 1;\n');
  s.commit('develop', 'src/dev.mjs');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', '-');
  s.git('branch', '-q', '-D', 'scratch-develop');
  s.git('merge', '-q', '--no-ff', '--no-edit', 'origin/develop');
}

test('review-scope: merge de develop não entra na revisão de task e, sozinho, não deixa código sem revisão', t => {
  const s = setup(t);
  s.write('src/a.mjs', 'export const a = 1;\n');
  s.commit('a', 'src/a.mjs');
  const reviewed = s.git('rev-parse', 'HEAD');
  mergeDevelop(s);
  const records = [round('task-T001', reviewed)];
  assert.equal(call(s, `m.uncoveredTaskChanges(${JSON.stringify(records)})`), false);
  const whole = call(s, `m.taskDiff(${JSON.stringify(s.git('merge-base', 'origin/develop~1', 'HEAD'))})`);
  assert.match(whole, /src\/a\.mjs/);
  assert.doesNotMatch(whole, /src\/dev\.mjs/);
});

test('review-scope: branchIncrement volta à branch inteira quando há merge desde a última rodada', t => {
  const s = setup(t);
  s.write('src/a.mjs', 'export const a = 1;\n');
  s.commit('a', 'src/a.mjs');
  const records = [{ ...round('branch', s.git('rev-parse', 'HEAD')), risk: 'high' }];
  assert.deepEqual(call(s, `m.branchIncrement(${JSON.stringify(records)}, 'high')`), { base: s.git('rev-parse', 'HEAD') });
  mergeDevelop(s);
  assert.match(call(s, `m.branchIncrement(${JSON.stringify(records)}, 'high')`).reason, /há merge na branch/);
});
