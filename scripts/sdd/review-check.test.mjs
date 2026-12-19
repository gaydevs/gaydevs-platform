import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sandbox, ok } from './sandbox/index.mjs';

const branch = 'feat/00027-technical-fixture-27';
const dir = 'specs/00027-technical-fixture-27';
const specText = ({ risk = 'High', body = 'O comando revisa a spec.', estado = 'Estado: rascunho.', marker = true } = {}) =>
  `# 00027 — Fixture\n\nIssue: https://example.invalid/27\n${estado}\n${marker ? 'SDD review: v1\n' : ''}Risk: ${risk}\n\n## Escopo\n\n${body}\n\n## Aprovação humana\n\nPendente.\n`;

function setup(t, { risk = 'High', marker = true } = {}) {
  const s = sandbox(t, { branch, specs: ['00027-technical-fixture-27'] });
  s.write = (file, content) => {
    const target = path.join(s.repo, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  };
  s.commit = (message, ...files) => { s.git('add', '--', ...files); s.git('commit', '-m', message); };
  s.write(`${dir}/spec.md`, specText({ risk, marker }));
  s.write(`${dir}/plan.md`, '# Plano\n\nUsar Node.\n');
  s.write(`${dir}/tasks.md`, '# Tasks\n\n- [ ] T001 Fazer.\n');
  s.commit('start work', dir);
  s.check = (args = []) => s.cli('review-check', args);
  s.report = (args = []) => {
    const result = s.check([...args, '--json']);
    assert.ifError(result.error);
    return { status: result.status, ...JSON.parse(result.stdout) };
  };
  s.record = (name, record) => s.write(`${dir}/reviews/${name}`, JSON.stringify(record, null, 2));
  return s;
}

const roundFor = (sequence, stage, scope) => ({
  schema: 'sdd-review/round@1', sequence, stage, round: 1, createdAt: '2026-12-19T12:00:00Z', risk: 'high', scope,
  reviewers: [{ id: 'general', ran: true, independent: true, rawFindings: 0, droppedByVerifier: 0, durationMs: 5 }],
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
  assert.equal(blocked.initialRisk, 'high');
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

test('review-check: etapa desconhecida é recusada', t => {
  const s = setup(t);
  const result = s.check(['--stage', 'deploy']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Etapa/);
});
