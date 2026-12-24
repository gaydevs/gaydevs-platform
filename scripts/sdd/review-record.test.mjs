import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setup, dir, specText, proposal } from './sandbox/review-fixture.mjs';
import { sandbox } from './sandbox/index.mjs';
import { maxRounds } from './review-core.mjs';

test('review-record grava a rodada da spec, e o review-check passa a ver a spec revisada', t => {
  const s = setup(t);
  assert.match(s.report(['--stage', 'plan']).blocking.join('\n'), /spec: revisão faltante/);
  const { manifest, result } = s.round('--spec', { findings: [proposal('spec-quality', { severity: 'low' })] });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /001-spec-r1\.json/);
  assert.match(result.stdout, /1 achado informativo/);
  assert.match(result.stdout, /1 achado novo/);
  assert.deepEqual(s.reviews(), ['001-spec-r1.json']);
  const round = s.reviewJson('001-spec-r1.json');
  assert.equal(round.sequence, 1);
  assert.equal(round.round, 1);
  assert.equal(round.risk, 'high');
  assert.deepEqual(round.scope, manifest.scope);
  assert.equal(round.independence, 'isolated');
  assert.deepEqual(round.reviewers.map(item => [item.id, item.ran, item.independent, item.rawFindings]), [
    ['spec-fidelity', true, true, 0], ['spec-quality', true, true, 1], ['triage', true, true, 0], ['verifier', true, true, 0],
  ]);
  assert.equal(round.findings.length, 1);
  assert.match(round.findings[0].fingerprint, /^[0-9a-f]{20}$/);
  assert.equal(round.findings[0].reviewer, 'spec-quality');
  const report = s.report(['--stage', 'plan']);
  assert.equal(report.status, 0, report.blocking.join('\n'));
  assert.deepEqual(report.stages, { spec: 'ok' });
});

test('review-record descarta achado cujo trecho não existe no conteúdo revisado', t => {
  const s = setup(t);
  const { result } = s.round('--spec', { findings: [proposal('spec-quality', { quote: 'Texto que não está na spec.' })] });
  assert.equal(result.status, 0, result.stderr);
  const round = s.reviewJson('001-spec-r1.json');
  assert.deepEqual(round.findings, []);
  assert.equal(round.dropped.length, 1);
  assert.equal(round.dropped[0].reviewer, 'spec-quality');
  assert.match(round.dropped[0].reason, /trecho não encontrado/);
  assert.equal(round.reviewers.find(item => item.id === 'spec-quality').droppedByVerifier, 0);
});

test('review-record não reporta de novo um achado já registrado e conta a rodada', t => {
  const s = setup(t);
  s.round('--spec', { findings: [proposal('spec-quality')] });
  const { result } = s.round('--spec', { findings: [proposal('spec-fidelity', { quote: '  O comando   revisa\na spec. ' })] });
  assert.equal(result.status, 0, result.stderr);
  const second = s.reviewJson('002-spec-r2.json');
  assert.deepEqual(second.findings, []);
  assert.match(result.stdout, /0 achados novos/);
});

test('review-record registra correção confirmada e recusa verificação de achado que não está aberto', t => {
  const s = setup(t);
  s.round('--spec', { findings: [proposal('spec-quality')] });
  const id = s.reviewJson('001-spec-r1.json').findings[0].fingerprint;
  s.write(`${dir}/spec.md`, specText({ body: 'O comando revisa spec, plan e tasks.' }));
  const fixed = s.round('--spec', { verifications: [{ fingerprint: id, result: 'fixed' }] });
  assert.equal(fixed.result.status, 0, fixed.result.stderr);
  const again = s.round('--spec', { verifications: [{ fingerprint: id, result: 'still-present' }] });
  assert.equal(again.result.status, 1);
  assert.match(again.result.stderr, /não está aberto/);
  const unknown = s.round('--spec', { verifications: [{ fingerprint: 'f'.repeat(20), result: 'fixed' }] });
  assert.equal(unknown.result.status, 1);
  assert.deepEqual(s.reviews(), ['001-spec-r1.json', '002-spec-r2.json']);
});

test('review-record: achado corrigido que volta é gravado de novo e reabre, e o contexto não o lista como conhecido', t => {
  const s = setup(t);
  s.round('--spec', { findings: [proposal('spec-quality')] });
  const id = s.reviewJson('001-spec-r1.json').findings[0].fingerprint;
  const original = readFileSync(path.join(s.repo, dir, 'spec.md'), 'utf8');
  s.write(`${dir}/spec.md`, specText({ body: 'O comando revisa spec, plan e tasks.' }));
  s.round('--spec', { verifications: [{ fingerprint: id, result: 'fixed' }] });
  s.write(`${dir}/spec.md`, original);
  const back = s.round('--spec', { findings: [proposal('spec-quality')] });
  assert.deepEqual(JSON.parse(readFileSync(path.join(back.manifest.runDir, 'findings.json'), 'utf8')), [], 'o achado corrigido não é listado como conhecido');
  assert.equal(back.result.status, 0, back.result.stderr);
  assert.match(back.result.stdout, /1 achado novo, 1 aberto/);
  assert.deepEqual(s.reviewJson('003-spec-r3.json').findings.map(item => item.fingerprint), [id]);
});

test('review-record recusa quando o artefato mudou depois do contexto', t => {
  const s = setup(t);
  const manifest = s.json('review-context', ['--spec']);
  s.fill(manifest);
  s.write(`${dir}/spec.md`, specText({ body: 'Outro texto.' }));
  const result = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /mudou depois do contexto/);
  assert.deepEqual(s.reviews(), []);
});

test('review-record recusa rodada sem a saída de algum revisor ou com saída inválida', t => {
  const s = setup(t);
  const missing = s.json('review-context', ['--spec']);
  s.fill(missing, { skip: ['spec-fidelity'] });
  const result = s.cli('review-record', ['--run', missing.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /spec-fidelity/);
  const invalid = s.json('review-context', ['--spec']);
  s.fill(invalid);
  const { reviewer, ...withoutReviewer } = proposal('spec-quality');
  writeFileSync(path.join(invalid.runDir, 'raw', 'spec-quality.json'), JSON.stringify({ reviewer, durationMs: 1, findings: [{ ...withoutReviewer, fingerprint: 'a'.repeat(20) }] }));
  const bad = s.cli('review-record', ['--run', invalid.runDir]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /fingerprint/);
  assert.deepEqual(s.reviews(), []);
});

test('review-record recusa achado de revisor fora da rodada', t => {
  const s = setup(t);
  const { result } = s.round('--spec', { findings: [proposal('security')] });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /security/);
});

test('review-record recusa a rodada depois do teto de custo com achado bloqueante aberto, até uma decisão de gdev', t => {
  const s = setup(t);
  s.round('--spec', { findings: [proposal('spec-quality')] });
  for (let i = 1; i < maxRounds; i += 1) assert.equal(s.round('--spec').result.status, 0);
  const over = s.round('--spec');
  assert.equal(over.result.status, 1);
  assert.match(over.result.stderr, new RegExp(`${maxRounds} rodadas com achados bloqueantes`));
  const id = s.reviewJson('001-spec-r1.json').findings[0].fingerprint;
  const decided = s.cli('review-decide', ['--fingerprint', id, '--outcome', 'accepted-risk', '--reason', 'Risco aceito.', '--gdev', 'luvittor', '--human-approved']);
  assert.equal(decided.status, 0, decided.stderr);
  const after = s.round('--spec');
  assert.equal(after.result.status, 0, after.result.stderr);
  assert.equal(s.reviews().at(-1), `${String(maxRounds + 2).padStart(3, '0')}-spec-r1.json`);
});

test('review-record: achado baixo aberto não conta para o teto de rodadas', t => {
  const s = setup(t);
  s.round('--spec', { findings: [proposal('spec-quality', { severity: 'low' })] });
  for (let i = 1; i <= maxRounds; i += 1) assert.equal(s.round('--spec').result.status, 0);
});

test('review-record registra o funil por revisor e o agente, o modelo e o esforço', t => {
  const s = setup(t);
  const meta = { agent: 'claude-code', model: 'modelo-teste', effort: 'high', tokens: 1200 };
  const dropped = [
    { reviewer: 'spec-fidelity', title: 'ruído', reason: 'sem impacto', by: 'triage' },
    { reviewer: 'spec-quality', title: 'não confirmado', reason: 'o verifier refutou', by: 'verifier' },
    { reviewer: 'spec-quality', title: 'sem origem', reason: 'formato anterior ao campo by' },
  ];
  const first = s.round('--spec', { meta, dropped, findings: [proposal('spec-quality'), proposal('spec-quality', { quote: 'trecho que não existe', title: 'Inventado' })] });
  assert.equal(first.result.status, 0, first.result.stderr);
  const quality = s.reviewJson('001-spec-r1.json').reviewers.find(item => item.id === 'spec-quality');
  assert.deepEqual({ ...quality, id: undefined, independent: undefined, durationMs: undefined },
    { id: undefined, ran: true, independent: undefined, rawFindings: 2, droppedByTriage: 0, droppedByVerifier: 2, droppedByQuote: 1, duplicates: 0, durationMs: undefined, ...meta });
  const fidelity = s.reviewJson('001-spec-r1.json').reviewers.find(item => item.id === 'spec-fidelity');
  assert.equal(fidelity.droppedByTriage, 1);
  assert.equal(fidelity.droppedByVerifier, 0);
  assert.equal(s.reviewJson('001-spec-r1.json').dropped.find(item => item.title === 'Inventado').by, 'quote');
  const second = s.round('--spec', { findings: [proposal('spec-quality')] });
  assert.equal(second.result.status, 0, second.result.stderr);
  const again = s.reviewJson('002-spec-r2.json').reviewers.find(item => item.id === 'spec-quality');
  assert.equal(again.duplicates, 1, 'o mesmo achado já registrado conta como duplicado');
  assert.equal(again.agent, undefined, 'sem informar, o agente não é inventado');
});

test('review-record recusa agente, modelo ou esforço inválidos e descarte com origem desconhecida', t => {
  const s = setup(t);
  assert.equal(s.round('--spec', { meta: { model: '' } }).result.status, 1);
  assert.equal(s.round('--spec', { meta: { effort: 3 } }).result.status, 1);
  const bad = s.round('--spec', { dropped: [{ reviewer: 'spec-quality', title: 'x', reason: 'y', by: 'alguem' }] });
  assert.equal(bad.result.status, 1);
  assert.match(bad.result.stderr, /by: triage ou verifier/);
  assert.deepEqual(s.reviews(), []);
});

test('review-record grava a 4ª rodada quando a etapa não tem achado aberto', t => {
  const s = setup(t);
  s.round('--spec', { findings: [proposal('spec-quality')] });
  const id = s.reviewJson('001-spec-r1.json').findings[0].fingerprint;
  const second = s.round('--spec', { verifications: [{ fingerprint: id, result: 'fixed' }] });
  assert.equal(second.result.status, 0, second.result.stderr);
  s.round('--spec');
  const fourth = s.round('--spec');
  assert.equal(fourth.result.status, 0, fourth.result.stderr);
  assert.deepEqual(s.reviews(), ['001-spec-r1.json', '002-spec-r2.json', '003-spec-r3.json', '004-spec-r4.json']);
});

test('review-record em código: trecho alterado pela branch nunca é pré-existente', t => {
  const s = setup(t, { risk: 'Low' });
  s.write('src/app.mjs', 'export const keep = 1;\n');
  s.commit('base app', 'src/app.mjs');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.write('src/app.mjs', 'export const keep = 1;\nexport const added = keep == 1;\n');
  s.commit('change app', 'src/app.mjs');
  const code = changes => ({ reviewer: 'general', severity: 'low', category: 'quality', title: 'Comparação',
    location: { path: 'src/app.mjs', startLine: 1, endLine: 2 }, evidence: 'x', suggestion: 'y', preExisting: true, ...changes });
  const { result } = s.round('--branch', { findings: [
    code({ quote: 'export const added = keep == 1;' }),
    code({ quote: 'export const keep = 1;', title: 'Nome' }),
  ] });
  assert.equal(result.status, 0, result.stderr);
  const round = s.reviewJson('001-branch-r1.json');
  assert.deepEqual(round.findings.map(item => [item.title, item.preExisting]), [['Comparação', false], ['Nome', true]]);
});

test('review-record de código confere o trecho no commit revisado, não na árvore de trabalho', t => {
  const s = setup(t, { risk: 'Low' });
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  const manifest = s.json('review-context', ['--branch']);
  s.fill(manifest, { findings: [{ reviewer: 'general', severity: 'low', category: 'quality', title: 'Nome',
    location: { path: 'src/app.mjs', startLine: 1, endLine: 1 }, quote: 'export const value = 1;', evidence: 'x', suggestion: 'y', preExisting: false }] });
  s.write('src/app.mjs', 'export const value = 2;\n');
  const result = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(result.status, 1, 'a árvore suja também é recusada');
  s.write('src/app.mjs', 'export const value = 1;\n');
  const recorded = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(recorded.status, 0, recorded.stderr);
  assert.equal(s.reviewJson('001-branch-r1.json').findings.length, 1);
});

test('review-record fora de branch SDD não versiona e deixa o registro na pasta da rodada', t => {
  const s = sandbox(t);
  writeFileSync(path.join(s.repo, 'app.mjs'), 'export const staged = 1;\n');
  s.git('add', '--', 'app.mjs');
  const manifest = JSON.parse(s.cli('review-context', ['--staged']).stdout);
  for (const id of manifest.reviewers) writeFileSync(path.join(manifest.runDir, 'raw', `${id}.json`), JSON.stringify({ reviewer: id, durationMs: 1, findings: [] }));
  writeFileSync(path.join(manifest.runDir, 'verified.json'), JSON.stringify({ independence: 'reduced', checks: {}, findings: [], dropped: [], verifications: [] }));
  const result = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /não versionad/);
  const record = JSON.parse(readFileSync(path.join(manifest.runDir, 'record.json'), 'utf8'));
  assert.equal(record.stage, 'staged');
  assert.equal(record.independence, 'reduced');
  assert.equal(existsSync(path.join(s.repo, 'specs/00027-technical-fixture-27')), false);
});

test('review-record não sobrescreve nem reaproveita números de registros existentes', t => {
  const s = setup(t);
  const pending = s.json('review-context', ['--spec']);
  s.fill(pending);
  s.round('--spec');
  s.write(`${dir}/reviews/007-lixo.txt`, 'x');
  const context = s.cli('review-context', ['--spec']);
  assert.equal(context.status, 1, 'arquivo fora do padrão bloqueia uma nova rodada');
  assert.match(context.stderr, /007-lixo\.txt/);
  const record = s.cli('review-record', ['--run', pending.runDir]);
  assert.equal(record.status, 1, 'e também a gravação de uma rodada já montada');
  assert.match(record.stderr, /Corrija/);
  unlinkSync(path.join(s.repo, dir, 'reviews/007-lixo.txt'));
  assert.equal(s.round('--spec').result.status, 0);
  assert.deepEqual(s.reviews(), ['001-spec-r1.json', '002-spec-r2.json']);
});

test('review-record recusa --branch quando um commit chega depois do contexto', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  const manifest = s.json('review-context', ['--branch']);
  s.fill(manifest);
  s.write('src/more.mjs', 'export const more = 2;\n');
  s.commit('more', 'src/more.mjs');
  const result = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /mudou depois do contexto/);
  assert.deepEqual(s.reviews(), []);
});

test('review-record --branch grava quando só a develop andou depois do contexto (o diff é o mesmo)', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const value = 1;\n');
  s.commit('app', 'src/app.mjs');
  const manifest = s.json('review-context', ['--branch']);
  s.fill(manifest);
  // A fetch moves origin/develop to a commit the branch does not have.
  const branch = s.git('rev-parse', '--abbrev-ref', 'HEAD').trim();
  s.git('switch', '-q', '-c', 'outro-trabalho', 'refs/remotes/origin/develop');
  s.write('docs/other.md', 'outra mudança\n');
  s.commit('develop advances', 'docs/other.md');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.git('switch', '-q', branch);
  const result = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(s.reviews().filter(name => name.includes('-branch-')).length, 1);
});

test('review-record: em rodada de documento o preExisting declarado pelo revisor não vale', t => {
  const s = setup(t);
  const { result } = s.round('--spec', { findings: [proposal('spec-fidelity', { severity: 'high', title: 'Escopo diverge', quote: 'Issue: https://example.invalid/27', preExisting: true })] });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(s.reviewJson('001-spec-r1.json').findings[0].preExisting, false);
  assert.equal(s.report(['--stage', 'plan']).status, 2, 'o achado alto continua bloqueando');
});

test('review-record: a mesma pasta de rodada não é gravada duas vezes', t => {
  const s = setup(t);
  const { manifest, result } = s.round('--spec', { findings: [proposal('spec-quality')] });
  assert.equal(result.status, 0, result.stderr);
  const before = readFileSync(path.join(manifest.runDir, 'record.json'), 'utf8');
  const again = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /já foi gravada/);
  assert.deepEqual(s.reviews(), ['001-spec-r1.json']);
  assert.equal(readFileSync(path.join(manifest.runDir, 'record.json'), 'utf8'), before);
});

test('review-record: no mesmo trecho, o achado que a mudança introduziu não some atrás do pré-existente, em qualquer ordem', t => {
  const code = changes => ({ severity: 'high', category: 'security', title: 'Chamador expõe o token',
    location: { path: 'src/app.mjs', startLine: 1, endLine: 1 }, quote: 'export const keep = 1;', evidence: 'x', suggestion: 'y', ...changes });
  const old = code({ reviewer: 'general', preExisting: true });
  const introduced = code({ reviewer: 'security', preExisting: false });
  for (const findings of [[old, introduced], [introduced, old]]) {
    const s = setup(t);
    s.write('src/app.mjs', 'export const keep = 1;\n');
    s.commit('base app', 'src/app.mjs');
    s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
    s.write('src/app.mjs', 'export const keep = 1;\nexport const exposed = keep;\n');
    s.commit('change app', 'src/app.mjs');
    const { result } = s.round('--branch', { findings });
    assert.equal(result.status, 0, result.stderr);
    const round = s.reviewJson(s.reviews().find(name => name.includes('-branch-')));
    assert.deepEqual(round.findings.map(item => [item.severity, item.preExisting]), [['high', false]]);
  }
});

test('review-record: no mesmo trecho fica o achado mais grave, em qualquer ordem', t => {
  const low = proposal('spec-quality', { severity: 'low', title: 'Detalhe' });
  const high = proposal('spec-fidelity', { severity: 'high', title: 'Escopo diverge' });
  for (const findings of [[low, high], [high, low]]) {
    const s = setup(t);
    const { result } = s.round('--spec', { findings });
    assert.equal(result.status, 0, result.stderr);
    const record = s.reviewJson('001-spec-r1.json');
    assert.deepEqual(record.findings.map(item => item.title), ['Escopo diverge']);
    assert.equal(record.reviewers.find(item => item.id === 'spec-quality').duplicates, 1);
  }
});

test('review-record: o achado recusado pelo agente que volta mais grave é gravado e reaberto', t => {
  const s = setup(t);
  assert.equal(s.round('--spec', { findings: [proposal('spec-quality', { severity: 'low' })] }).result.status, 0);
  const id = s.reviewJson('001-spec-r1.json').findings[0].fingerprint;
  assert.equal(s.cli('review-decide', ['--fingerprint', id, '--outcome', 'dismissed', '--reason', 'Detalhe.']).status, 0);
  assert.equal(s.round('--spec', { findings: [proposal('spec-quality', { severity: 'high' })] }).result.status, 0);
  assert.match(s.report().blocking.join('\n'), new RegExp(`achado aberto ${id} \\(high`));
});

test('review-record: o que a branch introduziu e a revisão de task chamou de pré-existente bloqueia na revisão da branch', t => {
  const s = setup(t);
  s.write('src/app.mjs', 'export const b = a == 1;\n');
  s.commit('T001', 'src/app.mjs');
  assert.equal(s.round('--task', {}, ['T001']).result.status, 0);
  s.write('src/other.mjs', 'export const c = 1;\n');
  s.commit('T002', 'src/other.mjs');
  const bug = preExisting => ({ reviewer: 'general', severity: 'medium', category: 'bug', title: 'Comparação frouxa',
    location: { path: 'src/app.mjs', startLine: 1, endLine: 1 }, quote: 'export const b = a == 1;', evidence: 'x', suggestion: 'y', preExisting });
  assert.equal(s.round('--task', { findings: [bug(true)] }, ['T002']).result.status, 0);
  assert.doesNotMatch(s.report().blocking.join('\n'), /achado aberto/);
  const { manifest, result } = s.round('--branch', { findings: [bug(true)] });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(path.join(manifest.runDir, 'findings.json'), 'utf8')), [], 'os revisores da branch não recebem o pré-existente como conhecido');
  assert.match(s.report().blocking.join('\n'), /achado aberto [0-9a-f]{20} \(medium, bug\)/);
});

test('review-record --staged confere o trecho no índice e recusa o que mudou depois do contexto', t => {
  const s = setup(t);
  s.write('src/new.mjs', 'export const staged = 1;\n');
  s.git('add', '--', 'src/new.mjs');
  s.write('src/new.mjs', 'export const working = 2;\n');
  const item = { reviewer: 'general', severity: 'low', category: 'quality', title: 'Nome', location: { path: 'src/new.mjs', startLine: 1, endLine: 1 },
    quote: 'export const staged = 1;', evidence: 'x', suggestion: 'y', preExisting: false };
  const { result } = s.round('--staged', { findings: [item] });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(s.reviewJson('001-staged-r1.json').findings.map(found => found.title), ['Nome']);
  const manifest = s.json('review-context', ['--staged']);
  s.fill(manifest);
  s.git('add', '--', 'src/new.mjs');
  assert.match(s.cli('review-record', ['--run', manifest.runDir]).stderr, /mudou depois do contexto/);
});

test('review-record: diff.noprefix e diff.mnemonicPrefix do usuário não mudam o que conta como alterado', t => {
  for (const key of ['diff.noprefix', 'diff.mnemonicPrefix']) {
    const s = setup(t, { risk: 'Low' });
    s.git('config', key, 'true');
    s.write('src/app.mjs', 'export const added = 1;\n');
    s.commit('app', 'src/app.mjs');
    const { result } = s.round('--branch', { findings: [{ reviewer: 'general', severity: 'medium', category: 'bug', title: 'Novo',
      location: { path: 'src/app.mjs', startLine: 1, endLine: 1 }, quote: 'export const added = 1;', evidence: 'x', suggestion: 'y', preExisting: true }] });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(s.reviewJson('001-branch-r1.json').findings[0].preExisting, false, key);
  }
});

test('review-record --branch incremental: o que a branch introduziu antes da rodada anterior continua não pré-existente', t => {
  const s = setup(t, { risk: 'Low' });
  s.write('src/app.mjs', 'export const keep = 1;\n');
  s.commit('base app', 'src/app.mjs');
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.write('src/app.mjs', 'export const keep = 1;\nexport const added = keep == 1;\n');
  s.commit('change app', 'src/app.mjs');
  assert.equal(s.round('--branch').result.status, 0);
  s.commit('record', dir);
  s.write('src/more.mjs', 'export const more = 2;\n');
  s.commit('more', 'src/more.mjs');
  const { manifest, result } = s.round('--branch', { findings: [{ reviewer: 'general', severity: 'low', category: 'quality', title: 'Comparação frouxa',
    location: { path: 'src/app.mjs', startLine: 2, endLine: 2 }, quote: 'export const added = keep == 1;', evidence: 'x', suggestion: 'y', preExisting: true }] });
  assert.equal(result.status, 0, result.stderr);
  assert.match(manifest.incrementalNote, /revisão incremental/);
  const round = s.reviewJson(s.reviews().filter(name => name.includes('-branch-')).at(-1));
  assert.deepEqual(round.findings.map(item => item.preExisting), [false]);
});
