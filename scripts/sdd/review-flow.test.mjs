// How the SDD scripts hand the /sdd-review contract to a new spec: marker and Risk in the
// header, kept in sync when the risk escalates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sandbox, issue, ok } from './sandbox/index.mjs';

const start = (s, ...flags) => s.cli('from-issue', [27, '--start', ...flags]);
const header = text => text.split(/^## /m)[0];

test('from-issue fast-track grava SDD review: v1 e Risk: junto de Fast-track risk:', t => {
  for (const risk of ['low', 'medium']) {
    const s = sandbox(t); s.change(v => { v.issues[27] = issue(27, 'Feature'); });
    const work = JSON.parse(ok(start(s, '--fast-track', '--risk', risk, '--human-approved')));
    const head = header(readFileSync(path.join(s.repo, work.directory, 'spec.md'), 'utf8'));
    const name = risk[0].toUpperCase() + risk.slice(1);
    assert.match(head, /^SDD review: v1$/m);
    assert.match(head, new RegExp(`^Risk: ${name}$`, 'm'));
    assert.match(head, new RegExp(`^Fast-track risk: ${name}$`, 'm'));
  }
});

test('fast-track escalate reescreve Risk: e Fast-track risk: e mantém o marcador', t => {
  const s = sandbox(t); s.change(v => { v.issues[27] = issue(27, 'Feature'); });
  const work = JSON.parse(ok(start(s, '--fast-track', '--risk', 'low', '--human-approved')));
  const spec = path.join(s.repo, work.directory, 'spec.md');
  ok(s.cli('fast-track', [27, 'escalate', 'medium']));
  let head = header(readFileSync(spec, 'utf8'));
  assert.match(head, /^Risk: Medium$/m);
  assert.match(head, /^Fast-track risk: Medium$/m);
  ok(s.cli('fast-track', [27, 'checkpoint', '--human-approved']));
  ok(s.cli('fast-track', [27, 'escalate', 'high']));
  head = header(readFileSync(spec, 'utf8'));
  assert.match(head, /^Risk: High$/m);
  assert.match(head, /^Fast-track risk: High$/m);
  assert.match(head, /^SDD review: v1$/m);
});

test('o template do fluxo normal nasce marcado e com Risk: High até a classificação do gdev', () => {
  const text = readFileSync(new URL('../../.specify/templates/overrides/spec-template.md', import.meta.url), 'utf8');
  const head = header(text);
  assert.match(head, /^SDD review: v1$/m);
  assert.match(head, /^Risk: High$/m);
});

import { setup } from './sandbox/review-fixture.mjs';
import { fail } from './sandbox/index.mjs';

// The only push the sandbox allows: the first publication, to its own bare remote.
const publish = s => { s.git('remote', 'set-url', 'origin', s.remote); s.git('push', '-u', 'origin', 'HEAD'); };

test('pr-create: spec marcada sem as revisões não cria o PR e orienta rodar ou pedir dispensa', t => {
  const s = setup(t);
  fail(s.cli('pr-create'), /o \/sdd-review exige revisões[\s\S]*spec: revisão faltante[\s\S]*dispensa de um gdev/);
  assert.deepEqual(s.mutations(), []);
});

test('pr-create: spec sem a marcação é isenta e o PR é criado', t => {
  const s = setup(t, { marker: false });
  publish(s);
  assert.match(ok(s.cli('pr-create')), /PR #\d+ criado/);
});

test('fast-track escalate só reescreve o cabeçalho: uma linha Risk: no corpo é conteúdo', t => {
  const s = sandbox(t); s.change(v => { v.issues[27] = issue(27, 'Feature'); });
  const work = JSON.parse(ok(start(s, '--fast-track', '--risk', 'low', '--human-approved')));
  const spec = path.join(s.repo, work.directory, 'spec.md');
  const body = '\n## Riscos\n\nRisk: Low\n';
  writeFileSync(spec, readFileSync(spec, 'utf8') + body);
  s.git('add', '-A'); s.git('commit', '-m', 'risco no corpo');
  ok(s.cli('fast-track', [27, 'escalate', 'high']));
  const text = readFileSync(spec, 'utf8');
  assert.match(header(text), /^Risk: High$/m);
  assert.ok(text.endsWith(body), 'a linha do corpo continua Risk: Low');
});

test('fast-track escalate funciona com spec e plan em CRLF', t => {
  const s = sandbox(t); s.change(v => { v.issues[27] = issue(27, 'Feature'); });
  const work = JSON.parse(ok(start(s, '--fast-track', '--risk', 'low', '--human-approved')));
  const dir = path.join(s.repo, work.directory);
  for (const name of ['spec.md', 'plan.md']) writeFileSync(path.join(dir, name), readFileSync(path.join(dir, name), 'utf8').replaceAll('\n', '\r\n'));
  s.git('add', '-A'); s.git('commit', '-m', 'crlf');
  ok(s.cli('fast-track', [27, 'escalate', 'medium']));
  const spec = readFileSync(path.join(dir, 'spec.md'), 'utf8');
  assert.match(spec, /^Risk: Medium\r$/m);
  assert.match(spec, /^Fast-track risk: Medium\r$/m);
  assert.match(readFileSync(path.join(dir, 'plan.md'), 'utf8'), /^Fast-track risk: Medium\r$/m);
});

test('fast-track escalate recusa e não muda nada quando o spec perdeu as linhas Risk', t => {
  const s = sandbox(t); s.change(v => { v.issues[27] = issue(27, 'Feature'); });
  const work = JSON.parse(ok(start(s, '--fast-track', '--risk', 'low', '--human-approved')));
  const specPath = path.join(s.repo, work.directory, 'spec.md');
  const broken = readFileSync(specPath, 'utf8').replace(/^(Fast-track risk|Risk):.*$/gm, 'Nivel: indefinido');
  writeFileSync(specPath, broken);
  s.git('add', '-A'); s.git('commit', '-m', 'sem linha Risk');
  const result = s.cli('fast-track', [27, 'escalate', 'medium']);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stderr}${result.stdout}`, /marcador Fast-track risk/);
  assert.equal(readFileSync(specPath, 'utf8'), broken, 'o spec não foi alterado');
});

test('pr-create: spec marcada com as dispensas de gdev em dia cria o PR', t => {
  const s = setup(t);
  const gdev = ['--reason', 'Dogfood do teste.', '--gdev', 'luvittor', '--human-approved'];
  for (const stage of ['spec', 'plan', 'tasks', 'branch']) {
    const done = s.cli('review-decide', ['--waive', stage, '--kind', 'missing', ...gdev]);
    assert.equal(done.status, 0, done.stderr);
  }
  // The waivers were checked in the working tree: until they are committed and pushed, the PR
  // would not carry them.
  fail(s.cli('pr-create'), /alterações não commitadas/);
  // Run from a subfolder, the check still reads the spec folder at the repository root.
  fail(s.run(process.execPath, [path.join(s.repo, 'scripts/sdd/pr-create.mjs')], path.join(s.repo, 'scripts/sdd')), /alterações não commitadas/);
  s.commit('dispensas', 'specs');
  fail(s.cli('pr-create'), /HEAD local não é o commit publicado/);
  assert.deepEqual(s.mutations(), []);
  publish(s);
  assert.match(ok(s.cli('pr-create')), /PR #\d+ criado/);
});

test('pr-create: o bypass de um gdev (--waive all) cria o PR e diz quem dispensou e o quê', t => {
  const s = setup(t);
  const done = s.cli('review-decide', ['--waive', 'all', '--reason', 'Urgência do teste.', '--gdev', 'luvittor', '--human-approved']);
  assert.equal(done.status, 0, done.stderr);
  s.commit('bypass', 'specs');
  publish(s);
  const output = ok(s.cli('pr-create'));
  assert.match(output, /PR #\d+ criado/);
  assert.match(output, /revisão dispensada por luvittor .*: Urgência do teste\./);
  assert.match(output, /dispensado: spec: revisão faltante/);
});

test('fast-track checkpoint e escalate recusam spec do fluxo normal, que só tem Risk:', t => {
  const s = sandbox(t); s.change(v => { v.issues[27] = issue(27, 'Feature'); });
  const work = JSON.parse(ok(start(s, '--fast-track', '--risk', 'medium', '--human-approved')));
  const specPath = path.join(s.repo, work.directory, 'spec.md');
  const normal = readFileSync(specPath, 'utf8').replace(/^Fast-track risk:.*\n/m, '');
  writeFileSync(specPath, normal);
  s.git('add', '-A'); s.git('commit', '-m', 'spec do fluxo normal');
  for (const args of [['checkpoint', '--human-approved'], ['escalate', 'high']]) {
    const result = s.cli('fast-track', [27, ...args]);
    assert.notEqual(result.status, 0);
    assert.match(`${result.stderr}${result.stdout}`, /marcador Fast-track risk/);
    assert.equal(readFileSync(specPath, 'utf8'), normal, 'o spec não foi alterado');
  }
});

test('pr-create: aviso real do review-check (task sem revisão) aparece e não bloqueia o PR', t => {
  const s = setup(t, { risk: 'Medium' });
  s.write('src/app.mjs', 'export const a = 1;\n');
  s.commit('app', 'src/app.mjs');
  const gdev = ['--reason', 'Teste do aviso.', '--gdev', 'luvittor', '--human-approved'];
  for (const stage of ['spec', 'plan', 'tasks', 'branch']) {
    const done = s.cli('review-decide', ['--waive', stage, '--kind', 'missing', ...gdev]);
    assert.equal(done.status, 0, done.stderr);
  }
  s.commit('dispensas', 'specs');
  publish(s);
  const output = ok(s.cli('pr-create'));
  assert.match(output, /task: alterações sem revisão de task/);
  assert.match(output, /PR #\d+ criado/);
});

test('pr-create: review-check que falha sem ser bloqueio (Risk ilegível) não cria o PR', t => {
  const s = setup(t, { risk: 'Critical' });
  publish(s);
  const result = s.cli('pr-create');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /review-check falhou/);
  assert.deepEqual(s.mutations(), []);
});

test('fast-track: risco quebrado em duas linhas não é lido, e a escalada não move o Project', t => {
  const s = sandbox(t); s.change(v => { v.issues[27] = issue(27, 'Feature'); });
  const work = JSON.parse(ok(start(s, '--fast-track', '--risk', 'low', '--human-approved')));
  const specPath = path.join(s.repo, work.directory, 'spec.md');
  const split = readFileSync(specPath, 'utf8').replace(/^Fast-track risk: Low$/m, 'Fast-track risk:\nLow');
  writeFileSync(specPath, split);
  s.git('add', '-A'); s.git('commit', '-m', 'risco em duas linhas');
  const before = s.mutations().length;
  const result = s.cli('fast-track', [27, 'escalate', 'medium']);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stderr}${result.stdout}`, /marcador Fast-track risk/);
  assert.equal(s.mutations().length, before, 'nem Project nem Issue mudaram');
  assert.equal(readFileSync(specPath, 'utf8'), split);
});
