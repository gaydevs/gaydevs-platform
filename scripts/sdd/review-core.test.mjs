import './sandbox/guard.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lostRecords, strayReviewFiles,
  branchDiffHash, documentHash, fingerprint, parseRecordName, validateRecord, deriveFindings,
  requiredStages, evaluateStages, riskReduced, reviewersFor, nextRound, nextSequence,
  validateReviewerOutput, validateVerified, quoteFound, addedLines, touchedByChange, isBlocking, maxRounds, writeRecord,
} from './review-core.mjs';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import nodePath from 'node:path';

const spec = ({ estado = 'Estado: rascunho.', approval = 'Pendente.', body = 'O comando revisa a spec.', box = '[ ]' } = {}) =>
  `# 00027 — Fixture\r\n\r\n${estado}\r\nRisk: High\r\n\r\n## Escopo\r\n\r\n${body}\r\n\r\n- ${box} T001 Fazer\r\n\r\n## Aprovação humana\r\n\r\n${approval}\r\n`;

test('hash do documento ignora Estado:, a seção de aprovação, caixas e fins de linha', () => {
  const base = documentHash(spec());
  assert.equal(documentHash(spec({ estado: 'Estado: spec aprovada.' })), base);
  assert.equal(documentHash(spec({ approval: 'Aprovada por luvittor em 2026-12-19.' })), base);
  assert.equal(documentHash(spec({ box: '[x]' })), base);
  assert.equal(documentHash(spec().replaceAll('\r\n', '\n')), base);
});
test('hash do documento ignora a troca de frase que o checkpoint Medium faz no plan do fast-track', () => {
  const plan = sentence => `# Plano técnico\n\nFast-track risk: Medium\n\n## Aprovação\n\nAprovado por luvittor em 2026-12-30. ${sentence}\n`;
  assert.equal(documentHash(plan('Checkpoint Medium Risk aprovado; implementação autorizada.')), documentHash(plan('Implementação pendente do checkpoint Medium Risk.')));
  assert.notEqual(documentHash(plan('Outra frase.')), documentHash(plan('Implementação pendente do checkpoint Medium Risk.')));
});
test('hash do documento: na seção de aprovação só a linha de registro é ignorada', () => {
  const base = documentHash(spec());
  const record = 'Aprovada por `luvittor` em 2026-12-19: https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7861707862';
  for (const approval of [
    record,
    'Aprovado por luvittor em 2026-12-19: https://github.com/gaydevs/gaydevs-platform/pull/168.',
    `${record}\r\n\r\nAprovada por outra-pessoa em 2026-12-20.`,
    'Pendente. Antes do plan, trocar esta linha por: Aprovada por `gdev` em AAAA-MM-DD: LINK',
    'Pendente. Antes de tasks/implementação, trocar esta linha por: Aprovado por `gdev` em AAAA-MM-DD: LINK',
  ]) assert.equal(documentHash(spec({ approval })), base, approval);
  for (const approval of [
    `${record}\r\nO comando também apaga branches.`,
    'Aprovada por luvittor em 2026-12-19. O comando também apaga branches.',
    'Aprovada por luvittor em 2026-12-19: o comando também apaga branches',
    'Pendente. O comando também apaga branches.',
    '### Escopo extra',
  ]) assert.notEqual(documentHash(spec({ approval })), base, approval);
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
  reviewers: reviewersFor(stage.startsWith('task-') ? 'task' : stage, 'high').map(id => ({ id, ran: true, independent: true, rawFindings: id === 'general' ? 1 : 0, droppedByVerifier: 0, durationMs: 10 })),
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

test('waiver: a etapa all e o kind bypass só valem juntos', () => {
  assert.doesNotThrow(() => validateRecord(waiver(1, { stage: 'all', kind: 'bypass', coversScope: 'all' })));
  assert.throws(() => validateRecord(waiver(1, { stage: 'all' })), /só valem juntos/);
  assert.throws(() => validateRecord(waiver(1, { kind: 'bypass' })), /só valem juntos/);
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
    [decision(2, { outcome: 'accepted-risk' }), /accepted-risk|gdev/],
    [waiver(3, { headCommit: 'XYZ' }), /headCommit/],
    // A round must list every reviewer its stage and risk require, and each one must have run.
    [round(1, 'spec', 1, { reviewers: [{ id: 'spec-fidelity', ran: true, independent: true, rawFindings: 0, droppedByVerifier: 0, durationMs: 1 }] }), /revisores exigidos que não rodaram/],
    [round(1, 'spec', 1, { reviewers: reviewersFor('spec', 'high').map(id => ({ id, ran: id !== 'verifier', independent: true, rawFindings: 0, droppedByVerifier: 0, durationMs: 1 })) }), /verifier/],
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
  // Only a gdev reopens a gdev decision: the agent's reopen is a registry error.
  const byAgent = deriveFindings([...records, decision(4, { fingerprints: [fp('b')], outcome: 'reopen' })]);
  assert.equal(byAgent.findings.get(fp('b')).state, 'decided-by-gdev');
  assert.match(byAgent.errors.join('\n'), /004: agente não pode reabrir a decisão de um gdev/);
  const reopened = deriveFindings([...records, decision(4, { fingerprints: [fp('b')], outcome: 'reopen', actor: 'gdev', gdev: 'luvittor', humanApproved: true })]);
  assert.equal(reopened.findings.get(fp('b')).state, 'open');
  assert.deepEqual(reopened.errors, []);
  const agentDecision = deriveFindings([...records, decision(4, { fingerprints: [fp('a')], outcome: 'reopen' })]);
  assert.equal(agentDecision.findings.get(fp('a')).state, 'open');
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
test('etapas: achado alto, médio ou de segurança aberto bloqueia; baixo é só informativo', () => {
  const records = [round(1, 'branch', 1, { scope: { baseCommit: 'a', headCommit: 'b', diffHash: 'B1' },
    findings: [goodFinding({ fingerprint: fp('a'), severity: 'high' }), goodFinding({ fingerprint: fp('b'), severity: 'medium' }),
      goodFinding({ fingerprint: fp('c'), category: 'security', severity: 'low' }), goodFinding({ fingerprint: fp('d'), category: 'quality', severity: 'low' })] })];
  const result = evaluateStages({ records, risk: 'low', current: { branch: 'B1' }, until: 'pr' });
  assert.deepEqual(result.blocking, [`achado aberto ${fp('a')} (high, bug)`, `achado aberto ${fp('b')} (medium, bug)`, `achado aberto ${fp('c')} (low, security)`]);
  assert.deepEqual(result.warnings, ['1 achado informativo aberto (baixos; não bloqueiam)']);
  assert.equal(isBlocking(goodFinding({ severity: 'low' })), false);
});
const rounds = (count, extra = {}) => Array.from({ length: count }, (_, i) => round(i + 1, 'branch', i + 1, { scope: { baseCommit: 'a', headCommit: 'b', diffHash: 'B1' }, ...(i === 0 ? extra : {}) }));
test('etapas: dez rodadas com achado bloqueante aberto pedem decisão de gdev (válvula de custo)', () => {
  const records = rounds(maxRounds, { findings: [goodFinding({ fingerprint: fp('a') })] });
  const result = evaluateStages({ records, risk: 'low', current: { branch: 'B1' }, until: 'pr' });
  assert.deepEqual(result.escalate, ['branch']);
  assert.match(result.blocking.join('\n'), new RegExp(`branch: ${maxRounds} rodadas com achados bloqueantes`));
  const decided = [...records, decision(maxRounds + 1, { fingerprints: [fp('a')], actor: 'gdev', gdev: 'luvittor', humanApproved: true })];
  assert.deepEqual(evaluateStages({ records: decided, risk: 'low', current: { branch: 'B1' }, until: 'pr' }).escalate, []);
});
test('etapas: o teto de rodadas vale para achado bloqueante nascido em outra etapa que a etapa segue vendo', () => {
  const born = round(1, 'task-T003', 1, { scope: { baseCommit: 'a', headCommit: 'b', diffHash: 'T1' }, findings: [goodFinding({ fingerprint: fp('a') })] });
  const branch = Array.from({ length: maxRounds }, (_, i) => round(i + 2, 'branch', i + 1, {
    scope: { baseCommit: 'a', headCommit: 'b', diffHash: 'B1' }, verifications: [{ fingerprint: fp('a'), result: 'still-present' }] }));
  const records = [born, ...branch];
  assert.deepEqual(evaluateStages({ records, risk: 'low', current: { branch: 'B1' }, until: 'pr' }).escalate, ['branch']);
  assert.equal(nextRound(records, 'branch').exceeded, true);
  const decided = [...records, decision(maxRounds + 2, { fingerprints: [fp('a')], actor: 'gdev', gdev: 'luvittor', humanApproved: true })];
  assert.equal(nextRound(decided, 'branch').exceeded, false);
});
test('etapas: muitas rodadas com só achado baixo aberto não escalam', () => {
  const records = rounds(maxRounds, { findings: [goodFinding({ fingerprint: fp('a'), severity: 'low' })] });
  const result = evaluateStages({ records, risk: 'low', current: { branch: 'B1' }, until: 'pr' });
  assert.deepEqual(result.escalate, []);
  assert.deepEqual(result.blocking, []);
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

test('revisores: documentos usam os do modo; código cresce com o risco; Low não roda documentos', () => {
  assert.deepEqual(reviewersFor('spec', 'high'), ['spec-fidelity', 'spec-quality', 'triage', 'verifier']);
  assert.deepEqual(reviewersFor('plan', 'medium'), ['plan', 'triage', 'verifier']);
  assert.deepEqual(reviewersFor('tasks', 'high'), ['tasks', 'triage', 'verifier']);
  assert.throws(() => reviewersFor('spec', 'low'), /Low/);
  assert.deepEqual(reviewersFor('task', 'high'), ['general', 'verifier']);
  assert.deepEqual(reviewersFor('branch', 'low'), ['general', 'verifier']);
  assert.deepEqual(reviewersFor('branch', 'medium'), ['general', 'bugs', 'acceptance', 'tests', 'triage', 'verifier']);
  assert.deepEqual(reviewersFor('staged', 'high'), ['general', 'bugs', 'acceptance', 'tests', 'security', 'triage', 'verifier']);
  assert.deepEqual(reviewersFor('pr', 'low'), ['general', 'pr-threads', 'verifier']);
});

test('rodadas: rN conta desde a última decisão de gdev ou dispensa da etapa', () => {
  const records = [...rounds(2, { findings: [goodFinding({ fingerprint: fp('a') })] }), round(3, 'spec', 1)];
  assert.deepEqual(nextRound(records, 'branch'), { round: 3, exceeded: false });
  assert.deepEqual(nextRound(records, 'plan'), { round: 1, exceeded: false });
  const full = [...rounds(maxRounds, { findings: [goodFinding({ fingerprint: fp('a') })] })];
  assert.deepEqual(nextRound(full, 'branch'), { round: maxRounds + 1, exceeded: true });
  const decided = [...full, decision(maxRounds + 1, { fingerprints: [fp('a')], actor: 'gdev', gdev: 'luvittor', humanApproved: true })];
  assert.deepEqual(nextRound(decided, 'branch'), { round: 1, exceeded: false });
  assert.deepEqual(nextRound([...full, waiver(maxRounds + 1, { stage: 'branch', kind: 'stale' })], 'branch'), { round: 1, exceeded: false });
});
test('rodadas: sem achado aberto, uma nova rodada é sempre permitida', () => {
  assert.deepEqual(nextRound(rounds(maxRounds), 'branch'), { round: maxRounds + 1, exceeded: false });
});

test('sequência: maior número de qualquer arquivo numerado + 1, com 3 dígitos', () => {
  assert.equal(nextSequence([]), 1);
  assert.equal(nextSequence(['001-spec-r1.json', '007-waiver.json', '003-lixo.txt', 'README.md']), 8);
  assert.equal(nextSequence(['999-pr-r1.json']), 1000);
});

const proposal = (changes = {}) => ({
  severity: 'medium', category: 'bug', title: 'Comparação frouxa', location: { path: 'src/app.mjs', startLine: 1, endLine: 1 },
  quote: 'if (a == b) {', evidence: '== converte tipos.', suggestion: 'Usar ===.', preExisting: false, ...changes,
});
test('saída de revisor: aceita achados sem impressão digital e recusa campos do script', () => {
  assert.doesNotThrow(() => validateReviewerOutput({ reviewer: 'bugs', durationMs: 10, findings: [proposal()] }, 'bugs'));
  assert.doesNotThrow(() => validateReviewerOutput({ reviewer: 'verifier', durationMs: 3, tokens: 50, findings: [] }, 'verifier'));
  assert.throws(() => validateReviewerOutput({ reviewer: 'bugs', durationMs: 10, findings: [proposal({ fingerprint: fp('a') })] }, 'bugs'), /fingerprint/);
  assert.throws(() => validateReviewerOutput({ reviewer: 'tests', durationMs: 10, findings: [] }, 'bugs'), /reviewer/);
  assert.throws(() => validateReviewerOutput({ reviewer: 'bugs', findings: [] }, 'bugs'), /durationMs/);
  assert.throws(() => validateReviewerOutput({ reviewer: 'bugs', durationMs: 1, findings: [proposal({ location: { path: '../fora.mjs', startLine: 1, endLine: 1 } })] }, 'bugs'), /path/);
});
test('saída de revisor: linhas da location são conferidas mesmo ao lado de section', () => {
  const out = location => ({ reviewer: 'bugs', durationMs: 1, findings: [proposal({ location: { path: 'spec.md', ...location } })] });
  assert.doesNotThrow(() => validateReviewerOutput(out({ section: 'Escopo' }), 'bugs'));
  assert.doesNotThrow(() => validateReviewerOutput(out({ section: 'Escopo', startLine: 3, endLine: 4 }), 'bugs'));
  assert.throws(() => validateReviewerOutput(out({ section: 'Escopo', startLine: '@org/time <!-- x -->' }), 'bugs'), /startLine/);
  assert.doesNotThrow(() => validateReviewerOutput(out({ section: 'Escopo', startLine: 3 }), 'bugs'));
  assert.throws(() => validateReviewerOutput(out({ section: 'Escopo', startLine: 5, endLine: 2 }), 'bugs'), /endLine/);
  assert.throws(() => validateReviewerOutput(out({ section: 'Escopo', endLine: 2 }), 'bugs'), /endLine/);
});
test('resultado verificado: achados com revisor, descartes e verificações', () => {
  const verified = { independence: 'isolated', checks: {}, findings: [{ ...proposal(), reviewer: 'bugs' }], dropped: [{ reviewer: 'tests', title: 'x', reason: 'não confirmado' }], verifications: [{ fingerprint: fp('a'), result: 'fixed' }] };
  assert.doesNotThrow(() => validateVerified(verified));
  assert.throws(() => validateVerified({ ...verified, independence: 'total' }), /independence/);
  assert.throws(() => validateVerified({ ...verified, findings: [proposal()] }), /reviewer/);
  assert.throws(() => validateVerified({ ...verified, verifications: [{ fingerprint: 'x', result: 'fixed' }] }), /verifications/);
});

test('trecho: encontrado com espaços e quebras diferentes; ausente não', () => {
  const file = 'export function x(a, b) {\r\n  if (a == b) {\r\n    run();\r\n  }\r\n}\r\n';
  assert.equal(quoteFound(file, 'if (a == b) {\n run();'), true);
  assert.equal(quoteFound(file, 'if (a === b) {'), false);
});
test('addedLines: linha adicionada que começa com "++ " não é cabeçalho de arquivo', () => {
  const diff = 'diff --git a/doc.md b/doc.md\n--- a/doc.md\n+++ b/doc.md\n@@ -1,1 +1,3 @@\n texto\n+++ contador\n+linha seguinte\n';
  assert.deepEqual(addedLines(diff).get('doc.md'), ['++ contador', 'linha seguinte']);
  assert.equal(addedLines(diff).size, 1);
});
test('addedLines: nome de arquivo com acento ou espaço, citado pelo git, é decodificado', () => {
  const diff = 'diff --git "a/docs/a\\303\\247\\303\\243o.md" "b/docs/a\\303\\247\\303\\243o.md"\n--- "a/docs/a\\303\\247\\303\\243o.md"\n+++ "b/docs/a\\303\\247\\303\\243o.md"\n@@ -1,1 +1,2 @@\n x\n+novo\n'
    + 'diff --git a/com espaço.md b/com espaço.md\n--- a/com espaço.md\n+++ b/com espaço.md\t\n@@ -1,1 +1,2 @@\n x\n+outro\n';
  const added = addedLines(diff);
  assert.deepEqual(added.get('docs/ação.md'), ['novo']);
  assert.deepEqual(added.get('com espaço.md'), ['outro']);
});
test('pré-existente: trecho que contém linha adicionada pela mudança não é pré-existente', () => {
  const diff = 'diff --git a/src/app.mjs b/src/app.mjs\n--- a/src/app.mjs\n+++ b/src/app.mjs\n@@ -1,2 +1,2 @@\n export const a = 1;\n-export const b = 2;\n+export const b = a == 2;\n';
  const added = addedLines(diff);
  assert.deepEqual(added.get('src/app.mjs'), ['export const b = a == 2;']);
  assert.equal(touchedByChange(added, 'src/app.mjs', 'export const a = 1;\nexport const b = a == 2;'), true);
  assert.equal(touchedByChange(added, 'src/app.mjs', 'export const a = 1;'), false);
  assert.equal(touchedByChange(added, 'src/outro.mjs', 'export const b = a == 2;'), false);
});

test('branchDiffHash: documento só com caixa marcada em relação à base não entra no hash', () => {
  const blobs = { 'base:specs/00001-x/tasks.md': '# T\n\n- [ ] T001 a\n', 'HEAD:specs/00001-x/tasks.md': '# T\n\n- [x] T001 a\n' };
  const fake = changed => (...args) => {
    if (args[0] === 'diff' && args.includes('--name-only')) return changed ? 'specs/00001-x/tasks.md\0' : '';
    if (args[0] === 'diff') return '';
    if (args[0] === 'cat-file') return blobs[args[2]] ?? (() => { throw new Error('ausente'); })();
    throw new Error(args.join(' '));
  };
  assert.equal(branchDiffHash(fake(true), 'base'), branchDiffHash(fake(false), 'base'));
  blobs['HEAD:specs/00001-x/tasks.md'] = '# T\n\n- [x] T001 a mais\n';
  assert.notEqual(branchDiffHash(fake(true), 'base'), branchDiffHash(fake(false), 'base'));
});

test('deriveFindings: um achado repetido mais grave reabre o recusado pelo agente e sobe o aberto; a decisão de gdev fica', () => {
  const id = 'c'.repeat(20);
  const item = (severity, changes = {}) => goodFinding({ fingerprint: id, severity, category: 'bug', ...changes });
  const again = (sequence, severity, changes) => round(sequence, 'branch', sequence, { findings: [item(severity, changes)] });
  const decided = (actor, extra = {}) => ({ schema: 'sdd-review/decision@1', sequence: 2, createdAt: 'x', fingerprints: [id], outcome: 'dismissed', actor, reason: 'r', ...extra });
  const state = records => { const entry = deriveFindings(records).findings.get(id); return [entry.state, entry.finding.severity]; };
  assert.deepEqual(state([again(1, 'low'), decided('agent'), again(3, 'high')]), ['open', 'high']);
  assert.deepEqual(state([again(1, 'low'), decided('agent'), again(3, 'low')]), ['dismissed-by-agent', 'low']);
  assert.deepEqual(state([again(1, 'low'), again(2, 'high')]), ['open', 'high']);
  assert.deepEqual(state([again(1, 'high'), again(2, 'low')]), ['open', 'high']);
  assert.deepEqual(state([again(1, 'low'), decided('gdev', { gdev: 'g', humanApproved: true }), again(3, 'high')]), ['decided-by-gdev', 'low']);
  assert.deepEqual(state([again(1, 'medium', { preExisting: true }), again(2, 'medium', { preExisting: true })]), ['pre-existing', 'medium']);
  assert.deepEqual(state([again(1, 'medium', { preExisting: true }), again(2, 'medium')]), ['open', 'medium']);
});

test('nextRound: o bypass de um gdev também reinicia a contagem de rodadas', () => {
  const rounds = Array.from({ length: 10 }, (_, i) => round(i + 1, 'spec', i + 1, { findings: i ? [] : [goodFinding({ severity: 'high' })] }));
  assert.equal(nextRound(rounds, 'spec').exceeded, true);
  const bypass = { schema: 'sdd-review/waiver@1', sequence: 11, createdAt: 'x', stage: 'all', kind: 'bypass', coversScope: 'all', gdev: 'g', humanApproved: true, reason: 'r' };
  assert.deepEqual(nextRound([...rounds, bypass], 'spec'), { round: 1, exceeded: false });
});

test('lostRecords: aponta registro apagado ou alterado, não o renumerado nem o que não é registro', () => {
  const texts = { old: '{"sequence":1,"a":1}', renumbered: '{"sequence":2,"a":1}', edited: '{"sequence":1,"a":2}' };
  const history = [{ name: '001-spec-r1.json', sha: 'old', where: 'c1' }, { name: 'nota.txt', sha: 'n', where: 'c1' }];
  const lost = (name, sha) => lostRecords(history, name ? [{ name, sha }] : [], where => texts[where ? 'old' : sha]);
  assert.deepEqual(lost('001-spec-r1.json', 'old'), []);
  assert.deepEqual(lost('002-spec-r1.json', 'renumbered'), []);
  assert.match(lost('001-spec-r1.json', 'edited').join(), /001-spec-r1\.json: registro apagado ou alterado/);
  assert.equal(lost().length, 1);
});

test('strayReviewFiles: só registro com nome válido, direto na pasta da própria spec', () => {
  const own = 'specs/00027-x/reviews';
  assert.deepEqual(strayReviewFiles([`${own}/001-spec-r1.json`, `${own}/002-decision.json`, 'src/app.mjs', 'specs/00027-x/spec.md'], '00027'), []);
  for (const file of [`${own}/evil.mjs`, `${own}/001-evil.json`, `${own}/sub/001-spec-r1.json`, 'specs/00099-y/reviews/001-spec-r1.json']) {
    assert.equal(strayReviewFiles([file], '00027').length, 1, file);
  }
});

test('hash do documento: o texto pendente dos templates vira registro de aprovação sem mudar o hash', () => {
  for (const [name, record] of [['spec', 'Aprovada por `luvittor` em 2026-12-30: https://github.com/gaydevs/gaydevs-platform/issues/31'], ['plan', 'Aprovado por `luvittor` em 2026-12-30: https://github.com/gaydevs/gaydevs-platform/issues/31']]) {
    const text = readFileSync(new URL(`../../.specify/templates/overrides/${name}-template.md`, import.meta.url), 'utf8');
    const approved = text.replace(/^Pendente\..*$/m, record);
    assert.notEqual(approved, text, `${name}: o template tem a linha pendente`);
    assert.equal(documentHash(approved), documentHash(text), name);
  }
});

test('revisores: --pr soma pr-threads aos de código; modo ou risco desconhecido é recusado', () => {
  assert.deepEqual(reviewersFor('pr', 'medium'), ['general', 'bugs', 'acceptance', 'tests', 'pr-threads', 'triage', 'verifier']);
  assert.deepEqual(reviewersFor('pr', 'high'), ['general', 'bugs', 'acceptance', 'tests', 'security', 'pr-threads', 'triage', 'verifier']);
  assert.throws(() => reviewersFor('x', 'high'), /Modo desconhecido/);
  assert.throws(() => reviewersFor('branch', 'critical'), /Risco inválido/);
});

test('saída de revisor: caminho absoluto, com letra de unidade ou que sobe de pasta é recusado', () => {
  const out = file => ({ reviewer: 'bugs', durationMs: 1, findings: [proposal({ location: { path: file, startLine: 1, endLine: 1 } })] });
  for (const bad of ['/etc/passwd', 'C:\\Users\\x.md', 'c:x.md', '..\\fora.md', 'a/../../b.md', 'a\\..\\..\\b.md']) {
    assert.throws(() => validateReviewerOutput(out(bad), 'bugs'), /path/, bad);
  }
  assert.doesNotThrow(() => validateReviewerOutput(out('scripts/sdd/a.mjs'), 'bugs'));
});

test('addedLines: hunk com contagem omitida e marcador de fim sem quebra de linha', () => {
  const diff = [
    'diff --git a/one.txt b/one.txt', '--- a/one.txt', '+++ b/one.txt', '@@ -1 +1 @@', '-velho', '+novo valor 1',
    '\\ No newline at end of file',
    'diff --git a/two.txt b/two.txt', '--- a/two.txt', '+++ b/two.txt', '@@ -1,2 +1,2 @@', ' igual', '-antes', '\\ No newline at end of file', '+depois 2', '\\ No newline at end of file', '',
  ].join('\n');
  const added = addedLines(diff);
  assert.deepEqual([...added.keys()], ['one.txt', 'two.txt']);
  assert.equal(added.get('one.txt').length, 1);
  assert.equal(added.get('two.txt').length, 1);
});

test('writeRecord: gravação concorrente com a mesma sequência retira o próprio arquivo e falha', () => {
  const directory = mkdtempSync(nodePath.join(os.tmpdir(), 'sdd-review-twin-'));
  try {
    const waiver = sequence => ({ schema: 'sdd-review/waiver@1', sequence, createdAt: '2026-12-30T12:00:00Z', stage: 'spec', kind: 'missing', coversScope: 'h', gdev: 'luvittor', humanApproved: true, reason: 'Teste.' });
    assert.throws(() => writeRecord(directory, ({ sequence }) => {
      // Another writer takes the same number while this one builds its record.
      writeFileSync(nodePath.join(directory, `${String(sequence).padStart(3, '0')}-decision.json`), '{}');
      return waiver(sequence);
    }), /ao mesmo tempo/);
    assert.deepEqual(readdirSync(directory), ['001-decision.json']);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
