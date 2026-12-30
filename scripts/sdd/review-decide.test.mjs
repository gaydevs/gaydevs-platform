import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, dir, specText, proposal } from './sandbox/review-fixture.mjs';

function withFindings(t, findings) {
  const s = setup(t);
  const { result } = s.round('--spec', { findings });
  assert.equal(result.status, 0, result.stderr);
  s.ids = s.reviewJson('001-spec-r1.json').findings.map(item => item.fingerprint);
  s.decide = args => s.cli('review-decide', args);
  return s;
}
const high = proposal('spec-fidelity', { severity: 'high', title: 'Escopo diverge da Issue', quote: 'Issue: https://example.invalid/27', location: { path: `${dir}/spec.md`, section: 'Cabeçalho' } });

test('review-decide: agente recusa achado médio com justificativa, e a rodada seguinte não o reporta', t => {
  const s = withFindings(t, [proposal('spec-quality')]);
  const result = s.decide(['--fingerprint', s.ids[0], '--outcome', 'dismissed', '--reason', 'O escopo está detalhado na seção seguinte.']);
  assert.equal(result.status, 0, result.stderr);
  const decision = s.reviewJson('002-decision.json');
  assert.equal(decision.actor, 'agent');
  assert.equal(decision.outcome, 'dismissed');
  assert.deepEqual(decision.fingerprints, [s.ids[0]]);
  assert.equal(decision.gdev, undefined);
  const next = s.round('--spec', { findings: [proposal('spec-quality')] });
  assert.equal(next.result.status, 0, next.result.stderr);
  assert.deepEqual(s.reviewJson('003-spec-r2.json').findings, []);
});

test('review-decide: agente não decide achado alto, de segurança nem aceita risco', t => {
  const s = withFindings(t, [high, proposal('spec-quality', { category: 'security', severity: 'low', title: 'Dado pessoal' })]);
  for (const [id, outcome] of [[s.ids[0], 'dismissed'], [s.ids[1], 'dismissed']]) {
    const result = s.decide(['--fingerprint', id, '--outcome', outcome, '--reason', 'Não se aplica.']);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /gdev/);
  }
  const accepted = withFindings(t, [proposal('spec-quality')]);
  const result = accepted.decide(['--fingerprint', accepted.ids[0], '--outcome', 'accepted-risk', '--reason', 'Aceito.']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /gdev/);
  assert.deepEqual(s.reviews(), ['001-spec-r1.json']);
});

test('review-decide: só um gdev reabre a decisão de um gdev', t => {
  const s = withFindings(t, [proposal('spec-quality')]);
  assert.equal(s.decide(['--fingerprint', s.ids[0], '--outcome', 'accepted-risk', '--reason', 'Aceito.', '--gdev', 'luvittor', '--human-approved']).status, 0);
  const agent = s.decide(['--fingerprint', s.ids[0], '--outcome', 'reopen', '--reason', 'Quero recusar com outro motivo.']);
  assert.equal(agent.status, 1);
  assert.match(agent.stderr, /só um gdev reabre/);
  assert.equal(s.decide(['--fingerprint', s.ids[0], '--outcome', 'reopen', '--reason', 'Reaberto.', '--gdev', 'luvittor', '--human-approved']).status, 0);
});

test('review-decide: decisão de gdev exige --human-approved e libera o achado alto', t => {
  const s = withFindings(t, [high]);
  assert.match(s.report(['--stage', 'plan']).blocking.join('\n'), /achado aberto/);
  const without = s.decide(['--fingerprint', s.ids[0], '--outcome', 'accepted-risk', '--reason', 'Aceito.', '--gdev', 'luvittor']);
  assert.equal(without.status, 1);
  assert.match(without.stderr, /--human-approved/);
  const approvedOnly = s.decide(['--fingerprint', s.ids[0], '--outcome', 'accepted-risk', '--reason', 'Aceito.', '--human-approved']);
  assert.equal(approvedOnly.status, 1);
  const result = s.decide(['--fingerprint', s.ids[0], '--outcome', 'accepted-risk', '--reason', 'Aceito para esta versão.', '--gdev', 'luvittor', '--human-approved']);
  assert.equal(result.status, 0, result.stderr);
  const decision = s.reviewJson('002-decision.json');
  assert.deepEqual([decision.actor, decision.gdev, decision.humanApproved], ['gdev', 'luvittor', true]);
  assert.doesNotMatch(s.report(['--stage', 'plan']).blocking.join('\n'), /achado aberto/);
});

test('review-decide: reopen só reabre achado decidido; impressão digital desconhecida é recusada', t => {
  const s = withFindings(t, [proposal('spec-quality')]);
  assert.equal(s.decide(['--fingerprint', s.ids[0], '--outcome', 'reopen', '--reason', 'Ainda aberto.']).status, 1);
  assert.equal(s.decide(['--fingerprint', s.ids[0], '--outcome', 'dismissed', '--reason', 'Falso positivo.']).status, 0);
  assert.equal(s.decide(['--fingerprint', s.ids[0], '--outcome', 'dismissed', '--reason', 'De novo.']).status, 1);
  assert.equal(s.decide(['--fingerprint', s.ids[0], '--outcome', 'reopen', '--reason', 'O texto mudou.']).status, 0);
  const unknown = s.decide(['--fingerprint', 'f'.repeat(20), '--outcome', 'dismissed', '--reason', 'x']);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /desconhecid/);
  assert.equal(s.decide(['--fingerprint', s.ids[0], '--outcome', 'dismissed']).status, 1, 'justificativa é obrigatória');
});

test('review-decide --waive missing cobre o escopo atual e só serve enquanto o artefato não mudar', t => {
  const s = setup(t);
  const agent = s.cli('review-decide', ['--waive', 'spec', '--kind', 'missing', '--reason', 'Spec trivial.']);
  assert.equal(agent.status, 1);
  assert.match(agent.stderr, /gdev/);
  const result = s.cli('review-decide', ['--waive', 'spec', '--kind', 'missing', '--reason', 'Spec trivial.', '--gdev', 'luvittor', '--human-approved']);
  assert.equal(result.status, 0, result.stderr);
  const waiver = s.reviewJson('001-waiver.json');
  assert.equal(waiver.coversScope, s.report(['--stage', 'plan']).current.spec);
  assert.deepEqual(s.report(['--stage', 'plan']).stages, { spec: 'waived' });
  s.write(`${dir}/spec.md`, specText({ body: 'Texto novo.' }));
  assert.deepEqual(s.report(['--stage', 'plan']).stages, { spec: 'missing' });
});

test('review-decide --waive: missing exige que não haja rodada; stale exige rodada vencida', t => {
  const s = setup(t);
  const gdev = ['--gdev', 'luvittor', '--human-approved', '--reason', 'Decisão do gdev.'];
  const refused = (args, pattern, message) => {
    const result = s.cli('review-decide', args);
    assert.equal(result.status, 1, message);
    assert.match(result.stderr, pattern, message);
  };
  refused(['--waive', 'spec', '--kind', 'stale', ...gdev], /Não há revisão de spec para dispensar como vencida/);
  assert.equal(s.round('--spec').result.status, 0);
  refused(['--waive', 'spec', '--kind', 'missing', ...gdev], /Já existe revisão de spec/);
  refused(['--waive', 'spec', '--kind', 'stale', ...gdev], /está atual/, 'a revisão está atual');
  s.write(`${dir}/spec.md`, specText({ body: 'Texto novo.' }));
  assert.equal(s.cli('review-decide', ['--waive', 'spec', '--kind', 'stale', ...gdev]).status, 0);
  assert.deepEqual(s.report(['--stage', 'plan']).stages, { spec: 'waived' });
  refused(['--waive', 'pr', '--kind', 'missing', ...gdev], /precisa do número do PR/);
  refused(['--waive', 'spec', '--kind', 'missing', '--pr', '7', ...gdev], /--pr só vale com --waive pr/);
  refused(['--waive', 'spec', '--waive', 'plan', '--kind', 'missing', ...gdev], /Opção repetida/);
  refused(['--waive', 'spec', '--kind', 'missing', '--desconhecida', 'x', ...gdev], /Opção desconhecida/);
  refused(['--waive', 'spec', '--fingerprint', 'a'.repeat(20), '--kind', 'missing', ...gdev], /Use --fingerprint/);
});

test('review-decide --waive risk registra a redução de risco do início até agora', t => {
  const s = setup(t);
  const gdev = ['--gdev', 'luvittor', '--human-approved', '--reason', 'Escopo reduzido na revisão do plan.'];
  assert.equal(s.cli('review-decide', ['--waive', 'risk', '--kind', 'risk-reduction', ...gdev]).status, 1, 'sem redução não há o que dispensar');
  s.write(`${dir}/spec.md`, specText({ risk: 'Medium' }));
  s.commit('lower risk', `${dir}/spec.md`);
  assert.match(s.report(['--stage', 'plan']).blocking.join('\n'), /redução de high para medium/);
  const result = s.cli('review-decide', ['--waive', 'risk', '--kind', 'risk-reduction', ...gdev]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(s.reviewJson('001-waiver.json').coversScope, 'high->medium');
  assert.doesNotMatch(s.report(['--stage', 'plan']).blocking.join('\n'), /redução/);
  const wrongStage = s.cli('review-decide', ['--waive', 'spec', '--kind', 'risk-reduction', ...gdev]);
  assert.equal(wrongStage.status, 1);
  assert.match(wrongStage.stderr, /risk-reduction é só para --waive risk/);
});

test('review-decide --waive branch: grava o headCommit e recusa alterações sem commit', t => {
  const s = setup(t);
  const gdev = ['--reason', 'Sem revisão de branch.', '--gdev', 'luvittor', '--human-approved'];
  s.write('src/extra.mjs', 'export const extra = 1;\n');
  const refused = s.cli('review-decide', ['--waive', 'branch', '--kind', 'missing', ...gdev]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /sem commit/);
  assert.deepEqual(s.reviews(), []);
  s.commit('add extra', 'src/extra.mjs');
  const done = s.cli('review-decide', ['--waive', 'branch', '--kind', 'missing', ...gdev]);
  assert.equal(done.status, 0, done.stderr);
  const waiver = s.reviewJson('001-waiver.json');
  assert.equal(waiver.headCommit, s.git('rev-parse', 'HEAD').trim());
});

test('review-decide --waive all: só gdev, e libera etapas, achados, registro inválido e marcação removida', t => {
  const s = withFindings(t, [high]);
  const agent = s.decide(['--waive', 'all', '--reason', 'Correção urgente.']);
  assert.equal(agent.status, 1);
  assert.match(agent.stderr, /gdev/);
  const gdev = ['--reason', 'Correção urgente.', '--gdev', 'luvittor', '--human-approved'];
  const withKind = s.decide(['--waive', 'all', '--kind', 'missing', ...gdev]);
  assert.equal(withKind.status, 1);
  assert.match(withKind.stderr, /não use --kind/);
  s.write(`${dir}/reviews/002-spec-r2.json`, '{ não é json');
  s.write(`${dir}/spec.md`, specText({ marker: false }));
  assert.equal(s.report().status, 2);
  const result = s.decide(['--waive', 'all', ...gdev]);
  assert.equal(result.status, 0, result.stderr);
  const record = s.reviewJson('003-waiver.json');
  assert.deepEqual([record.stage, record.kind, record.gdev, record.reason], ['all', 'bypass', 'luvittor', 'Correção urgente.']);
  assert.match(s.report().warnings.join('\n'), /dispensada por luvittor[\s\S]*dispensado: spec: a marcação/);
  s.write(`${dir}/spec.md`, specText());
  const report = s.report();
  assert.equal(report.status, 0);
  assert.deepEqual(report.blocking, []);
  assert.match(report.warnings.join('\n'), /dispensado: 002-spec-r2\.json[\s\S]*dispensado: plan: revisão faltante[\s\S]*dispensado: achado aberto/);
});

test('review-decide --waive all: vale para código enviado depois, mas não depois do merge em develop', t => {
  const s = setup(t);
  assert.equal(s.cli('review-decide', ['--waive', 'all', '--reason', 'Urgente.', '--gdev', 'luvittor', '--human-approved']).status, 0);
  s.write('src/later.mjs', 'export const later = 1;\n');
  s.commit('later code', 'src/later.mjs', dir);
  assert.equal(s.report().status, 0);
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  const next = s.report();
  assert.equal(next.status, 2);
  assert.match(next.blocking.join('\n'), /spec: revisão faltante/);
});

test('review-decide: lista de impressões digitais é atômica, sem repetição, e recusa tudo se um item é alto', t => {
  const medium2 = proposal('spec-quality', { title: 'Estado vago', quote: 'Estado: rascunho.', location: { path: `${dir}/spec.md`, section: 'Estado' } });
  const s = withFindings(t, [proposal('spec-quality'), medium2, high]);
  const found = s.reviewJson('001-spec-r1.json').findings;
  const alto = found.find(item => item.severity === 'high').fingerprint;
  const [first, second] = found.filter(item => item.severity === 'medium').map(item => item.fingerprint);
  const mixed = s.decide(['--fingerprint', `${first},${alto}`, '--outcome', 'dismissed', '--reason', 'Teste.']);
  assert.equal(mixed.status, 1);
  assert.deepEqual(s.reviews(), ['001-spec-r1.json']);
  const done = s.decide(['--fingerprint', `${first}, ${second},${first}`, '--outcome', 'dismissed', '--reason', 'Os dois estão cobertos na seção seguinte.']);
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(s.reviewJson('002-decision.json').fingerprints, [first, second]);
});
