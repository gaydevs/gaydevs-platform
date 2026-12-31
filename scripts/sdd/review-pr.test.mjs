import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setup, dir, appFile, appText } from './sandbox/review-fixture.mjs';

const repo = 'repos/gaydevs/gaydevs-platform';
const code = (reviewer, changes = {}) => ({
  reviewer, severity: 'medium', category: 'bug', title: 'Comparação frouxa',
  location: { path: 'src/app.mjs', startLine: 2, endLine: 2 }, quote: 'export const b = a == 1;',
  evidence: 'O `==` converte tipos.', suggestion: 'Use ===.', preExisting: false, ...changes,
});
const fileLevel = (reviewer, changes = {}) => code(reviewer, { severity: 'low', category: 'tests', title: 'Constante sem teste', location: { path: 'src/app.mjs', startLine: 90, endLine: 90 }, quote: 'export const c = 3;', ...changes });
const outside = (reviewer, changes = {}) => code(reviewer, { severity: 'low', category: 'quality', title: 'Texto fora do PR', location: { path: 'docs/outside.md', section: 'Intro' }, quote: 'texto fora do PR', ...changes });
const contents = { 'src/app.mjs': appText, 'docs/outside.md': 'texto fora do PR\n' };

function publish(s, fill = {}, extra = ['101']) {
  const { manifest, result } = s.round('--pr', fill, extra);
  assert.equal(result.status, 0, result.stderr);
  const posted = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(posted.status, 0, posted.stderr);
  return { manifest, output: posted.stdout };
}
const writes = s => s.mutations();
const comments = s => s.state().comments[101] ?? [];
const sequence = (s, name) => s.reviewJson(`${name}.json`);

test('review-pr: comentário de linha, de arquivo e item do resumo, numa review COMMENT', t => {
  const s = setup(t);
  s.pull({ contents });
  const { output } = publish(s, { findings: [code('bugs'), fileLevel('general'), outside('general')] });
  assert.match(output, /2 comentários publicados \(1 em linha, 1 em arquivo\), 1 no resumo/);
  const reviews = writes(s).filter(call => call.endpoint === `${repo}/pulls/101/reviews`);
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].body.event, 'COMMENT');
  assert.equal(reviews[0].body.commit_id, 'head-101');
  assert.equal(reviews[0].body.comments.length, 1, 'a comment on a file does not go in the review batch');
  const [line] = reviews[0].body.comments;
  assert.deepEqual({ path: line.path, line: line.line, side: line.side }, { path: 'src/app.mjs', line: 2, side: 'RIGHT' });
  const fileCalls = writes(s).filter(call => call.endpoint === `${repo}/pulls/101/comments`);
  assert.equal(fileCalls.length, 1);
  const file = fileCalls[0].body;
  assert.equal(file.subject_type, 'file');
  assert.equal(file.commit_id, 'head-101');
  assert.equal(file.line, undefined);
  const record = sequence(s, '001-pr-r1');
  const ids = Object.fromEntries(record.findings.map(finding => [finding.title, finding.fingerprint]));
  assert.match(line.body, new RegExp(`<!-- sdd-review:finding ${ids['Comparação frouxa']} -->`));
  assert.match(file.body, new RegExp(`<!-- sdd-review:finding ${ids['Constante sem teste']} -->`));
  assert.equal(comments(s).length, 1);
  const [summary] = comments(s);
  assert.match(summary.body, /<!-- sdd-review:summary \{"headSha":"head-101","patchHash":"[0-9a-f]{64}","sequence":1\} -->/);
  assert.match(summary.body, new RegExp(`<!-- sdd-review:finding ${ids['Texto fora do PR']} -->`), 'o item fora do diff leva o marcador no resumo');
  assert.match(summary.body, /Fora do diff do PR/);
  assert.equal(record.scope.number, 101);
  assert.equal(record.scope.incrementalFrom, null);
  assert.ok(record.reviewers.some(reviewer => reviewer.id === 'pr-threads'));
  assert.deepEqual(record.checks.ci.failing, []);
});

test('review-record --pr: arquivo acima de 1 MB é lido pelo blob e o achado não é descartado', t => {
  const s = setup(t);
  s.pull({ contents });
  s.change(state => { state.largeFiles = ['head-101:src/app.mjs']; });
  const { manifest, result } = s.round('--pr', { findings: [code('bugs')] }, ['101']);
  assert.equal(result.status, 0, result.stderr);
  const record = s.reviewJson(path.basename(manifest.recordName ?? '001-pr-r1.json'));
  assert.deepEqual(record.findings.map(finding => finding.title), ['Comparação frouxa']);
  assert.deepEqual(record.dropped, []);
});

test('review-pr: rodada repetida sem push não reposta nada e o resumo não é duplicado', t => {
  const s = setup(t);
  s.pull({ contents });
  const findings = [code('bugs'), fileLevel('general')];
  publish(s, { findings });
  const before = writes(s).length;
  const refused = s.cli('review-context', ['--pr', '101']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Não há commits novos/);
  const { output } = publish(s, { findings }, ['101', '--full']);
  assert.match(output, /0 comentários publicados/);
  assert.match(output, /resumo novo publicado/);
  assert.equal(writes(s).length, before + 1, 'a segunda rodada só posta o resumo dela, sem editar o da primeira');
  assert.match(comments(s).at(-1).body, /"sequence":2\} -->/);
  assert.match(comments(s)[0].body, /"sequence":1\} -->/, 'o resumo da primeira rodada fica como estava');
  assert.equal(comments(s).length, 2);
  const second = sequence(s, '002-pr-r2');
  assert.equal(second.findings.length, 0);
  assert.equal(second.reviewers.find(reviewer => reviewer.id === 'bugs').duplicates, 1);
});

test('review-pr: thread resolvida não é repostada', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs')] });
  s.change(state => { state.threads[101][0].isResolved = true; });
  const before = writes(s).length;
  publish(s, { findings: [code('bugs')] }, ['101', '--full']);
  assert.equal(writes(s).length, before + 1, 'só a edição do resumo');
  assert.equal(s.state().reviewComments[101].length, 1);
});

test('review-pr: repetir a publicação da mesma rodada não escreve nada, nem depois do push só dos registros', t => {
  const s = setup(t);
  s.pull({ contents });
  const { manifest } = publish(s, { findings: [code('bugs')] });
  const before = writes(s).length;
  const again = () => s.cli('review-pr', ['--run', manifest.runDir]);
  assert.match(again().stdout, /resumo já estava atualizado/);
  s.change(state => {
    state.pulls[101].head.sha = 'head-102';
    state.pullFiles[101].push({ filename: `${dir}/reviews/001-pr-r1.json`, status: 'added', patch: '@@ -0,0 +1 @@\n+{}' });
  });
  const afterPush = again();
  assert.equal(afterPush.status, 0, afterPush.stderr);
  assert.equal(writes(s).length, before);
});

test('review-pr: PR fechado ou mergeado não recebe nada', t => {
  const s = setup(t);
  s.pull({ contents });
  const { manifest, result } = s.round('--pr', { findings: [code('bugs')] }, ['101']);
  assert.equal(result.status, 0, result.stderr);
  s.change(state => { state.pulls[101].state = 'closed'; });
  const posted = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(posted.status, 0, posted.stderr);
  assert.match(posted.stdout, /fechado ou mergeado: nada foi publicado/);
  assert.deepEqual(writes(s), []);
  const again = s.cli('review-context', ['--pr', '101']);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /fechado ou mergeado/);
  s.change(state => { Object.assign(state.pulls[101], { state: 'closed', merged: true, merged_at: '2026-01-01T00:00:00Z', merge_commit_sha: 'abc' }); });
  assert.match(s.cli('review-pr', ['--run', manifest.runDir]).stdout, /nada foi publicado/);
  assert.deepEqual(writes(s), []);
});

test('review-pr: o PR que recebeu push depois do contexto é recusado', t => {
  const s = setup(t);
  s.pull({ contents });
  const { manifest } = s.round('--pr', { findings: [code('bugs')] }, ['101']);
  s.change(state => {
    state.pulls[101].head.sha = 'head-102';
    state.pullFiles[101].push({ filename: 'src/outro.mjs', status: 'added', patch: '@@ -0,0 +1 @@\n+export {};' });
  });
  const posted = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(posted.status, 1);
  assert.match(posted.stderr, /recebeu commits depois do contexto/);
  assert.deepEqual(writes(s), []);
});

test('review-pr: resolve a thread do achado baixo ou médio corrigido ou recusado, e nunca a do alto ou de segurança', t => {
  const s = setup(t);
  s.pull({ contents });
  const findings = [
    code('bugs'),
    fileLevel('general'),
    code('security', { severity: 'high', category: 'security', title: 'Segredo', location: { path: 'src/app.mjs', startLine: 1, endLine: 1 }, quote: 'export const a = 1;' }),
    code('tests', { severity: 'low', category: 'quality', title: 'Nome', location: { path: 'src/app.mjs', startLine: 3, endLine: 3 }, quote: 'export const c = 3;' }),
  ];
  publish(s, { findings });
  const round = sequence(s, '001-pr-r1');
  const id = title => round.findings.find(finding => finding.title === title).fingerprint;
  const dismissed = s.cli('review-decide', ['--fingerprint', id('Nome'), '--outcome', 'dismissed', '--reason', 'Nome é intencional.']);
  assert.equal(dismissed.status, 0, dismissed.stderr);
  const before = writes(s).length;
  const { output } = publish(s, { verifications: [
    { fingerprint: id('Comparação frouxa'), result: 'fixed' },
    { fingerprint: id('Segredo'), result: 'fixed' },
  ] }, ['101', '--full']);
  assert.match(output, /2 threads resolvidas/);
  const calls = writes(s).slice(before).filter(call => call.endpoint === 'graphql');
  const queries = calls.map(call => call.body.query.match(/(addPullRequestReviewThreadReply|resolveReviewThread)/)?.[1]);
  assert.deepEqual(queries, ['addPullRequestReviewThreadReply', 'resolveReviewThread', 'addPullRequestReviewThreadReply', 'resolveReviewThread'], 'responde antes de resolver');
  const replies = calls.filter(call => call.body.variables.body).map(call => call.body.variables.body);
  assert.ok(replies.some(body => /Corrigido: a rodada 003/.test(body)));
  assert.ok(replies.some(body => /Recusado pelo agente \(002\): Nome é intencional\./.test(body)));
  const threads = s.state().threads[101];
  const byPath = state => threads.filter(thread => thread.isResolved === state).length;
  assert.equal(byPath(true), 2);
  const security = threads.find(thread => s.state().reviewComments[101].find(item => item.id === thread.comments[0]).body.includes(id('Segredo')));
  assert.equal(security.isResolved, false, 'o achado de segurança só um gdev resolve');
});

test('review-pr: sem GraphQL na sessão, lê, responde e resolve as threads pelas rotas REST', t => {
  const s = setup(t);
  s.pull({ contents });
  s.change(state => { state.graphqlUnavailable = true; });
  publish(s, { findings: [code('bugs')] });
  const round = sequence(s, '001-pr-r1');
  const fingerprint = round.findings[0].fingerprint;
  const before = writes(s).length;
  const { output } = publish(s, { verifications: [{ fingerprint, result: 'fixed' }] }, ['101', '--full']);
  assert.match(output, /1 thread resolvida/);
  const calls = writes(s).slice(before);
  assert.ok(!calls.some(call => call.endpoint === 'graphql'), 'nenhuma chamada GraphQL');
  const kinds = calls.map(call => call.endpoint.match(/\/(replies|resolve)$/)?.[1]).filter(Boolean);
  assert.deepEqual(kinds, ['replies', 'resolve'], 'responde antes de resolver');
  assert.ok(s.state().threads[101].every(thread => thread.isResolved));
  assert.ok(s.state().reviewComments[101].some(comment => /Corrigido: a rodada 002/.test(comment.body)), 'a resposta entra na thread');
});

test('review-pr: um erro de GraphQL que não é "indisponível" interrompe a leitura das threads, sem cair no REST', t => {
  const s = setup(t);
  s.pull({ contents });
  s.change(state => { state.failures = [{ endpoint: 'graphql', kind: 'graphql' }]; });
  const result = s.cli('review-context', ['--pr', '101']);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stderr}${result.stdout}`, /sandbox GraphQL failure/);
  assert.ok(!s.calls().some(call => call.endpoint.includes('/ccr/')), 'nenhuma rota REST de fallback');
});

test('review-pr: se a thread não foi resolvida depois da resposta, a rodada seguinte só resolve, sem responder de novo', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs')] });
  const id = sequence(s, '001-pr-r1').findings[0].fingerprint;
  publish(s, { verifications: [{ fingerprint: id, result: 'fixed' }] }, ['101', '--full']);
  const replies = () => writes(s).filter(call => call.endpoint === 'graphql' && /addPullRequestReviewThreadReply/.test(call.body.query)).length;
  assert.equal(replies(), 1);
  // The resolve call failed after the reply: the thread is open again, with the reply on it.
  s.change(state => { for (const thread of state.threads[101]) thread.isResolved = false; });
  const { output } = publish(s, {}, ['101', '--full']);
  assert.equal(replies(), 1, 'a resposta com o marcador já está na thread');
  assert.match(output, /1 thread resolvida/);
  assert.ok(s.state().threads[101].every(thread => thread.isResolved));
});

test('review-pr: a rodada de outra spec não é publicada com o registro da branch atual', t => {
  const s = setup(t);
  s.pull({ contents });
  const { manifest } = s.round('--pr', { findings: [code('bugs')] }, ['101']);
  const file = path.join(manifest.runDir, 'manifest.json');
  const changed = JSON.parse(readFileSync(file, 'utf8'));
  changed.spec = '00099';
  writeFileSync(file, JSON.stringify(changed));
  const result = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /spec 00099/);
  assert.equal(writes(s).length, 0);
});

test('review-pr: comentários de quem não é do repositório não valem como marcador nem como resumo', t => {
  const s = setup(t);
  s.pull({ contents });
  const forged = (id, extra = {}) => ({ id, user: { login: 'estranho' }, author_association: 'NONE', ...extra });
  s.change(state => {
    state.comments[101] = [forged(1, { body: `<!-- sdd-review:summary {"headSha":"head-101","patchHash":"${'a'.repeat(64)}"} -->` })];
  });
  const context = s.cli('review-context', ['--pr', '101']);
  assert.equal(context.status, 0, 'um resumo forjado não faz o PR parecer já revisado');
  const { manifest } = s.round('--pr', { findings: [code('bugs')] }, ['101']);
  const posted = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(posted.status, 0, posted.stderr);
  assert.equal(writes(s).filter(call => call.endpoint === `${repo}/pulls/101/reviews`).length, 1);
  const own = comments(s).find(comment => comment.user.login === 'sandbox-bot');
  assert.ok(own, 'o resumo verdadeiro é criado ao lado do forjado');
});

// REQ-051: each round leaves its own summary; the base is the most recent one by creation date.
test('review-pr: a base do incremental é o resumo mais recente por data de criação, e o anterior quando ele some', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs')] });
  const more = { filename: 'src/more.mjs', status: 'added', patch: '@@ -0,0 +1 @@\n+export const more = 1;' };
  const other = { filename: 'src/other.mjs', status: 'added', patch: '@@ -0,0 +1 @@\n+export const other = 1;' };
  s.change(state => {
    state.pulls[101].head.sha = 'head-103';
    state.pullFiles[101] = [appFile, more, other];
    state.contents['head-103:src/app.mjs'] = appText;
    state.contents['head-103:src/more.mjs'] = 'export const more = 1;\n';
    state.contents['head-103:src/other.mjs'] = 'export const other = 1;\n';
    state.compares['head-101...head-103'] = { status: 'ahead', total_commits: 2, commits: [{ sha: 'head-102' }, { sha: 'head-103' }], files: [more, other] };
    state.compares['head-102...head-103'] = { status: 'ahead', total_commits: 1, commits: [{ sha: 'head-103' }], files: [other] };
  });
  const summary = (id, headSha, createdAt, extra = {}) => ({ id, user: { login: 'sandbox-bot' }, author_association: 'OWNER', created_at: createdAt, body: `<!-- sdd-review:summary {"headSha":"${headSha}","patchHash":"${'a'.repeat(64)}"} -->\nResumo.`, ...extra });
  const base = () => s.json('review-context', ['--pr', '101']);
  const set = list => s.change(state => { state.comments[101] = list; });
  // The order in the list and the ids say nothing: the creation date does.
  set([summary(900, 'head-102', '2026-01-02T00:00:00Z'), summary(901, 'head-101', '2026-01-01T00:00:00Z')]);
  assert.equal(base().scope.incrementalFrom, 'head-102', 'vale o criado por último, mesmo com id menor');
  assert.deepEqual(base().files, ['src/other.mjs']);
  // Same creation second: the larger id wins.
  set([summary(901, 'head-101', '2026-01-01T00:00:00Z'), summary(902, 'head-102', '2026-01-01T00:00:00Z')]);
  assert.equal(base().scope.incrementalFrom, 'head-102');
  set([summary(902, 'head-102', '2026-01-01T00:00:00Z'), summary(901, 'head-101', '2026-01-01T00:00:00Z')]);
  assert.equal(base().scope.incrementalFrom, 'head-102', 'o desempate não depende da ordem da lista');
  // The most recent one was deleted, or lost its marker: the previous valid one is the base (reviews more, never less).
  set([summary(901, 'head-101', '2026-01-01T00:00:00Z')]);
  assert.equal(base().scope.incrementalFrom, 'head-101');
  assert.deepEqual(base().files.sort(), ['src/more.mjs', 'src/other.mjs']);
  set([summary(901, 'head-101', '2026-01-01T00:00:00Z'), summary(902, 'head-102', '2026-01-02T00:00:00Z', { body: 'Resumo sem marcador.' })]);
  assert.equal(base().scope.incrementalFrom, 'head-101');
  // A summary of someone else is never the base.
  set([summary(901, 'head-101', '2026-01-01T00:00:00Z'), summary(902, 'head-102', '2026-01-02T00:00:00Z', { user: { login: 'outro-membro' }, author_association: 'MEMBER' })]);
  assert.equal(base().scope.incrementalFrom, 'head-101');
  // An old summary, edited in a past round, is the previous one like any other.
  set([summary(901, 'head-102', '2026-01-01T00:00:00Z')]);
  assert.equal(base().scope.incrementalFrom, 'head-102');
  // None valid: the first-round rules apply.
  set([summary(902, 'head-102', '2026-01-02T00:00:00Z', { body: 'Resumo sem marcador.' })]);
  assert.equal(base().scope.incrementalFrom, null);
});

test('review-pr: cada rodada posta um resumo novo; repetir a mesma rodada atualiza o dela e não cria outro', t => {
  const s = setup(t);
  s.pull({ contents });
  const first = publish(s, { findings: [code('bugs'), fileLevel('general')] });
  assert.match(first.output, /resumo novo publicado/);
  assert.equal(comments(s).length, 1);
  // Same run again: nothing changes.
  const again = s.cli('review-pr', ['--run', first.manifest.runDir]);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(comments(s).length, 1);
  assert.match(again.stdout, /resumo já estava atualizado/);
  // The same round's summary changed by hand: it is updated, not duplicated.
  s.change(state => { state.comments[101][0].body += '\nAlterado à mão.'; });
  const fixed = s.cli('review-pr', ['--run', first.manifest.runDir]);
  assert.equal(fixed.status, 0, fixed.stderr);
  assert.match(fixed.stdout, /resumo da rodada atualizado/);
  assert.equal(comments(s).length, 1);
  assert.doesNotMatch(comments(s)[0].body, /Alterado à mão/);
  assert.match(comments(s)[0].body, /Cada rodada publica um comentário novo/);
  // Another round (another sequence): a new summary, and the first one is not touched.
  const firstBody = comments(s)[0].body;
  publish(s, { findings: [code('bugs')] }, ['101', '--full']);
  assert.equal(comments(s).length, 2);
  assert.equal(comments(s)[0].body, firstBody, 'o resumo da primeira rodada não é editado');
  assert.match(comments(s)[1].body, /"sequence":2\} -->/);
  // The first round's run published again, when a newer summary exists: its own summary is the one found.
  const old = s.cli('review-pr', ['--run', first.manifest.runDir]);
  assert.equal(old.status, 0, old.stderr);
  assert.equal(comments(s).length, 2, 'não cria um terceiro resumo');
});

test('review-pr: o item aberto fora do PR do resumo anterior entra no resumo novo até o verifier confirmar a correção', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  const outsideItem = outside('general');
  publish(s, { findings: [code('bugs'), outsideItem] });
  assert.match(comments(s).at(-1).body, /Fora do diff do PR/);
  const title = outsideItem.title;
  assert.match(comments(s).at(-1).body, new RegExp(title));
  // A second round, on a new commit, that does not see the finding again: the new summary still lists it.
  s.change(state => { state.pulls[101].head.sha = 'head-102'; state.contents['head-102:src/app.mjs'] = appText; });
  publish(s, { findings: [code('bugs')] }, ['101', '--full']);
  assert.equal(comments(s).length, 2);
  assert.match(comments(s).at(-1).body, new RegExp(title), 'o item aberto fora do PR continua no resumo novo');
});

test('review-pr: o incremental parte do último commit revisado e cai para o PR inteiro quando ele não está mais atrás', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs')] });
  const more = { filename: 'src/more.mjs', status: 'added', patch: '@@ -0,0 +1 @@\n+export const more = 1;' };
  s.change(state => {
    state.pulls[101].head.sha = 'head-102';
    state.pullFiles[101] = [appFile, more];
    state.contents['head-102:src/app.mjs'] = appText;
    state.contents['head-102:src/more.mjs'] = 'export const more = 1;\n';
    // A merge of develop also shows up in the compare: its files are not the PR's own.
    state.compares['head-101...head-102'] = { status: 'ahead', total_commits: 1, commits: [{ sha: 'head-102' }], files: [more, { filename: 'src/da-develop.mjs', status: 'added', patch: '@@ -0,0 +1 @@\n+export const d = 1;' }] };
  });
  const incremental = s.json('review-context', ['--pr', '101']);
  assert.equal(incremental.scope.incrementalFrom, 'head-101');
  assert.deepEqual(incremental.files, ['src/more.mjs']);
  assert.match(readFileSync(path.join(incremental.runDir, 'diff.patch'), 'utf8'), /more = 1/);
  assert.match(readFileSync(path.join(incremental.runDir, 'full.patch'), 'utf8'), /a == 1/, 'o patch inteiro também fica na rodada');
  s.change(state => { state.compares['head-101...head-102'].status = 'diverged'; });
  const fallback = s.json('review-context', ['--pr', '101']);
  assert.equal(fallback.scope.incrementalFrom, null);
  assert.match(fallback.incrementalNote, /o PR inteiro será revisado/);
  assert.deepEqual(fallback.files.sort(), ['src/app.mjs', 'src/more.mjs']);
});

test('review-pr: a rodada fora da branch do PR não é versionada e a seguinte incorpora os comentários pelo marcador', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  const first = publish(s, { findings: [code('bugs'), outside('general')] });
  assert.equal(first.manifest.record, false);
  assert.deepEqual(s.reviews(), [], 'nada foi versionado');
  const posted = writes(s).length;
  s.change(state => { state.pulls[101].head.ref = 'feat/00027-technical-fixture-27'; });
  const next = publish(s, { findings: [] }, ['101', '--full']);
  assert.equal(next.manifest.record, true);
  assert.deepEqual(writes(s).slice(posted).map(call => call.method), ['POST'], 'incorporar só posta o resumo da rodada versionada, sem repostar achados');
  assert.equal(comments(s).length, 2, 'o resumo da rodada fora da branch fica como estava');
  assert.match(comments(s).at(-1).body, /"sequence":1\} -->/);
  const record = sequence(s, '001-pr-r1');
  assert.deepEqual(record.findings.map(finding => finding.title).sort(), ['Comparação frouxa', 'Texto fora do PR']);
  assert.deepEqual(record.findings.map(finding => finding.prComment.kind).sort(), ['line', 'summary']);
});

test('review-pr: a rodada fora da branch avisa para rodar o check de novo só quando deixa achado bloqueante no resumo', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  // A pre-existing finding does not block, so it does not ask for the check either.
  const old = outside('bugs', { severity: 'medium', category: 'bug', title: 'Antigo fora do PR', location: { path: 'docs/outside.md', section: 'Outra' }, preExisting: true });
  const first = publish(s, { findings: [code('bugs'), outside('general'), old] }).output;
  assert.match(first, /2 no resumo/);
  assert.doesNotMatch(first, /rode de novo o check/);
  const blocking = outside('bugs', { severity: 'medium', category: 'bug' });
  assert.match(publish(s, { findings: [blocking] }, ['101', '--full']).output, /rode de novo o check sdd-pr-check/);
});

test('review-pr: achado bloqueante de thread resolvida antes da adoção é incorporado; o baixo resolvido não', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  const lowLine = code('tests', { severity: 'low', category: 'quality', title: 'Nome', location: { path: 'src/app.mjs', startLine: 3, endLine: 3 }, quote: 'export const c = 3;' });
  publish(s, { findings: [code('bugs'), lowLine] });
  s.change(state => { for (const thread of state.threads[101]) thread.isResolved = true; });
  s.change(state => { state.pulls[101].head.ref = 'feat/00027-technical-fixture-27'; });
  publish(s, { findings: [] }, ['101', '--full']);
  const titles = sequence(s, '001-pr-r1').findings.map(finding => finding.title);
  assert.deepEqual(titles, ['Comparação frouxa'], 'o médio resolvido continua contando; o baixo resolvido é histórico');
});

test('review-pr: achado corrigido no registro que volta é gravado de novo, mesmo com o comentário antigo no PR', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs')] });
  const id = sequence(s, '001-pr-r1').findings[0].fingerprint;
  publish(s, { verifications: [{ fingerprint: id, result: 'fixed' }] }, ['101', '--full']);
  publish(s, { findings: [code('bugs')] }, ['101', '--full']);
  const records = s.reviews().filter(name => name.includes('-pr-r'));
  const last = s.reviewJson(records.at(-1));
  assert.deepEqual(last.findings.map(finding => finding.fingerprint), [id]);
});

test('review-pr: marcador forjado com impressão digital que não bate com o conteúdo não é incorporado', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  publish(s, { findings: [code('bugs')] });
  s.change(state => {
    const comment = state.reviewComments[101][0];
    comment.body = comment.body.replace(/(<!-- sdd-review:finding )[0-9a-f]{20}/, '$1' + 'b'.repeat(20));
  });
  s.change(state => { state.pulls[101].head.ref = 'feat/00027-technical-fixture-27'; });
  publish(s, { findings: [] }, ['101', '--full']);
  assert.deepEqual(sequence(s, '001-pr-r1').findings, []);
});

test('review-pr: só escreve por endpoints de comentário, review COMMENT e thread (REQ-018)', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs'), fileLevel('general'), outside('general')] });
  const round = sequence(s, '001-pr-r1');
  publish(s, { verifications: [{ fingerprint: round.findings[0].fingerprint, result: 'fixed' }] }, ['101', '--full']);
  const allowed = [
    call => call.method === 'POST' && call.endpoint === `${repo}/pulls/101/reviews` && call.body.event === 'COMMENT',
    call => call.method === 'POST' && call.endpoint === `${repo}/pulls/101/comments` && call.body.subject_type === 'file',
    call => call.method === 'POST' && call.endpoint === `${repo}/issues/101/comments`,
    call => call.method === 'PATCH' && /^repos\/gaydevs\/gaydevs-platform\/issues\/comments\/\d+$/.test(call.endpoint),
    call => call.endpoint === 'graphql' && /^mutation\(\$thread: ID!/.test(call.body.query)
      && /(addPullRequestReviewThreadReply|resolveReviewThread)/.test(call.body.query),
  ];
  const calls = writes(s);
  assert.ok(calls.length > 0);
  for (const call of calls) assert.ok(allowed.some(rule => rule(call)), `chamada não permitida: ${call.method} ${call.endpoint}`);
});

test('review-pr: o código não contém nenhuma forma de aprovar, pedir mudanças, fazer merge ou fechar', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const file of ['review-pr.mjs', 'review-github.mjs']) {
    const source = readFileSync(path.join(here, file), 'utf8');
    for (const forbidden of [/APPROVE/, /REQUEST_CHANGES/, /\/merge\b/, /mergePullRequest/, /closePullRequest/, /dismissPullRequestReview/, /state:\s*'closed'/, /method:\s*'(PUT|DELETE)'/]) {
      assert.doesNotMatch(source, forbidden, `${file} usa ${forbidden}`);
    }
  }
});

test('review-pr: o resumo lista decisões e dispensas de gdev, e "Nenhuma." sem elas', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs')] });
  assert.match(comments(s).at(-1).body, /### Decisões de gdev e dispensas\nNenhuma\./);
  s.record('002-waiver.json', {
    schema: 'sdd-review/waiver@1', sequence: 2, createdAt: '2026-12-19T12:00:00Z', stage: 'plan', kind: 'missing', coversScope: 'e'.repeat(64),
    gdev: 'luvittor', humanApproved: true, reason: 'Plano dispensado no teste.',
  });
  s.record('003-waiver.json', {
    schema: 'sdd-review/waiver@1', sequence: 3, createdAt: '2026-12-19T12:00:00Z', stage: 'all', kind: 'bypass', coversScope: 'all',
    gdev: 'luvittor', humanApproved: true, reason: 'Urgência no teste.',
  });
  s.change(state => { state.pulls[101].head.sha = 'head-101b'; state.pullFiles[101] = state.pullFiles[101]; });
  const { manifest } = s.round('--pr', { findings: [] }, ['101', '--full']);
  assert.ok(manifest);
  const posted = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(posted.status, 0, posted.stderr);
  assert.match(comments(s).at(-1).body, /dispensa de `plan` \(missing\) por luvittor: Plano dispensado no teste\./);
  assert.match(comments(s).at(-1).body, /003 dispensa de \*\*todas as revisões\*\* \(bypass\) por luvittor: Urgência no teste\./);
});

test('review-pr: menção, imagem e link no texto do achado não chegam ao PR com efeito', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs', { evidence: 'Ping @alguem e veja ![x](https://example.invalid/p.png) e [aqui](https://example.invalid).' })] });
  const body = writes(s).find(call => call.endpoint === `${repo}/pulls/101/reviews`).body.comments[0].body;
  assert.doesNotMatch(body, /@alguem/);
  assert.doesNotMatch(body, /example\.invalid/);
  assert.match(body, /aqui/);
});

test('review-pr: resumo de outro usuário, mesmo membro, não vira base da revisão incremental', t => {
  const s = setup(t);
  s.pull({ contents });
  s.change(state => {
    state.comments[101] = [{ id: 900, user: { login: 'outro-membro' }, author_association: 'MEMBER', body: '<!-- sdd-review:summary {"headSha":"head-antigo","patchHash":"x"} -->' }];
  });
  const context = s.cli('review-context', ['--pr', '101']);
  assert.equal(context.status, 0, context.stderr);
  const manifest = JSON.parse(readFileSync(path.join(context.stdout.match(/"runDir": "([^"]+)"/)[1], 'manifest.json'), 'utf8'));
  assert.equal(manifest.scope.incrementalFrom, null);
  assert.match(manifest.incrementalNote, /PR inteiro/);
});

const promptFile = id => `.agents/skills/sdd-review/reviewers/${id}.md`;
const loosened = { filename: promptFile('general'), status: 'modified', patch: '@@ -1 +1 @@\n-REGRAS DA DEVELOP general\n+REGRAS AFROUXADAS' };

test('review-pr: --pr lê os prompts de origin/develop, marca touchesReviewer e avisa no resumo', t => {
  const s = setup(t);
  const ids = ['general', 'bugs', 'acceptance', 'tests', 'security', 'pr-threads', 'triage', 'verifier'];
  for (const id of ids) s.write(promptFile(id), `REGRAS DA DEVELOP ${id}\n`);
  s.commit('prompts on develop', ...ids.map(promptFile));
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  s.write(promptFile('general'), 'REGRAS AFROUXADAS\n');
  s.commit('loosen the reviewer', promptFile('general'));
  s.pull({ contents, files: [appFile, loosened] });
  const { manifest } = publish(s, { findings: [] });
  assert.equal(manifest.touchesReviewer, true);
  assert.equal(manifest.bootstrap, false);
  const context = readFileSync(path.join(manifest.runDir, 'context', 'general.md'), 'utf8');
  assert.match(context, /REGRAS DA DEVELOP general/);
  assert.doesNotMatch(context, /AFROUXADAS/, 'o PR não afrouxa o próprio revisor');
  assert.match(comments(s).at(-1).body, /touchesReviewer:\*\* o PR altera o próprio `\/sdd-review`/);
  assert.doesNotMatch(comments(s).at(-1).body, /bootstrap/);
});

test('review-pr: sem os prompts em develop a rodada usa os da branch e o resumo avisa o bootstrap', t => {
  const s = setup(t);
  s.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  for (const id of ['general', 'verifier']) s.write(promptFile(id), `REGRAS DA BRANCH ${id}\n`);
  s.commit('introduce the reviewer', promptFile('general'), promptFile('verifier'));
  s.pull({ contents, files: [appFile, loosened] });
  const { manifest } = publish(s, { findings: [] });
  assert.equal(manifest.bootstrap, true);
  assert.match(readFileSync(path.join(manifest.runDir, 'context', 'general.md'), 'utf8'), /REGRAS DA BRANCH general/);
  assert.match(comments(s).at(-1).body, /bootstrap:\*\* os prompts dos revisores ainda não existem em `develop`/);
});

test('review-pr: marcador de achado de não-membro, de outro membro ou numa resposta não conta como já comentado', t => {
  const probe = setup(t);
  probe.pull({ contents });
  publish(probe, { findings: [code('bugs')] });
  const id = sequence(probe, '001-pr-r1').findings[0].fingerprint;
  const s = setup(t);
  s.pull({ contents });
  s.change(state => {
    (state.reviewComments ||= {})[101] = [
      { id: 700, user: { login: 'estranho' }, author_association: 'NONE', path: 'src/app.mjs', line: 2, body: `ok <!-- sdd-review:finding ${id} -->` },
      { id: 701, user: { login: 'sandbox-bot' }, author_association: 'MEMBER', in_reply_to_id: 999, path: 'src/app.mjs', line: 2, body: `<!-- sdd-review:finding ${id} -->` },
      { id: 702, user: { login: 'outro-membro' }, author_association: 'MEMBER', path: 'src/app.mjs', line: 2, body: `<!-- sdd-review:finding ${id} -->` },
    ];
  });
  publish(s, { findings: [code('bugs')] });
  const reviews = writes(s).filter(call => call.endpoint === `${repo}/pulls/101/reviews`);
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].body.comments.length, 1, 'o achado ainda é postado: os dois marcadores não valem');
});

test('review-pr: lista de comparação com 300 arquivos pode estar cortada e o PR inteiro volta a ser revisado', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs')] });
  const many = Array.from({ length: 300 }, (_, i) => ({ filename: `src/f${i}.mjs`, status: 'added', patch: '@@ -0,0 +1 @@\n+x' }));
  s.change(state => {
    state.pulls[101].head.sha = 'head-102';
    state.contents['head-102:src/app.mjs'] = appText;
    state.compares['head-101...head-102'] = { status: 'ahead', total_commits: 1, commits: [{ sha: 'head-102' }], files: many };
  });
  const manifest = s.json('review-context', ['--pr', '101']);
  assert.equal(manifest.scope.incrementalFrom, null);
  assert.match(manifest.incrementalNote, /truncada/);
  assert.deepEqual(manifest.files, ['src/app.mjs'], 'o PR inteiro, não a lista cortada');
});

test('review-pr: achado preExisting de trecho que o PR adicionou antes do incremental é gravado como não pré-existente', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs')] });
  const more = { filename: 'src/more.mjs', status: 'added', patch: '@@ -0,0 +1 @@\n+export const more = 1;' };
  s.change(state => {
    state.pulls[101].head.sha = 'head-102';
    state.pullFiles[101] = [appFile, more];
    state.contents['head-102:src/app.mjs'] = appText;
    state.contents['head-102:src/more.mjs'] = 'export const more = 1;\n';
    state.compares['head-101...head-102'] = { status: 'ahead', total_commits: 1, commits: [{ sha: 'head-102' }], files: [more] };
  });
  const later = code('general', { title: 'Constante sem uso', quote: 'export const c = 3;', location: { path: 'src/app.mjs', startLine: 3, endLine: 3 }, preExisting: true });
  const { result } = s.round('--pr', { findings: [later] }, ['101']);
  assert.equal(result.status, 0, result.stderr);
  const [recorded] = sequence(s, '002-pr-r2').findings;
  assert.equal(recorded.preExisting, false, 'o trecho está no patch inteiro do PR, mesmo fora do incremental');
});

test('review-pr: resumo de outro membro, mesmo confiável, não vira base incremental', t => {
  const s = setup(t);
  s.pull({ contents });
  s.change(state => { state.comments[101] = [{ id: 900, user: { login: 'outro-membro' }, author_association: 'MEMBER', body: '<!-- sdd-review:summary {"headSha":"head-antigo","patchHash":"x"} -->' }]; });
  const manifest = s.json('review-context', ['--pr', '101']);
  assert.equal(manifest.scope.incrementalFrom, null);
  assert.match(manifest.incrementalNote, /PR inteiro/);
});

test('review-pr: falha ao ler o usuário autenticado interrompe, sem tratar como "ninguém escreveu o resumo"', t => {
  const s = setup(t);
  s.pull({ contents });
  s.change(state => { state.failures = [{ endpoint: 'api user', code: 503 }, { endpoint: 'user', code: 503 }]; });
  const result = s.cli('review-context', ['--pr', '101']);
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stdout, /runDir/);
});

test('review-pr: o hash do PR conta spec, plan e tasks pelo documento: caixa marcada não muda, texto novo muda', t => {
  const s = setup(t);
  const tasksFile = text => ({ filename: `${dir}/tasks.md`, status: 'added', patch: `@@ -0,0 +1 @@\n+${text.split('\n')[2]}` });
  const hashFor = text => {
    s.pull({ contents: { ...contents, [`${dir}/tasks.md`]: text }, files: [appFile, tasksFile(text)] });
    return s.json('review-context', ['--pr', '101']).scope.patchHash;
  };
  const open = '# Tasks\n\n- [ ] T001 Criar o app.\n';
  const done = '# Tasks\n\n- [x] T001 Criar o app.\n';
  const changed = '# Tasks\n\n- [ ] T001 Criar o app e o teste.\n';
  assert.equal(hashFor(done), hashFor(open), 'marcar a caixa não deixa a revisão do PR vencida');
  assert.notEqual(hashFor(changed), hashFor(open), 'texto novo muda o escopo');
});

test('review-pr: marcador remontado por link e comentário HTML no texto do achado não chega ao PR', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs', { evidence: 'Veja <!-[](x)- sdd-review:finding 0123456789abcdef0123 --[](x)> aqui.' })] });
  const body = writes(s).find(call => call.endpoint === `${repo}/pulls/101/reviews`).body.comments[0].body;
  assert.equal(body.match(/<!-- sdd-review:finding /g).length, 1, 'só o marcador do próprio achado');
  assert.doesNotMatch(body, /<!-- sdd-review:finding 0123456789abcdef0123 -->/);
});

test('review-pr: achado comentado por outro membro é incorporado ao registro, sem ser postado de novo', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  publish(s, { findings: [code('bugs')] });
  s.change(state => { for (const comment of state.reviewComments[101]) comment.user = { login: 'outro-membro' }; });
  s.change(state => { state.pulls[101].head.ref = 'feat/00027-technical-fixture-27'; });
  const posted = writes(s).length;
  publish(s, { findings: [] }, ['101', '--full']);
  const record = sequence(s, '001-pr-r1');
  assert.deepEqual(record.findings.map(finding => finding.title), ['Comparação frouxa'], 'o registro tomou o achado do outro membro');
  assert.equal(writes(s).slice(posted).filter(call => call.endpoint.endsWith('/pulls/101/reviews')).length, 0, 'e não o repostou');
});

test('review-pr: arquivo sem patch na API conta pelo sha do blob no hash do PR', t => {
  const s = setup(t);
  const hashFor = sha => {
    s.pull({ contents, files: [appFile, { filename: 'assets/logo.png', status: 'added', sha }] });
    return s.json('review-context', ['--pr', '101']).scope.patchHash;
  };
  assert.equal(hashFor('aaa111'), hashFor('aaa111'));
  assert.notEqual(hashFor('aaa111'), hashFor('bbb222'), 'o binário trocado muda o escopo');
});

test('review-pr: aninhamento profundo de links não trava a publicação nem deixa marcador legível', t => {
  const s = setup(t);
  s.pull({ contents });
  const deep = `<!-${'['.repeat(3000)}x${'](u)'.repeat(3000)}- sdd-review:finding 0123456789abcdef0123 --${'['.repeat(3000)}x${'](u)'.repeat(3000)}>`;
  const started = Date.now();
  publish(s, { findings: [code('bugs', { evidence: deep })] });
  assert.ok(Date.now() - started < 20000, 'a neutralização é limitada');
  const body = writes(s).find(call => call.endpoint === `${repo}/pulls/101/reviews`).body.comments[0].body;
  assert.equal(body.match(/<!-- sdd-review:finding /g).length, 1, 'só o marcador do próprio achado');
});

test('review-pr: achado só no resumo de outro membro é incorporado ao registro numa rodada versionada', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  publish(s, { findings: [code('bugs')] });
  s.change(state => {
    const [comment] = state.reviewComments[101];
    state.comments[101] = [{ id: 901, user: { login: 'outro-membro' }, author_association: 'MEMBER', body: `Resumo.\n${comment.body}\n<!-- sdd-review:summary {"headSha":"head-antigo","patchHash":"${'a'.repeat(64)}"} -->` }];
    state.reviewComments[101] = [];
    state.threads[101] = [];
    state.pulls[101].head.ref = 'feat/00027-technical-fixture-27';
  });
  const manifest = s.json('review-context', ['--pr', '101', '--full']);
  const context = JSON.parse(readFileSync(path.join(manifest.runDir, 'pr-context.json'), 'utf8'));
  assert.deepEqual(context.incorporate.map(item => item.title), ['Comparação frouxa']);
});

test('review-pr: só o resumo mais recente de outro membro conta; o item que o mais novo já não lista não volta ao registro (REQ-051)', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  publish(s, { findings: [code('bugs')] });
  const summaryOf = (id, createdAt, withItem, comment) => ({ id, user: { login: 'outro-membro' }, author_association: 'MEMBER', created_at: createdAt, body: `Resumo.\n${withItem ? comment.body : ''}\n<!-- sdd-review:summary {"headSha":"head-antigo","patchHash":"${'a'.repeat(64)}"} -->` });
  let comment;
  s.change(state => {
    [comment] = state.reviewComments[101];
    state.reviewComments[101] = [];
    state.threads[101] = [];
    state.pulls[101].head.ref = 'feat/00027-technical-fixture-27';
  });
  const incorporated = list => {
    s.change(state => { state.comments[101] = list(comment); });
    const manifest = s.json('review-context', ['--pr', '101', '--full']);
    return JSON.parse(readFileSync(path.join(manifest.runDir, 'pr-context.json'), 'utf8')).incorporate.map(item => item.title);
  };
  // The older summary has the item and the newer one dropped it: it was fixed.
  assert.deepEqual(incorporated(c => [summaryOf(901, '2026-01-01T00:00:00Z', true, c), summaryOf(902, '2026-01-02T00:00:00Z', false, c)]), []);
  // The creation date decides, not the id.
  assert.deepEqual(incorporated(c => [summaryOf(901, '2026-01-02T00:00:00Z', true, c), summaryOf(902, '2026-01-01T00:00:00Z', false, c)]), ['Comparação frouxa']);
  // Same creation second: the larger id is the latest, whatever the order of the list.
  assert.deepEqual(incorporated(c => [summaryOf(902, '2026-01-01T00:00:00Z', false, c), summaryOf(901, '2026-01-01T00:00:00Z', true, c)]), []);
  assert.deepEqual(incorporated(c => [summaryOf(901, '2026-01-01T00:00:00Z', false, c), summaryOf(902, '2026-01-01T00:00:00Z', true, c)]), ['Comparação frouxa']);
});

test('review-pr: repetir a rodada fora da branch no mesmo commit atualiza o resumo, sem duplicar (REQ-051)', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  const first = publish(s, { findings: [code('bugs'), outside('general')] });
  assert.equal(first.manifest.record, false);
  assert.equal(comments(s).length, 1);
  const again = s.cli('review-pr', ['--run', first.manifest.runDir]);
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /resumo já estava atualizado/);
  assert.equal(comments(s).length, 1);
  s.change(state => { state.comments[101][0].body += '\nAlterado à mão.'; });
  const fixed = s.cli('review-pr', ['--run', first.manifest.runDir]);
  assert.equal(fixed.status, 0, fixed.stderr);
  assert.match(fixed.stdout, /resumo da rodada atualizado/);
  assert.equal(comments(s).length, 1, 'a rodada não versionada repetida não posta um segundo resumo');
});

test('review-context --pr: falha da API de contents (503) ao ler a spec interrompe a rodada, sem cair no risco alto', t => {
  const s = setup(t);
  s.pull({ contents });
  s.change(state => { state.failures = [{ endpoint: '/contents/', code: 503 }]; });
  const result = s.cli('review-context', ['--pr', '101']);
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stdout, /runDir/);
});

test('review-pr: evidência enorme de colchetes aninhados é limitada e não demora', t => {
  const s = setup(t);
  s.pull({ contents });
  const started = Date.now();
  publish(s, { findings: [code('bugs', { evidence: `${'['.repeat(40000)}x${'](u)'.repeat(40000)}` })] });
  assert.ok(Date.now() - started < 15000, 'o trabalho é limitado');
  const body = writes(s).find(call => call.endpoint === `${repo}/pulls/101/reviews`).body.comments[0].body;
  assert.ok(body.length < 20000, 'o comentário fica bem abaixo do limite do GitHub');
});

const onBranch = s => s.change(state => { state.pulls[101].head.ref = 'feat/00027-technical-fixture-27'; });
const summaryOf = s => comments(s).at(-1).body;

test('review-pr: achado só no resumo corrigido antes da rodada versionada entra no registro e pode sair corrigido na mesma rodada', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  publish(s, { findings: [outside('bugs', { severity: 'medium', category: 'bug' })] });
  onBranch(s);
  s.change(state => { state.contents['head-101:docs/outside.md'] = 'texto corrigido\n'; });
  const manifest = s.json('review-context', ['--pr', '101', '--full']);
  const [known] = JSON.parse(readFileSync(path.join(manifest.runDir, 'findings.json'), 'utf8'));
  s.fill(manifest, { verifications: [{ fingerprint: known.fingerprint, result: 'fixed' }] });
  const recorded = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(recorded.status, 0, recorded.stderr);
  assert.equal(sequence(s, '001-pr-r1').findings.length, 1);
  assert.equal(s.cli('review-pr', ['--run', manifest.runDir]).status, 0);
  assert.match(summaryOf(s), /### Achados abertos \(0\)/);
  assert.doesNotMatch(summaryOf(s), /sdd-review:finding/, 'e sai do resumo');
});

test('review-pr: sem o verifier confirmar, o achado incorporado sem o trecho continua aberto', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  publish(s, { findings: [outside('bugs', { severity: 'medium', category: 'bug' })] });
  onBranch(s);
  s.change(state => { state.contents['head-101:docs/outside.md'] = 'texto reescrito\n'; });
  publish(s, { findings: [] }, ['101', '--full']);
  assert.match(summaryOf(s), /### Achados abertos \(1\)/);
});

test('review-pr: a regressão vista fora da branch aparece no resumo e a rodada versionada seguinte a reabre, uma vez só', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs'), outside('bugs', { severity: 'medium', category: 'bug' })] });
  const ids = sequence(s, '001-pr-r1').findings.map(finding => finding.fingerprint);
  publish(s, { verifications: ids.map(fingerprint => ({ fingerprint, result: 'fixed' })) }, ['101', '--full']);
  assert.match(summaryOf(s), /### Achados abertos \(0\)/);
  // The registry as the PR head shows it, and a round of someone off the branch.
  s.change(state => {
    state.pulls[101].head.ref = 'outra/branch';
    state.pulls[101].body = 'Spec: 00027\nRefs #27';
    state.contents[`head-101:${dir}/spec.md`] = 'x';
    for (const name of s.reviews()) state.contents[`head-101:${dir}/reviews/${name}`] = s.read(`${dir}/reviews/${name}`);
  });
  const off = publish(s, { findings: [code('bugs'), outside('bugs', { severity: 'medium', category: 'bug' })] }, ['101', '--full']);
  assert.equal(off.manifest.record, false);
  assert.match(summaryOf(s), /### Achados abertos \(2\)/);
  assert.equal([...summaryOf(s).matchAll(/<!-- sdd-review:reported 2 -->/g)].length, 2);
  onBranch(s);
  publish(s, { findings: [] }, ['101', '--full']);
  assert.deepEqual(sequence(s, '003-pr-r3').findings.map(finding => finding.fingerprint).sort(), [...ids].sort());
  publish(s, { verifications: ids.map(fingerprint => ({ fingerprint, result: 'fixed' })) }, ['101', '--full']);
  assert.match(summaryOf(s), /### Achados abertos \(0\)/);
  publish(s, { findings: [] }, ['101', '--full']);
  assert.deepEqual(sequence(s, '005-pr-r5').findings, [], 'corrigida depois do aviso, não volta sozinha');
});

test('review-pr: a caixa marcada que traz tasks.md para o PR não muda o hash; texto novo muda', t => {
  const s = setup(t);
  const base = '# Tasks\n\n- [ ] T001 Criar o app.\n';
  const hashFor = text => {
    s.pull({ contents: { ...contents, ...(text && { [`${dir}/tasks.md`]: text }) }, files: [appFile, ...(text ? [{ filename: `${dir}/tasks.md`, status: 'modified', patch: '@@' }] : [])] });
    s.change(state => {
      const { sha } = state.pulls[101].base;
      state.contents[`merge-base:${dir}/tasks.md`] = base;
      state.compares ||= {};
      state.compares[`${sha}...head-101`] = { status: 'ahead', total_commits: 0, commits: [], files: [], merge_base_commit: { sha: 'merge-base' } };
    });
    return s.json('review-context', ['--pr', '101']).scope.patchHash;
  };
  assert.equal(hashFor(base.replace('[ ]', '[x]')), hashFor(null));
  assert.notEqual(hashFor(base.replace('app', 'app e o teste')), hashFor(null));
});

test('review-pr: tag HTML e link por referência no texto do achado não chegam ao PR com efeito', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs', { evidence: 'Veja <img src="https://x.invalid/a.png"> e <a href="https://x.invalid">aqui</a>, se a < b.\n[ref]: https://x.invalid' })] });
  const body = writes(s).find(call => call.endpoint === `${repo}/pulls/101/reviews`).body.comments[0].body;
  assert.doesNotMatch(body, /<img|<a |<\/a|\[ref\]:/);
  assert.match(body, /se a < b/);
});

test('review-pr: a thread do achado de outro membro, incorporado e corrigido, é respondida e resolvida', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  publish(s, { findings: [code('bugs')] });
  s.change(state => { for (const comment of state.reviewComments[101]) comment.user = { login: 'outro-membro' }; });
  onBranch(s);
  publish(s, { findings: [] }, ['101', '--full']);
  const [item] = sequence(s, '001-pr-r1').findings;
  publish(s, { verifications: [{ fingerprint: item.fingerprint, result: 'fixed' }] }, ['101', '--full']);
  assert.equal(s.state().threads[101][0].isResolved, true);
});

test('review-pr: o push que só tira arquivo do PR revisa o PR inteiro, em vez de ser recusado', t => {
  const s = setup(t);
  const extra = { filename: 'src/b.mjs', status: 'added', patch: '@@ -0,0 +1 @@\n+export const b = 1;' };
  s.pull({ contents, files: [appFile, extra] });
  publish(s, { findings: [] });
  s.pull({ contents, headSha: 'head-102' });
  s.change(state => { state.compares ||= {}; state.compares['head-101...head-102'] = { status: 'ahead', total_commits: 0, commits: [], files: [{ ...extra, status: 'removed' }] }; });
  const manifest = s.json('review-context', ['--pr', '101']);
  assert.equal(manifest.scope.incrementalFrom, null);
  assert.match(manifest.incrementalNote, /só retiraram alterações/);
  assert.deepEqual(manifest.files, ['src/app.mjs']);
});

test('review-context --pr: arquivo sem conteúdo no diff é listado e avisado aos revisores', t => {
  const s = setup(t);
  s.pull({ contents, files: [appFile, { filename: 'assets/logo.png', status: 'added', sha: 'a1' }] });
  const manifest = s.json('review-context', ['--pr', '101']);
  assert.deepEqual(manifest.withoutDiff, ['assets/logo.png']);
  assert.match(readFileSync(path.join(manifest.runDir, 'context', 'general.md'), 'utf8'), /sem o conteúdo no diff .*`assets\/logo\.png`/);
});

test('review-pr: recusa rodada que não é de --pr e rodada sem record.json, sem escrever no GitHub', t => {
  const s = setup(t);
  s.pull({ contents });
  const { manifest } = s.round('--pr', { findings: [] }, ['101']);
  const manifestPath = path.join(manifest.runDir, 'manifest.json');
  const original = readFileSync(manifestPath, 'utf8');
  writeFileSync(manifestPath, JSON.stringify({ ...JSON.parse(original), mode: 'branch' }));
  let result = s.cli('review-pr', ['--run', manifest.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /não é de --pr/);
  writeFileSync(manifestPath, original);
  const unrecorded = s.json('review-context', ['--pr', '101', '--full']);
  s.fill(unrecorded, {});
  result = s.cli('review-pr', ['--run', unrecorded.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /record\.json/);
  assert.deepEqual(writes(s), []);
});

test('review-pr: achado em várias linhas vira comentário com start_line e line', t => {
  const s = setup(t);
  s.pull({ contents });
  publish(s, { findings: [code('bugs', { location: { path: 'src/app.mjs', startLine: 1, endLine: 3 }, quote: 'export const b = a == 1;' })] });
  const [review] = writes(s).filter(call => call.endpoint === `${repo}/pulls/101/reviews`);
  const [comment] = review.body.comments;
  assert.deepEqual({ line: comment.line, side: comment.side, start_line: comment.start_line, start_side: comment.start_side }, { line: 3, side: 'RIGHT', start_line: 1, start_side: 'RIGHT' });
});

test('review-record --pr: o PR que mudou depois do contexto é recusado e nada é gravado', t => {
  const s = setup(t);
  s.pull({ contents });
  const manifest = s.json('review-context', ['--pr', '101']);
  s.fill(manifest, { findings: [code('bugs')] });
  s.change(state => {
    state.pulls[101].head.sha = 'head-102';
    state.pullFiles[101] = [{ ...appFile, patch: `${appFile.patch}\n+export const d = 4;` }];
    state.contents['head-102:src/app.mjs'] = `${appText}export const d = 4;\n`;
  });
  const result = s.cli('review-record', ['--run', manifest.runDir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /mudou depois do contexto/);
  assert.deepEqual(s.reviews(), []);
});

test('review-record --pr: caminho com ? e # vindo do modelo é codificado na URL e o achado cai', t => {
  const s = setup(t);
  s.pull({ contents });
  const { manifest, result } = s.round('--pr', { findings: [code('bugs', { location: { path: 'src/app.mjs?ref=main#x', startLine: 2, endLine: 2 } })] }, ['101']);
  assert.equal(result.status, 0, result.stderr);
  const asked = s.calls().filter(call => call.endpoint.includes('/contents/src/app.mjs'));
  assert.ok(asked.some(call => call.endpoint.includes('app.mjs%3Fref%3Dmain%23x')), JSON.stringify(asked.map(call => call.endpoint)));
  assert.ok(!asked.some(call => /app\.mjs\?ref=main/.test(call.endpoint)));
  const record = s.reviewJson('001-pr-r1.json');
  assert.deepEqual(record.findings, []);
  assert.match(record.dropped[0].reason, /trecho não encontrado/);
  assert.ok(manifest);
});

test('review-context --pr: o resumo de CI separa sucesso, falha (cancelado, tempo esgotado, stale) e pendente', t => {
  const s = setup(t);
  s.pull({ contents });
  const run = (name, status, conclusion = null) => ({ name, status, conclusion });
  s.change(state => {
    state.checkRuns ||= {};
    state.checkRuns['head-101'] = [
      run('lint', 'completed', 'success'), run('skip', 'completed', 'skipped'), run('neutral', 'completed', 'neutral'),
      run('unit', 'completed', 'failure'), run('e2e', 'completed', 'cancelled'), run('slow', 'completed', 'timed_out'), run('old', 'completed', 'stale'),
      run('build', 'in_progress'), run('deploy', 'queued'),
    ];
  });
  const manifest = s.json('review-context', ['--pr', '101']);
  const ci = JSON.parse(readFileSync(path.join(manifest.runDir, 'checks.json'), 'utf8')).ci ?? manifest.checks?.ci;
  assert.equal(ci.total, 9);
  assert.equal(ci.success, 3);
  assert.deepEqual(ci.failing, ['unit', 'e2e', 'slow', 'old']);
  assert.deepEqual(ci.pending, ['build', 'deploy']);
});

test('review-context --pr: achado já comentado entra em findings.json como commented ou resolved-thread', t => {
  const s = setup(t);
  s.pull({ headRef: 'outra/branch', contents });
  publish(s, { findings: [code('bugs')] });
  const stateOf = () => {
    const manifest = s.json('review-context', ['--pr', '101', '--full']);
    const read = name => JSON.parse(readFileSync(path.join(manifest.runDir, name), 'utf8'));
    const known = read('findings.json').find(item => item.source === 'pr-comment');
    return { state: known?.state, resolved: read('threads.json').map(thread => thread.resolved) };
  };
  assert.deepEqual(stateOf(), { state: 'commented', resolved: [false] });
  s.change(state => { state.threads[101][0].isResolved = true; });
  assert.deepEqual(stateOf(), { state: 'resolved-thread', resolved: [true] });
});
