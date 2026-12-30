import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setup, proposal } from './sandbox/review-fixture.mjs';

const strip = ({ reviewer, ...rest }) => rest;

// What the agent has after the reviewers ran: raw/ written by them (no timings) and the answers of triage and verifier.
function prepare(s, proposals = [], meta = {}) {
  const manifest = s.json('review-context', ['--spec']);
  mkdirSync(path.join(manifest.runDir, 'raw'), { recursive: true });
  for (const id of manifest.reviewers.filter(id => !['triage', 'verifier'].includes(id))) {
    const own = proposals.filter(item => item.reviewer === id).map(strip);
    // As the reviewer prompts ask: durationMs 0, replaced by the measured time.
    writeFileSync(path.join(manifest.runDir, 'raw', `${id}.json`), JSON.stringify({ reviewer: id, durationMs: 0, findings: own }));
  }
  const timings = Object.fromEntries(manifest.reviewers.map((id, i) => [id, { durationMs: 100 + i, tokens: 1000 + i, agent: 'claude-code' }]));
  writeFileSync(path.join(manifest.runDir, 'meta.json'), JSON.stringify({
    independence: 'isolated', checks: { tests: 'ok' }, timings, triage: { findings: proposals, dropped: [] },
    verifier: { findings: proposals, dropped: [], verifications: [] }, ...meta,
  }));
  return manifest;
}

test('review-run monta raw/ e verified.json e grava a rodada, com tempos, tokens e a origem de cada achado', t => {
  const s = setup(t);
  const proposed = proposal('spec-quality');
  // The verifier answered with another reviewer name: the origin is the raw output that proposed it.
  const manifest = prepare(s, [proposed], { verifier: { findings: [{ ...proposed, reviewer: 'spec-fidelity' }], dropped: [{ reviewer: 'spec-quality', title: 'Ruído', reason: 'sem evidência' }], verifications: [] } });
  const result = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /1 achado novo/);
  const round = s.reviewJson('001-spec-r1.json');
  assert.equal(round.findings[0].reviewer, 'spec-quality');
  assert.deepEqual(round.checks, { tests: 'ok' });
  const quality = round.reviewers.find(item => item.id === 'spec-quality');
  assert.deepEqual([quality.durationMs > 0, quality.tokens > 0, quality.agent], [true, true, 'claude-code']);
  assert.equal(round.reviewers.find(item => item.id === 'verifier').durationMs > 0, true);
  assert.equal(round.dropped[0].by, 'verifier');
});

test('review-run: dois revisores com o mesmo trecho mantêm o revisor informado; sem ele a rodada é recusada', t => {
  const s = setup(t);
  const first = proposal('spec-fidelity');
  const second = { ...proposal('spec-quality'), location: first.location, quote: first.quote };
  const manifest = prepare(s, [first, second], { verifier: { findings: [{ ...second, reviewer: 'spec-quality' }], dropped: [], verifications: [] } });
  const ok = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(s.read(path.relative(s.repo, path.join(manifest.runDir, 'verified.json')))).findings[0].reviewer, 'spec-quality');
  const again = prepare(s, [first, second], { verifier: { findings: [{ ...second, reviewer: 'plan' }], dropped: [], verifications: [] } });
  const refused = s.cli('review-run', ['--run', again.runDir, '--assemble-only']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /mais de um revisor/);
});

test('review-run: o mesmo revisor com duas propostas do mesmo trecho continua recuperável', t => {
  const s = setup(t);
  const first = proposal('spec-quality');
  const second = { ...first, title: 'Outro título' };
  const manifest = prepare(s, [first, second], { verifier: { findings: [{ ...second, reviewer: 'spec-fidelity' }], dropped: [], verifications: [] } });
  const result = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(s.read(path.relative(s.repo, path.join(manifest.runDir, 'verified.json')))).findings[0].reviewer, 'spec-quality');
});

test('review-run: verifier ou triage sem a lista de achados não valem como resposta vazia', t => {
  const s = setup(t);
  const noFindings = prepare(s, [], { verifier: { dropped: [], verifications: [] } });
  const first = s.cli('review-run', ['--run', noFindings.runDir, '--assemble-only']);
  assert.equal(first.status, 1);
  assert.match(first.stderr, /verifier\.findings/);
  const noTriage = prepare(s, [], { triage: { dropped: [] } });
  const second = s.cli('review-run', ['--run', noTriage.runDir, '--assemble-only']);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /triage\.findings/);
  const explicit = prepare(s, [], { triage: { findings: [] }, verifier: { findings: [] } });
  assert.equal(s.cli('review-run', ['--run', explicit.runDir, '--assemble-only']).status, 0);
});

test('review-run: o descarte do triage vem marcado como do triage', t => {
  const s = setup(t);
  const manifest = prepare(s, [], { triage: { findings: [], dropped: [{ reviewer: 'spec-quality', title: 'Ruído', reason: 'duplicado' }] }, verifier: { findings: [], dropped: [], verifications: [] } });
  const result = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(s.reviewJson('001-spec-r1.json').reviewers.find(item => item.id === 'spec-quality').droppedByTriage, 1);
});

test('review-run recusa quando falta o tempo de um revisor ou a resposta do verifier, sem gravar nada', t => {
  const s = setup(t);
  const manifest = prepare(s);
  const meta = JSON.parse(s.read(path.relative(s.repo, path.join(manifest.runDir, 'meta.json'))));
  delete meta.timings['spec-quality'];
  writeFileSync(path.join(manifest.runDir, 'meta.json'), JSON.stringify(meta));
  const noTiming = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(noTiming.status, 1);
  assert.match(noTiming.stderr, /timings\.spec-quality\.durationMs/);
  delete meta.verifier;
  meta.timings['spec-quality'] = { durationMs: 5 };
  writeFileSync(path.join(manifest.runDir, 'meta.json'), JSON.stringify(meta));
  const noVerifier = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(noVerifier.status, 1);
  assert.match(noVerifier.stderr, /falta a resposta do verifier/);
  assert.deepEqual(s.reviews(), []);
});

test('review-run --assemble-only monta os arquivos sem gravar o registro', t => {
  const s = setup(t);
  const manifest = prepare(s, [proposal('spec-quality')]);
  const result = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(path.join(manifest.runDir, 'verified.json')), true);
  assert.deepEqual(s.reviews(), []);
});

test('review-run repassa a recusa do review-record e o status de erro', t => {
  const s = setup(t);
  const manifest = prepare(s, [proposal('spec-quality', { quote: 'Texto que não está na spec.' })]);
  s.write('specs/00027-technical-fixture-27/spec.md', 'mudou depois do contexto\n');
  s.git('add', '-A'); s.git('commit', '-m', 'muda');
  const result = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /mudou depois do contexto/);
});

test('review-run: achado proposto que não está em findings nem em dropped recusa a rodada; o descarte leva severidade e categoria', t => {
  const s = setup(t);
  const hidden = proposal('spec-fidelity', { severity: 'high', title: 'Escopo diverge', quote: 'Issue: https://example.invalid/27' });
  const manifest = prepare(s, [hidden], { verifier: { findings: [], dropped: [], verifications: [] } });
  const refused = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /spec-fidelity: Escopo diverge/);
  const dropped = prepare(s, [hidden], { verifier: { findings: [], dropped: [{ reviewer: 'spec-fidelity', title: 'Escopo diverge', reason: 'Já tratado na seção Escopo.' }], verifications: [] } });
  const done = s.cli('review-run', ['--run', dropped.runDir]);
  assert.equal(done.status, 0, done.stderr);
  const [item] = s.reviewJson('001-spec-r1.json').dropped;
  assert.deepEqual([item.severity, item.category, item.by], ['high', hidden.category, 'verifier']);
});

test('review-run: meta.checks que não é objeto recusa a rodada, sem gravar registro', t => {
  const s = setup(t);
  for (const checks of ['ok', ['x'], null]) {
    const manifest = prepare(s, [], { checks });
    const result = s.cli('review-run', ['--run', manifest.runDir]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /checks deve ser objeto/);
  }
  assert.deepEqual(s.reviews(), []);
});

test('review-run: o motivo do PR inteiro (incrementalNote) vai para checks.incremental do registro', t => {
  const s = setup(t);
  const manifest = prepare(s, []);
  const file = path.join(manifest.runDir, 'manifest.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), incrementalNote: 'Primeira rodada: o PR inteiro será revisado.' }));
  const result = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(s.reviewJson('001-spec-r1.json').checks.incremental, 'Primeira rodada: o PR inteiro será revisado.');
});

test('review-run: um achado pré-existente no mesmo trecho não contabiliza o introduzido omitido', t => {
  const s = setup(t);
  const quote = 'Issue: https://example.invalid/27';
  const old = proposal('spec-quality', { severity: 'high', category: 'security', title: 'Já existia', quote, preExisting: true });
  const introduced = proposal('spec-fidelity', { severity: 'high', category: 'security', title: 'Introduzido agora', quote, preExisting: false });
  const manifest = prepare(s, [old, introduced], { verifier: { findings: [old], dropped: [], verifications: [] } });
  const refused = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Introduzido agora/);
});

test('review-run: um achado baixo no mesmo trecho não contabiliza o achado alto de segurança omitido', t => {
  const s = setup(t);
  const quote = 'Issue: https://example.invalid/27';
  const low = proposal('spec-fidelity', { severity: 'low', category: 'spec', title: 'Detalhe menor', quote });
  const high = proposal('spec-fidelity', { severity: 'high', category: 'security', title: 'Exposição de dado', quote });
  const manifest = prepare(s, [low, high], { verifier: { findings: [low], dropped: [], verifications: [] } });
  const refused = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Exposição de dado/);
  assert.doesNotMatch(refused.stderr, /Detalhe menor/);
});

test('review-run: achado mantido de outra categoria não contabiliza o omitido, nem com severidade igual ou maior', t => {
  const s = setup(t);
  const quote = 'Issue: https://example.invalid/27';
  const kept = proposal('spec-fidelity', { severity: 'high', category: 'spec', title: 'Escopo diverge', quote });
  const omitted = proposal('spec-fidelity', { severity: 'medium', category: 'security', title: 'Dado exposto', quote });
  const manifest = prepare(s, [kept, omitted], { verifier: { findings: [kept], dropped: [], verifications: [] } });
  const refused = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Dado exposto/);
});

test('review-run: mesmo trecho e categoria em seções diferentes são achados distintos', t => {
  const s = setup(t);
  const quote = 'Issue: https://example.invalid/27';
  const kept = proposal('spec-fidelity', { severity: 'high', category: 'spec', title: 'Escopo diverge', quote });
  const omitted = proposal('spec-fidelity', { severity: 'high', category: 'spec', title: 'Escopo diverge em outra seção', quote });
  kept.location.section = 'Requisitos';
  omitted.location.section = 'Aprovação';
  const manifest = prepare(s, [kept, omitted], { verifier: { findings: [kept], dropped: [], verifications: [] } });
  const refused = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /outra seção/);
});

test('review-run: um descarte só contabiliza uma das propostas de mesmo revisor e título', t => {
  const s = setup(t);
  const first = proposal('spec-fidelity', { severity: 'high', category: 'spec', title: 'Escopo diverge', quote: 'Issue: https://example.invalid/27' });
  const second = proposal('spec-fidelity', { severity: 'high', category: 'security', title: 'Escopo diverge', quote: 'Escopo do trabalho' });
  const manifest = prepare(s, [first, second], { verifier: { findings: [], dropped: [{ reviewer: 'spec-fidelity', title: 'Escopo diverge', reason: 'falso positivo', by: 'verifier' }], verifications: [] } });
  const refused = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /1 achado\(s\) proposto\(s\)/);
});

test('review-run: a proposta mantida não gasta o descarte da outra com o mesmo título', t => {
  const s = setup(t);
  const kept = proposal('spec-fidelity', { severity: 'high', category: 'spec', title: 'Escopo diverge', quote: 'Issue: https://example.invalid/27' });
  const other = proposal('spec-fidelity', { severity: 'low', category: 'security', title: 'Escopo diverge', quote: 'Escopo do trabalho' });
  kept.location.section = 'Requisitos';
  other.location.section = 'Aprovação';
  const manifest = prepare(s, [kept, other], { verifier: { findings: [kept], dropped: [{ reviewer: 'spec-fidelity', title: 'Escopo diverge', reason: 'falso positivo', by: 'verifier' }], verifications: [] } });
  const result = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(result.status, 0, result.stderr);
  const [drop] = JSON.parse(readFileSync(path.join(manifest.runDir, 'verified.json'), 'utf8')).dropped;
  assert.deepEqual([drop.severity, drop.category], ['low', 'security']);
});

test('review-run: um achado mantido não cobre outra proposta com o mesmo título, arquivo e seção', t => {
  const s = setup(t);
  const kept = proposal('spec-fidelity', { severity: 'low', category: 'spec', title: 'Escopo diverge', quote: 'Issue: https://example.invalid/27' });
  const omitted = proposal('spec-fidelity', { severity: 'high', category: 'security', title: 'Escopo diverge', quote: 'Escopo do trabalho' });
  const assembleWith = findings => {
    const manifest = prepare(s, [kept, omitted], { verifier: { findings, dropped: [], verifications: [] } });
    return s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  };
  for (const finding of [kept, { ...kept, category: 'consistency' }]) {
    const refused = assembleWith([finding]);
    assert.equal(refused.status, 1, `${finding.category}: ${refused.stdout}`);
    assert.match(refused.stderr, /1 achado\(s\) proposto\(s\)/);
  }
});

test('review-run: um achado reclassificado, com o mesmo título e lugar, continua contabilizando a sua proposta', t => {
  const s = setup(t);
  const original = proposal('spec-fidelity', { severity: 'medium', category: 'security', title: 'Escopo diverge', quote: 'Issue: https://example.invalid/27' });
  const manifest = prepare(s, [original], { verifier: { findings: [{ ...original, category: 'spec' }], dropped: [], verifications: [] } });
  const result = s.cli('review-run', ['--run', manifest.runDir, '--assemble-only']);
  assert.equal(result.status, 0, result.stderr);
});

test('review-run: sem a resposta do triage a rodada é recusada', t => {
  const s = setup(t);
  const manifest = prepare(s, [], { triage: undefined });
  const result = s.cli('review-run', ['--run', manifest.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /falta a resposta do triage/);
  assert.deepEqual(s.reviews(), []);
});

test('review-run: a proposta mais grave do mesmo trecho não some atrás da mais leve; o verifier pode reclassificar a própria', t => {
  const s = setup(t);
  const quote = 'Issue: https://example.invalid/27';
  const low = proposal('spec-quality', { severity: 'low', title: 'Detalhe menor', quote });
  const high = proposal('spec-fidelity', { severity: 'high', title: 'Escopo diverge', quote });
  const run = (proposals, verifier) => s.cli('review-run', ['--run', prepare(s, proposals, { verifier }).runDir, '--assemble-only']);
  const refused = run([low, high], { findings: [low] });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /spec-fidelity: Escopo diverge/);
  assert.equal(run([low, high], { findings: [low], dropped: [{ reviewer: 'spec-fidelity', title: 'Escopo diverge', reason: 'Só o detalhe procede.' }] }).status, 0);
  assert.equal(run([low, high], { findings: [high] }).status, 0);
  assert.equal(run([high], { findings: [{ ...high, severity: 'medium' }] }).status, 0);
});

test('review-run: chamado por um link simbólico, ainda roda (a guarda compara o caminho real)', t => {
  const s = setup(t);
  const link = path.join(s.base, 'review-run-link.mjs');
  try { symlinkSync(path.join(s.repo, 'scripts/sdd/review-run.mjs'), link); } catch (error) { t.skip(`sem link simbólico aqui: ${error.code}`); return; }
  const result = s.run(process.execPath, [link, '--run', path.join(s.base, 'nao-existe')], s.repo);
  // It ran: a missing run is refused with a message, instead of a silent exit.
  assert.notEqual(result.status, 0);
  assert.ok(result.stderr.trim(), 'o script rodou e explicou a recusa');
});

test('review-run: medida ou campo desconhecido em raw/ é recusado, em vez de sumir', t => {
  for (const [extra, message] of [[{ tokens: 999 }, /tokens vão em meta\.json/], [{ durationMs: 1234 }, /durationMs vão em meta\.json/], [{ notas: 'x' }, /notas vão em meta\.json/], [{ reviewer: 'outro' }, /reviewer deve ser/]]) {
    const s = setup(t);
    const manifest = prepare(s);
    const file = path.join(manifest.runDir, 'raw', 'spec-quality.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...extra }));
    const result = s.cli('review-run', ['--run', manifest.runDir]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
    assert.deepEqual(s.reviews(), []);
  }
});
