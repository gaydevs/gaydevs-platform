import './sandbox/guard.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  documentHash, fingerprint, parseRecordName, validateRecord, deriveFindings,
  requiredStages, evaluateStages, riskReduced,
} from './review-core.mjs';

const spec = ({ estado = 'Estado: rascunho.', approval = 'Pendente.', body = 'O comando revisa a spec.', box = '[ ]' } = {}) =>
  `# 00027 — Fixture\r\n\r\n${estado}\r\nRisk: High\r\n\r\n## Escopo\r\n\r\n${body}\r\n\r\n- ${box} T001 Fazer\r\n\r\n## Aprovação humana\r\n\r\n${approval}\r\n`;

test('hash do documento ignora Estado:, a seção de aprovação, caixas e fins de linha', () => {
  const base = documentHash(spec());
  assert.equal(documentHash(spec({ estado: 'Estado: spec aprovada.' })), base);
  assert.equal(documentHash(spec({ approval: 'Aprovada por luvittor em 2026-12-19.' })), base);
  assert.equal(documentHash(spec({ box: '[x]' })), base);
  assert.equal(documentHash(spec().replaceAll('\r\n', '\n')), base);
});
test('hash do documento muda quando o corpo muda', () => {
  assert.notEqual(documentHash(spec({ body: 'O comando revisa o plan.' })), documentHash(spec()));
});
test('seção de aprovação só é ignorada até a próxima seção', () => {
  const withAfter = text => `${text}\n## Depois\n\nconteúdo\n`;
  assert.notEqual(documentHash(withAfter(spec())), documentHash(spec()));
  assert.notEqual(documentHash(withAfter(spec()).replace('conteúdo', 'outro')), documentHash(withAfter(spec())));
});

const finding = { path: 'scripts/sdd/a.mjs', category: 'bug', quote: 'if (a == b) {\n  run();\n}' };
test('impressão digital não depende de linha nem de espaços do trecho', () => {
  const moved = { ...finding, startLine: 90, quote: '  if (a == b) {   run();\r\n}  ' };
  assert.equal(fingerprint(moved), fingerprint({ ...finding, startLine: 3 }));
  assert.match(fingerprint(finding), /^[0-9a-f]{20}$/);
});
test('impressão digital muda com arquivo, seção, categoria ou trecho', () => {
  const base = fingerprint(finding);
  assert.notEqual(fingerprint({ ...finding, path: 'scripts/sdd/b.mjs' }), base);
  assert.notEqual(fingerprint({ ...finding, section: 'Escopo' }), base);
  assert.notEqual(fingerprint({ ...finding, category: 'security' }), base);
  assert.notEqual(fingerprint({ ...finding, quote: 'if (a === b) { run(); }' }), base);
});

test('nomes de registro: rodada, task, decisão e dispensa', () => {
  assert.deepEqual(parseRecordName('001-spec-r1.json'), { sequence: 1, kind: 'round', stage: 'spec', round: 1 });
  assert.deepEqual(parseRecordName('012-task-T003-r2.json'), { sequence: 12, kind: 'round', stage: 'task-T003', round: 2 });
  assert.deepEqual(parseRecordName('1000-pr-r4.json'), { sequence: 1000, kind: 'round', stage: 'pr', round: 4 });
  assert.deepEqual(parseRecordName('013-decision.json'), { sequence: 13, kind: 'decision' });
  assert.deepEqual(parseRecordName('014-waiver.json'), { sequence: 14, kind: 'waiver' });
});
test('nomes de registro fora do padrão são recusados', () => {
  for (const name of ['1-spec-r1.json', '001-code-r1.json', '001-spec-r0.json', '001-spec.json', '001-decision-r1.json', '../001-spec-r1.json', '001-spec-r1.json.bak']) {
    assert.equal(parseRecordName(name), null, name);
  }
});

const goodFinding = (changes = {}) => ({
  fingerprint: 'a'.repeat(20), reviewer: 'bugs', severity: 'medium', category: 'bug', title: 'Comparação frouxa',
  location: { path: 'scripts/sdd/a.mjs', startLine: 3, endLine: 5 }, quote: 'if (a == b) {', evidence: '== converte tipos.',
  suggestion: 'Usar ===.', preExisting: false, ...changes,
});
const round = (sequence, stage, number, changes = {}) => ({
  schema: 'sdd-review/round@1', sequence, stage, round: number, createdAt: '2026-12-19T12:00:00Z', risk: 'high',
  scope: { artifact: stage, path: `specs/00027-fixture/${stage}.md`, contentHash: `hash-${stage}` },
  reviewers: [{ id: 'general', ran: true, independent: true, rawFindings: 1, droppedByVerifier: 0, durationMs: 10 }],
  independence: 'isolated', bootstrap: false, touchesReviewer: false, checks: {},
  findings: [], verifications: [], dropped: [], ...changes,
});
const decision = (sequence, changes = {}) => ({
  schema: 'sdd-review/decision@1', sequence, createdAt: '2026-12-19T12:00:00Z',
  fingerprints: ['a'.repeat(20)], outcome: 'dismissed', actor: 'agent', reason: 'Falso positivo: o valor é sempre string.', ...changes,
});
const waiver = (sequence, changes = {}) => ({
  schema: 'sdd-review/waiver@1', sequence, createdAt: '2026-12-19T12:00:00Z', stage: 'plan', kind: 'missing',
  coversScope: 'hash-plan', gdev: 'luvittor', humanApproved: true, reason: 'Plan trivial.', ...changes,
});

test('registros válidos passam na validação', () => {
  assert.doesNotThrow(() => validateRecord(round(1, 'spec', 1, { findings: [goodFinding()] })));
  assert.doesNotThrow(() => validateRecord(decision(2)));
  assert.doesNotThrow(() => validateRecord(waiver(3)));
});
test('registros malformados são recusados com o motivo', () => {
  const cases = [
    [round(1, 'spec', 1, { extra: true }), /extra/],
    [round(1, 'spec', 1, { risk: 'critical' }), /risk/],
    [round(1, 'spec', 1, { findings: [goodFinding({ severity: 'blocker' })] }), /severity/],
    [round(1, 'spec', 1, { findings: [goodFinding({ quote: '' })] }), /quote/],
    [round(1, 'spec', 1, { findings: [goodFinding({ fingerprint: 'xyz' })] }), /fingerprint/],
    [{ ...round(1, 'spec', 1), schema: 'outro' }, /schema/],
    [decision(2, { reason: '' }), /reason/],
    [decision(2, { actor: 'gdev' }), /gdev/],
    [decision(2, { actor: 'gdev', gdev: 'luvittor' }), /humanApproved/],
    [waiver(3, { humanApproved: false }), /humanApproved/],
    [waiver(3, { kind: 'forever' }), /kind/],
    [null, /objeto/],
  ];
  for (const [record, pattern] of cases) assert.throws(() => validateRecord(record), pattern);
});

const fp = letter => letter.repeat(20);
test('estado: achado novo fica aberto; verificação da rodada seguinte o marca corrigido', () => {
  const records = [
    round(1, 'branch', 1, { findings: [goodFinding({ fingerprint: fp('a') })] }),
    round(2, 'branch', 2, { verifications: [{ fingerprint: fp('a'), result: 'fixed' }] }),
  ];
  assert.equal(deriveFindings(records.slice(0, 1)).findings.get(fp('a')).state, 'open');
  assert.equal(deriveFindings(records).findings.get(fp('a')).state, 'fixed');
});
test('estado: still-present mantém aberto; pré-existente não fica aberto', () => {
  const records = [
    round(1, 'branch', 1, { findings: [goodFinding({ fingerprint: fp('a') }), goodFinding({ fingerprint: fp('b'), preExisting: true })] }),
    round(2, 'branch', 2, { verifications: [{ fingerprint: fp('a'), result: 'still-present' }] }),
  ];
  const { findings } = deriveFindings(records);
  assert.equal(findings.get(fp('a')).state, 'open');
  assert.equal(findings.get(fp('b')).state, 'pre-existing');
});
test('estado: agente recusa achado médio; gdev decide achado alto; reopen reabre', () => {
  const records = [
    round(1, 'branch', 1, { findings: [goodFinding({ fingerprint: fp('a') }), goodFinding({ fingerprint: fp('b'), severity: 'high' })] }),
    decision(2, { fingerprints: [fp('a')] }),
    decision(3, { fingerprints: [fp('b')], actor: 'gdev', gdev: 'luvittor', humanApproved: true, outcome: 'accepted-risk' }),
  ];
  const first = deriveFindings(records);
  assert.equal(first.findings.get(fp('a')).state, 'dismissed-by-agent');
  assert.equal(first.findings.get(fp('b')).state, 'decided-by-gdev');
  assert.deepEqual(first.errors, []);
  const reopened = deriveFindings([...records, decision(4, { fingerprints: [fp('b')], outcome: 'reopen' })]);
  assert.equal(reopened.findings.get(fp('b')).state, 'open');
});
test('decisão de agente sobre achado alto ou de segurança é erro e não muda o estado', () => {
  const records = [
    round(1, 'branch', 1, { findings: [goodFinding({ fingerprint: fp('a'), severity: 'high' }), goodFinding({ fingerprint: fp('b'), category: 'security' })] }),
    decision(2, { fingerprints: [fp('a'), fp('b')] }),
  ];
  const { findings, errors } = deriveFindings(records);
  assert.equal(findings.get(fp('a')).state, 'open');
  assert.equal(findings.get(fp('b')).state, 'open');
  assert.equal(errors.length, 1);
  assert.match(errors[0], /002/);
});
test('decisão sobre impressão digital desconhecida é erro', () => {
  const { errors } = deriveFindings([decision(1, { fingerprints: [fp('z')] })]);
  assert.match(errors[0], /desconhecid/);
});
test('achado repetido em rodada posterior não reabre nem duplica', () => {
  const records = [
    round(1, 'branch', 1, { findings: [goodFinding({ fingerprint: fp('a') })] }),
    decision(2, { fingerprints: [fp('a')] }),
    round(3, 'branch', 2, { findings: [goodFinding({ fingerprint: fp('a') })] }),
  ];
  const { findings } = deriveFindings(records);
  assert.equal(findings.size, 1);
  assert.equal(findings.get(fp('a')).state, 'dismissed-by-agent');
});

test('matriz: Low exige branch e pr; Medium e High exigem documentos; task só avisa', () => {
  assert.deepEqual(requiredStages('low'), { branch: 'required', pr: 'required' });
  for (const risk of ['medium', 'high']) {
    assert.deepEqual(requiredStages(risk), { spec: 'required', plan: 'required', tasks: 'required', task: 'warning', branch: 'required', pr: 'required' });
  }
});

const docScope = (stage, hash) => ({ artifact: stage, path: `specs/00027-fixture/${stage}.md`, contentHash: hash });
test('etapas: presente e atual, vencida, faltante e dispensada', () => {
  const records = [
    round(1, 'spec', 1, { scope: docScope('spec', 'S1') }),
    round(2, 'plan', 1, { scope: docScope('plan', 'P1') }),
    waiver(3, { stage: 'tasks', kind: 'missing', coversScope: 'T1' }),
  ];
  const result = evaluateStages({ records, risk: 'high', current: { spec: 'S1', plan: 'P2', tasks: 'T1' }, until: 'implement' });
  assert.deepEqual(result.stages, { spec: 'ok', plan: 'stale', tasks: 'waived' });
  assert.deepEqual(result.blocking, []);
  assert.deepEqual(result.warnings, ['plan: revisão vencida']);
});
test('etapas: faltante bloqueia; dispensa de outro escopo não cobre', () => {
  const records = [waiver(1, { stage: 'spec', kind: 'missing', coversScope: 'S0' })];
  const result = evaluateStages({ records, risk: 'medium', current: { spec: 'S1' }, until: 'plan' });
  assert.deepEqual(result.stages, { spec: 'missing' });
  assert.deepEqual(result.blocking, ['spec: revisão faltante']);
});
test('etapas: só verifica as anteriores à etapa pedida e respeita o risco', () => {
  assert.deepEqual(evaluateStages({ records: [], risk: 'high', current: {}, until: 'plan' }).stages, { spec: 'missing' });
  assert.deepEqual(evaluateStages({ records: [], risk: 'low', current: {}, until: 'implement' }).stages, {});
  assert.deepEqual(evaluateStages({ records: [], risk: 'low', current: { branch: 'B1' }, until: 'pr' }).stages, { branch: 'missing' });
});
test('etapas: dispensa de revisão vencida cobre o escopo atual', () => {
  const records = [
    round(1, 'branch', 1, { scope: { baseCommit: 'a', headCommit: 'b', diffHash: 'B1' } }),
    waiver(2, { stage: 'branch', kind: 'stale', coversScope: 'B2' }),
  ];
  assert.deepEqual(evaluateStages({ records, risk: 'low', current: { branch: 'B2' }, until: 'pr' }).stages, { branch: 'waived' });
});
test('etapas: achado alto ou de segurança aberto bloqueia; médio aberto não', () => {
  const records = [round(1, 'branch', 1, { scope: { baseCommit: 'a', headCommit: 'b', diffHash: 'B1' },
    findings: [goodFinding({ fingerprint: fp('a'), severity: 'high' }), goodFinding({ fingerprint: fp('b') }), goodFinding({ fingerprint: fp('c'), category: 'security', severity: 'low' })] })];
  const result = evaluateStages({ records, risk: 'low', current: { branch: 'B1' }, until: 'pr' });
  assert.deepEqual(result.blocking, [`achado aberto ${fp('a')} (high, bug)`, `achado aberto ${fp('c')} (low, security)`]);
});
test('etapas: três rodadas com achado aberto pedem decisão de gdev', () => {
  const findings = [goodFinding({ fingerprint: fp('a') })];
  const scope = { baseCommit: 'a', headCommit: 'b', diffHash: 'B1' };
  const records = [round(1, 'branch', 1, { scope, findings }), round(2, 'branch', 2, { scope }), round(3, 'branch', 3, { scope })];
  const result = evaluateStages({ records, risk: 'low', current: { branch: 'B1' }, until: 'pr' });
  assert.deepEqual(result.escalate, ['branch']);
  assert.match(result.blocking.join('\n'), /branch: 3 rodadas/);
  const decided = [...records, decision(4, { fingerprints: [fp('a')], actor: 'gdev', gdev: 'luvittor', humanApproved: true })];
  assert.deepEqual(evaluateStages({ records: decided, risk: 'low', current: { branch: 'B1' }, until: 'pr' }).escalate, []);
});
test('etapas: sequência repetida e registro inválido bloqueiam', () => {
  const result = evaluateStages({ records: [round(1, 'spec', 1)], risk: 'high', current: { spec: 'hash-spec' }, until: 'plan', errors: ['002: sequência repetida'] });
  assert.deepEqual(result.blocking, ['002: sequência repetida']);
});

test('redução de risco: só quando o atual é menor que o inicial', () => {
  assert.equal(riskReduced('high', 'medium'), true);
  assert.equal(riskReduced('medium', 'low'), true);
  assert.equal(riskReduced('low', 'high'), false);
  assert.equal(riskReduced('medium', 'medium'), false);
});
