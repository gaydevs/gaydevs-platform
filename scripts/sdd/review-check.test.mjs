import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, dir, specText, ok, ranReviewers } from './sandbox/review-fixture.mjs';

const roundFor = (sequence, stage, scope) => ({
  schema: 'sdd-review/round@1', sequence, stage, round: 1, createdAt: '2026-12-19T12:00:00Z', risk: 'high', scope,
  reviewers: ranReviewers(stage),
  independence: 'isolated', bootstrap: false, touchesReviewer: false, checks: {}, findings: [], verifications: [], dropped: [],
});
const waiverFor = (sequence, stage, kind, coversScope) => ({
  schema: 'sdd-review/waiver@1', sequence, createdAt: '2026-12-19T12:00:00Z', stage, kind, coversScope,
  gdev: 'luvittor', humanApproved: true, reason: 'Decisão registrada no teste.',
});

test('review-check: spec sem marcação fica isenta', t => {
  const s = setup(t, { marker: false });
  assert.match(ok(s.check(['--stage', 'implement'])), /isenta/);
  assert.equal(s.report().exempt, true);
});

// The base branch loses the fixture's spec folder: the spec is then new work (REQ-053).
function specNewOnBase(s) {
  s.git('switch', '-q', '-c', 'scratch-base', 'origin/develop');
  s.git('rm', '-rq', '--', dir);
  s.git('commit', '-q', '-m', 'base without the spec');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', '-');
  s.git('branch', '-q', '-D', 'scratch-base');
}

test('review-check: spec nova sem a marcação bloqueia, em vez de isenta (REQ-053)', t => {
  const s = setup(t, { marker: false });
  specNewOnBase(s);
  const result = s.check(['--stage', 'implement']);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout, /spec nova sem a marcação SDD review: v1/);
  assert.doesNotMatch(result.stdout, /isenta/);
});

test('review-check: a dispensa de um gdev libera a spec nova sem a marcação e fica anunciada (REQ-053)', t => {
  const s = setup(t, { marker: false });
  specNewOnBase(s);
  s.record('001-waiver.json', waiverFor(1, 'all', 'bypass', 'all'));
  const report = s.report(['--stage', 'implement']);
  assert.equal(report.status, 0, JSON.stringify(report));
  assert.deepEqual(report.blocking, []);
  assert.match(report.warnings.join('\n'), /dispensada por luvittor/);
  assert.match(report.warnings.join('\n'), /dispensado: spec: spec nova sem a marcação/);
});

test('review-check: spec nova marcada e sem a linha Risk vale High (REQ-053, REQ-035)', t => {
  const s = setup(t, { risk: '' });
  specNewOnBase(s);
  const report = s.report(['--stage', 'plan']);
  assert.equal(report.risk, 'high');
  assert.doesNotMatch(JSON.stringify(report.blocking), /spec nova sem a marcação/);
});

test('review-check: spec antiga sem a marcação, com outro slug na base, continua isenta (REQ-053)', t => {
  const s = setup(t, { marker: false });
  // The base keeps the spec under an older folder name: the ID is what identifies it.
  s.git('switch', '-q', '-c', 'scratch-base', 'origin/develop');
  s.git('rm', '-rq', '--', dir);
  s.write('specs/00027-nome-antigo-da-pasta/spec.md', specText({ marker: false }));
  s.commit('base with an older slug', 'specs/00027-nome-antigo-da-pasta/spec.md');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', '-');
  s.git('branch', '-q', '-D', 'scratch-base');
  assert.match(ok(s.check(['--stage', 'implement'])), /isenta/);
});

test('review-check: spec nova com a marcação não cai no REQ-053', t => {
  const s = setup(t);
  specNewOnBase(s);
  assert.doesNotMatch(s.check(['--stage', 'spec']).stdout, /spec nova sem a marcação/);
});

test('review-check: High sem revisões bloqueia com código 2 e lista as faltantes', t => {
  const s = setup(t);
  const result = s.check(['--stage', 'tasks']);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout, /spec: revisão faltante/);
  assert.match(result.stdout, /plan: revisão faltante/);
  assert.doesNotMatch(result.stdout, /tasks: revisão faltante/);
});

test('review-check: rodadas com o escopo atual liberam a etapa', t => {
  const s = setup(t);
  const { current } = s.report(['--stage', 'implement']);
  s.record('001-spec-r1.json', roundFor(1, 'spec', { artifact: 'spec', path: `${dir}/spec.md`, contentHash: current.spec }));
  s.record('002-plan-r1.json', roundFor(2, 'plan', { artifact: 'plan', path: `${dir}/plan.md`, contentHash: current.plan }));
  s.record('003-tasks-r1.json', roundFor(3, 'tasks', { artifact: 'tasks', path: `${dir}/tasks.md`, contentHash: current.tasks }));
  const report = s.report(['--stage', 'implement']);
  assert.equal(report.status, 0);
  assert.deepEqual(report.stages, { spec: 'ok', plan: 'ok', tasks: 'ok' });
});

test('review-check: mudar só Estado: não vence; mudar o corpo vence com aviso', t => {
  const s = setup(t);
  const { current } = s.report(['--stage', 'plan']);
  s.record('001-spec-r1.json', roundFor(1, 'spec', { artifact: 'spec', path: `${dir}/spec.md`, contentHash: current.spec }));
  s.write(`${dir}/spec.md`, specText({ estado: 'Estado: spec aprovada.' }));
  assert.deepEqual(s.report(['--stage', 'plan']).stages, { spec: 'ok' });
  s.write(`${dir}/spec.md`, specText({ body: 'O comando revisa outra coisa.' }));
  const report = s.report(['--stage', 'plan']);
  assert.equal(report.status, 0);
  assert.deepEqual(report.stages, { spec: 'stale' });
  assert.deepEqual(report.warnings, ['spec: revisão vencida']);
});

test('review-check: revisão da branch vence com código novo, mas não com registros de revisão', t => {
  const s = setup(t, { risk: 'Low' });
  assert.match(s.check(['--stage', 'pr']).stdout, /branch: revisão faltante/);
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('code', 'src/app.mjs');
  const { current } = s.report(['--stage', 'pr']);
  s.record('001-branch-r1.json', roundFor(1, 'branch', { baseCommit: 'base', headCommit: 'head', diffHash: current.branch }));
  s.commit('record review', `${dir}/reviews`);
  assert.deepEqual(s.report(['--stage', 'pr']).stages, { branch: 'ok' });
  s.write('src/app.mjs', 'export const value = 2;\n');
  s.commit('more code', 'src/app.mjs');
  assert.deepEqual(s.report(['--stage', 'pr']).stages, { branch: 'stale' });
});

test('review-check: caixa de task, Estado: e aprovação não vencem a revisão da branch; texto da spec vence', t => {
  const s = setup(t, { risk: 'Low' });
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('code', 'src/app.mjs');
  const { current } = s.report(['--stage', 'pr']);
  s.record('001-branch-r1.json', roundFor(1, 'branch', { baseCommit: 'base', headCommit: 'head', diffHash: current.branch }));
  s.commit('record review', `${dir}/reviews`);
  s.write(`${dir}/tasks.md`, '# Tasks\n\n- [x] T001 Criar o app.\n- [ ] T002 Ajustar o app.\n');
  s.write(`${dir}/spec.md`, specText({ risk: 'Low', estado: 'Estado: implementada.' }).replace('Pendente.', 'Aprovada por luvittor em 2026-12-19.'));
  s.commit('admin edits', `${dir}/tasks.md`, `${dir}/spec.md`);
  assert.deepEqual(s.report(['--stage', 'pr']).stages, { branch: 'ok' });
  s.write(`${dir}/tasks.md`, '# Tasks\n\n- [x] T001 Criar o app.\n- [ ] T002 Ajustar o app com um novo requisito.\n');
  s.commit('real tasks edit', `${dir}/tasks.md`);
  assert.deepEqual(s.report(['--stage', 'pr']).stages, { branch: 'stale' });
});

test('review-check: spec sem a marcação e com Risk: N/A continua isenta (a linha só é lida em spec marcada)', t => {
  const s = setup(t, { marker: false, risk: 'N/A' });
  assert.match(ok(s.check(['--stage', 'pr'])), /isenta/);
  assert.equal(s.report(['--stage', 'pr']).exempt, true);
});

test('review-check: remover a marcação de uma spec que já a tinha não a isenta', t => {
  const s = setup(t);
  s.write(`${dir}/spec.md`, specText({ marker: false }));
  s.commit('remove marker', `${dir}/spec.md`);
  const result = s.check(['--stage', 'pr']);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout, /marcação SDD review: v1 foi removida/);
});

test('review-check: a marcação removida num PR já mergeado não bloqueia a branch nova da mesma spec', t => {
  const s = setup(t);
  s.write(`${dir}/spec.md`, specText({ marker: false }));
  s.commit('remove marker', `${dir}/spec.md`);
  // The removal went in with a gdev bypass and the PR merged: develop now has it.
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  assert.match(ok(s.check(['--stage', 'pr'])), /isenta/);
});

test('review-check: o hash da branch não depende da configuração git de quem roda', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\nexport const d = 4;\nexport const e = 5;\n');
  s.commit('app', 'src/app.mjs');
  s.write('src/app.mjs', 'export const a = 1;\nexport const b = 20;\nexport const c = 3;\nexport const d = 40;\nexport const e = 5;\n');
  s.commit('app 2', 'src/app.mjs');
  const before = s.report(['--stage', 'pr']).current.branch;
  for (const [key, value] of [['core.abbrev', '12'], ['diff.context', '1'], ['diff.algorithm', 'histogram'], ['diff.interHunkContext', '5'], ['diff.renames', 'copies']]) {
    s.git('config', key, value);
  }
  assert.equal(s.report(['--stage', 'pr']).current.branch, before);
});

test('review-check: registro cujo conteúdo diverge do nome do arquivo bloqueia', t => {
  for (const [name, record, message] of [
    ['001-spec-r1.json', roundFor(2, 'spec', {}), /001-spec-r1\.json: sequence diverge do nome/],
    ['001-spec-r1.json', roundFor(1, 'plan', {}), /001-spec-r1\.json: etapa ou rodada diverge do nome/],
    ['001-decision.json', roundFor(1, 'spec', {}), /001-decision\.json: tipo diverge do nome/],
  ]) {
    const s = setup(t);
    s.record(name, record);
    const result = s.check(['--stage', 'plan']);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stdout, message);
  }
});

test('review-check: spec sem marcação continua isenta quando a base tem a pasta do mesmo ID com outro slug', t => {
  const s = setup(t, { marker: false });
  s.git('switch', '-q', '-c', 'scratch-base', 'origin/develop');
  s.git('rm', '-rq', '--', dir);
  s.write('specs/00027-outro-slug/spec.md', '# 00027 — Outro nome\n');
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'base com outro slug');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', '-');
  s.git('branch', '-q', '-D', 'scratch-base');
  assert.equal(s.report(['--stage', 'pr']).exempt, true);
});

test('review-check: base sem pasta specs/ legível mantém a isenção da spec sem marcação', t => {
  const s = setup(t, { marker: false });
  s.git('switch', '-q', '-c', 'scratch-base', 'origin/develop');
  s.git('rm', '-rq', '--', 'specs');
  s.git('commit', '-q', '-m', 'base sem specs/');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', '-');
  s.git('branch', '-q', '-D', 'scratch-base');
  assert.equal(s.report(['--stage', 'pr']).exempt, true);
});

test('review-check: dispensa de gdev cobre revisão faltante do escopo atual', t => {
  const s = setup(t);
  const { current } = s.report(['--stage', 'plan']);
  s.record('001-waiver.json', waiverFor(1, 'spec', 'missing', current.spec));
  const report = s.report(['--stage', 'plan']);
  assert.equal(report.status, 0);
  assert.deepEqual(report.stages, { spec: 'waived' });
});

test('review-check: redução de risco na branch bloqueia até uma decisão de gdev', t => {
  const s = setup(t);
  s.write(`${dir}/spec.md`, specText({ risk: 'Low' }));
  s.commit('lower risk', `${dir}/spec.md`);
  const blocked = s.report(['--stage', 'pr']);
  assert.equal(blocked.status, 2);
  assert.equal(blocked.highestRisk, 'high');
  assert.equal(blocked.risk, 'low');
  assert.match(blocked.blocking.join('\n'), /redução de high para low/);
  s.record('001-waiver.json', waiverFor(1, 'risk', 'risk-reduction', 'high->low'));
  assert.doesNotMatch(s.report(['--stage', 'pr']).blocking.join('\n'), /redução/);
});

test('review-check: sequência repetida e registro malformado bloqueiam', t => {
  const s = setup(t, { risk: 'Low' });
  s.record('001-branch-r1.json', roundFor(1, 'branch', { diffHash: 'x' }));
  s.record('001-waiver.json', waiverFor(1, 'branch', 'stale', 'y'));
  s.record('002-branch-r2.json', { schema: 'sdd-review/round@1' });
  const report = s.report(['--stage', 'pr']);
  assert.equal(report.status, 2);
  assert.match(report.blocking.join('\n'), /001: sequência repetida/);
  assert.match(report.blocking.join('\n'), /002-branch-r2\.json/);
});

test('review-check: código sem revisão de task gera só aviso em Medium e High', t => {
  const s = setup(t, { risk: 'Medium' });
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('T001 app', 'src/app.mjs');
  const before = s.report(['--stage', 'pr']);
  assert.match(before.warnings.join('\n'), /task: alterações sem revisão de task/);
  assert.doesNotMatch(before.blocking.join('\n'), /task:/);
  assert.equal(s.round('--task', {}, ['T001']).result.status, 0);
  assert.doesNotMatch(s.report(['--stage', 'pr']).warnings.join('\n'), /task:/);
  s.write(`${dir}/tasks.md`, '# Tasks\n\n- [x] T001 Criar o app.\n- [ ] T002 Ajustar o app.\n');
  s.commit('mark T001', `${dir}/tasks.md`);
  assert.doesNotMatch(s.report(['--stage', 'pr']).warnings.join('\n'), /task:/, 'marcar a caixa da task não é trabalho novo (REQ-033)');
  s.write('src/app.mjs', 'export const value = 2;\n');
  s.commit('T002 app', 'src/app.mjs');
  assert.match(s.report(['--stage', 'pr']).warnings.join('\n'), /task: alterações sem revisão de task/, 'código novo restaura o aviso');
  assert.equal(s.round('--task', {}, ['T002']).result.status, 0);
  assert.doesNotMatch(s.report(['--stage', 'pr']).warnings.join('\n'), /task:/);
});

test('review-check: Low não pede revisão de task', t => {
  const s = setup(t, { risk: 'Low' });
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  assert.doesNotMatch(s.report(['--stage', 'pr']).warnings.join('\n'), /task/);
});

test('review-check: etapa desconhecida é recusada', t => {
  const s = setup(t);
  const result = s.check(['--stage', 'deploy']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Etapa/);
});

test('review-check: risco elevado na branch não volta ao valor inicial sem gdev', t => {
  const s = setup(t, { risk: 'Low' });
  for (const risk of ['High', 'Low']) { s.write(`${dir}/spec.md`, specText({ risk })); s.commit(`risk ${risk}`, `${dir}/spec.md`); }
  assert.match(s.report().blocking.join('\n'), /redução de high para low/);
  const waived = s.cli('review-decide', ['--waive', 'risk', '--kind', 'risk-reduction', '--reason', 'Escalada por engano.', '--gdev', 'luvittor', '--human-approved']);
  assert.equal(waived.status, 0, waived.stderr);
  assert.doesNotMatch(s.report().blocking.join('\n'), /redução/);
});

test('review-check: redução em relação à base bloqueia mesmo com histórico antigo mais baixo, e a spec apagada e recriada conta', t => {
  const s = setup(t, { risk: 'Medium' });
  s.write(`${dir}/spec.md`, specText({ risk: 'High' }));
  s.commit('escalated in another PR', `${dir}/spec.md`);
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('rm', '-q', '--', `${dir}/spec.md`);
  s.git('commit', '-q', '-m', 'delete the spec');
  s.write(`${dir}/spec.md`, specText({ risk: 'Medium' }));
  s.commit('recreate', `${dir}/spec.md`);
  assert.match(s.report().blocking.join('\n'), /redução de high para medium/);
});

test('review-check: spec apagada e recriada na branch compara com o maior risco dela', t => {
  const s = setup(t, { marker: false });
  s.git('rm', '-q', '--', `${dir}/spec.md`);
  s.git('commit', '-q', '-m', 'delete');
  for (const risk of ['High', 'Medium']) { s.write(`${dir}/spec.md`, specText({ risk })); s.commit(risk, `${dir}/spec.md`); }
  assert.match(s.report().blocking.join('\n'), /redução de high para medium/);
});

test('review-check: registro apagado ou editado depois do commit bloqueia, e o bypass libera', t => {
  const s = setup(t);
  assert.equal(s.round('--spec', { findings: [] }).result.status, 0);
  const name = '001-spec-r1.json';
  s.commit('record', `${dir}/reviews`);
  assert.doesNotMatch(s.report().blocking.join('\n'), /apagado ou alterado/);
  s.record(name, { ...s.reviewJson(name), independence: 'reduced' });
  s.commit('edit the record', `${dir}/reviews`);
  assert.match(s.report().blocking.join('\n'), /001-spec-r1\.json: registro apagado ou alterado/);
  s.git('rm', '-q', '--', `${dir}/reviews/${name}`);
  s.git('commit', '-q', '-m', 'delete the record');
  assert.match(s.report().blocking.join('\n'), /001-spec-r1\.json: registro apagado ou alterado/);
  assert.equal(s.cli('review-decide', ['--waive', 'all', '--reason', 'Expurgo.', '--gdev', 'luvittor', '--human-approved']).status, 0);
  assert.equal(s.report().status, 0);
});

test('review-check: registro renumerado (nome e sequence) depois de um merge não é acusado como apagado', t => {
  const s = setup(t);
  assert.equal(s.round('--spec', { findings: [] }).result.status, 0);
  s.commit('record', `${dir}/reviews`);
  // Another branch took 001 in develop: this one moves its record to 002, content otherwise intact.
  const record = { ...s.reviewJson('001-spec-r1.json'), sequence: 2 };
  s.git('rm', '-q', '--', `${dir}/reviews/001-spec-r1.json`);
  s.record('002-spec-r1.json', record);
  s.commit('renumber', `${dir}/reviews`);
  assert.doesNotMatch(s.report().blocking.join('\n'), /apagado ou alterado/);
  // Renumbered and changed is still a change.
  s.record('002-spec-r1.json', { ...record, independence: 'reduced' });
  s.commit('edit', `${dir}/reviews`);
  assert.match(s.report().blocking.join('\n'), /001-spec-r1\.json: registro apagado ou alterado/);
});

test('review-check: arquivo que não é registro da spec dentro de uma pasta reviews/ bloqueia', t => {
  const s = setup(t);
  s.write('specs/00099-outra/reviews/evil.mjs', 'export const x = 1;\n');
  s.commit('hide code', 'specs/00099-outra');
  assert.match(s.report().blocking.join('\n'), /specs\/00099-outra\/reviews\/evil\.mjs: não é registro de revisão da spec 00027/);
});
