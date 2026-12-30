import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { sandbox, pullRequest, ok, fail } from './sandbox/index.mjs';

const branch = 'feat/00027-technical-fixture-27';
const spec = '00027-technical-fixture-27';
const noWrites = s => assert.deepEqual(s.mutations(), []);
const status = (s, target = 'In Progress') => s.cli('status', [27, target, '--human-approved']);

function setup(t, { current = 'Ready for Release' } = {}) {
  const s = sandbox(t, { branch, specs: [spec] });
  s.change(v => { v.items = { I_27: { id: 'ITEM_I_27', status: current } }; });
  return s;
}
function commit(s, file, cwd = s.repo) {
  writeFileSync(path.join(cwd, file), file);
  ok(s.run('git', ['add', file], cwd));
  ok(s.run('git', ['commit', '-m', file], cwd));
}
function advanceDevelop(s) {
  const other = path.join(s.base, 'develop-work');
  s.git('worktree', 'add', '-b', 'develop-work', other, 'origin/develop');
  commit(s, 'from-develop.txt', other);
  ok(s.run('git', ['fetch', other, 'develop-work:develop'], s.remote));
}

test('reentry: new changes move Ready for Release through the whole flow again', t => {
  const s = setup(t);
  commit(s, 'adjustment.txt');
  ok(status(s));
  assert.equal(s.state().items.I_27.status, 'In Progress');
  assert.match(s.state().comments[27][0].body, /gaydevs-sdd:reentry/);
  ok(s.run('git', ['fetch', s.repo, `+${branch}:${branch}`], s.remote));
  ok(s.cli('pr-create'));
  ok(s.cli('pr-sync', [101]));
  assert.equal(s.state().items.I_27.status, 'Review');
  s.change(v => Object.assign(v.pulls[101], { state: 'closed', merged: true, merged_at: '2026-10-14T12:00:00Z', merge_commit_sha: 'merge-101' }));
  ok(s.cli('pr-sync', [101]));
  assert.equal(s.state().items.I_27.status, 'Ready for Release');
});

test('reentry: a branch without changes of its own stays in Ready for Release', t => {
  const s = setup(t);
  fail(status(s), /não tem mudanças/);
  advanceDevelop(s);
  s.git('fetch', 'origin', 'develop');
  s.git('merge', '--no-ff', '-m', 'bring develop', 'origin/develop');
  fail(status(s), /não tem mudanças/);
  noWrites(s);
});

test('reentry: changes that develop already has do not count', t => {
  const s = setup(t);
  commit(s, 'adjustment.txt');
  const other = path.join(s.base, 'same-content');
  s.git('worktree', 'add', '-b', 'same-content', other, 'origin/develop');
  commit(s, 'adjustment.txt', other);
  commit(s, 'unrelated.txt', other);
  ok(s.run('git', ['fetch', other, 'same-content:develop'], s.remote));
  fail(status(s), /não tem mudanças/);
  noWrites(s);
});

test('reentry: delivered changes do not count when develop also changed the same file', t => {
  const s = setup(t);
  const lines = (first, last) => [first, 2, 3, 4, 5, 6, 7, 8, 9, last, ''].join('\n');
  const write = (cwd, content) => {
    writeFileSync(path.join(cwd, 'shared.txt'), content);
    ok(s.run('git', ['add', 'shared.txt'], cwd));
    ok(s.run('git', ['commit', '-m', 'shared'], cwd));
  };
  const other = path.join(s.base, 'same-file');
  s.git('worktree', 'add', '-b', 'same-file', other, 'origin/develop');
  const publish = () => ok(s.run('git', ['fetch', other, 'same-file:develop'], s.remote));
  write(other, lines('original', 'old'));
  publish();
  s.git('fetch', 'origin', 'develop');
  s.git('merge', 'origin/develop');
  write(s.repo, lines('delivered', 'old'));
  write(other, lines('delivered', 'new'));
  publish();
  fail(status(s), /não tem mudanças/);
  noWrites(s);
});

test('reentry: a failed Status update is retried without a duplicate record', t => {
  const s = setup(t);
  commit(s, 'adjustment.txt');
  const field = s.state().project.fields.nodes[0];
  s.change(v => { v.project.fields.nodes[0].options = field.options.filter(option => option.name !== 'In Progress'); });
  fail(status(s), /não configurado/);
  assert.equal(s.state().items.I_27.status, 'Ready for Release');
  assert.doesNotMatch(s.state().comments[27][0].body, /Ready for Release -> In Progress/);
  s.change(v => { v.project.fields.nodes[0] = field; });
  ok(status(s));
  assert.equal(s.state().items.I_27.status, 'In Progress');
  assert.equal(s.state().comments[27].length, 1);
});

test('reentry: a deleted branch recreated from develop returns once it has changes', t => {
  const s = setup(t);
  s.git('switch', 'develop');
  s.git('branch', '-D', branch);
  s.git('switch', '-c', branch, 'origin/develop');
  fail(status(s), /não tem mudanças/);
  assert.equal(s.state().items.I_27.status, 'Ready for Release');
  commit(s, 'adjustment.txt');
  ok(status(s));
  assert.equal(s.state().items.I_27.status, 'In Progress');
});

test('reentry: requires the branch of the Issue, human approval and no blockers', t => {
  const s = setup(t);
  commit(s, 'adjustment.txt');
  fail(s.cli('status', [27, 'In Progress']), /gates humanos/);
  s.change(v => { v.dependencies[27] = [28]; });
  fail(status(s), /Blockers abertos/);
  s.change(v => { v.dependencies[27] = []; });
  s.git('switch', '-c', 'fix/00028-technical-fixture-28');
  fail(status(s), /pertence à Issue #28/);
  noWrites(s);
});

test('reentry: Ready for Release only goes to In Progress', t => {
  const s = setup(t);
  commit(s, 'adjustment.txt');
  for (const target of ['Backlog', 'Specifying', 'Ready']) fail(status(s, target), /só pode voltar para In Progress/);
  noWrites(s);
});

test('reentry: terminal states never return to the flow', t => {
  const s = setup(t);
  commit(s, 'adjustment.txt');
  for (const current of ['Done', 'Rejected', 'Canceled']) {
    s.change(v => { v.items.I_27.status = current; });
    fail(status(s), /Transição inválida/);
  }
  noWrites(s);
});

function merged(number, issueNumber, at, changes = {}) {
  return pullRequest(number, issueNumber, { state: 'closed', merged: true, merged_at: at, merge_commit_sha: `merge-${number}`, ...changes });
}
function release(t, { current, pulls = [], comments = [] }) {
  const s = sandbox(t);
  s.change(v => {
    v.pulls[200] = merged(200, 28, '2026-10-13T13:00:00Z', { base: { ref: 'main', sha: 'main-before' }, head: { ref: 'develop', sha: 'head' }, body: '' });
    v.pulls[101] = merged(101, 27, '2026-10-13T12:00:00Z');
    v.pulls[102] = merged(102, 28, '2026-10-13T12:00:00Z');
    for (const pull of pulls) v.pulls[pull.number] = pull;
    v.compares['main-before...merge-200'] = { commits: [{ sha: 'merge-101' }, { sha: 'merge-102' }] };
    v.comments[27] = comments;
    v.items = { I_27: { id: 'ITEM_I_27', status: current }, I_28: { id: 'ITEM_I_28', status: 'Ready for Release' } };
  });
  return s;
}
const marker = [{ id: 1, body: '<!-- gaydevs-sdd:reentry -->\nRetomada.' }];

for (const [name, options] of [
  ['an open PR', { current: 'Ready for Release', pulls: [pullRequest(103, 27)] }],
  ['an open PR under review', { current: 'Review', pulls: [pullRequest(103, 27)] }],
  ['a PR merged after the release', { current: 'Ready for Release', pulls: [merged(103, 27, '2026-10-13T14:00:00Z')] }],
  ['a PR merged at the same instant but left out', { current: 'Ready for Release', pulls: [merged(103, 27, '2026-10-13T13:00:00Z')] }],
  ['an open PR whose contract is invalid', { current: 'Ready for Release', pulls: [pullRequest(103, 27, { body: 'Refs #27\nSpec: 00027\nCloses #28' })] }],
  ['work resumed without a PR', { current: 'In Progress', comments: marker }],
]) {
  test(`release-sync: keeps the Issue open with ${name} and finalizes the others`, t => {
    const s = release(t, options);
    const output = ok(s.cli('release-sync', [200]));
    assert.equal(s.state().items.I_27.status, options.current);
    assert.equal(s.state().issues[27].state, 'open');
    assert.equal(s.state().items.I_28.status, 'Done');
    assert.match(output, /Mantidas abertas: #27/);
  });
}

test('release-sync: a delivered PR merged at the release instant does not hold the Issue', t => {
  const s = release(t, { current: 'Ready for Release', pulls: [merged(101, 27, '2026-10-13T13:00:00Z')] });
  ok(s.cli('release-sync', [200]));
  assert.equal(s.state().items.I_27.status, 'Done');
});

test('release-sync: lists open PRs before merged ones', t => {
  const s = release(t, { current: 'Ready for Release' });
  ok(s.cli('release-sync', [200]));
  const lists = s.calls().map(call => call.endpoint).filter(endpoint => endpoint.includes('/pulls?'));
  assert.ok(lists.findIndex(e => e.includes('state=open')) < lists.findIndex(e => e.includes('state=closed')));
});

test('release-sync: an Issue resumed while the release runs is not finalized', t => {
  const s = release(t, { current: 'Ready for Release' });
  s.change(v => { v.itemsAfterMerge = { I_27: { id: 'ITEM_I_27', status: 'In Progress' } }; });
  const output = ok(s.cli('release-sync', [200]));
  assert.equal(s.state().items.I_27.status, 'In Progress');
  assert.equal(s.state().issues[27].state, 'open');
  assert.equal(s.state().items.I_28.status, 'Done');
  assert.match(output, /Mantidas abertas: #27/);
});

test('release-sync: In Progress without a resume record still fails', t => {
  const s = release(t, { current: 'In Progress' });
  fail(s.cli('release-sync', [200]), /estado incompatível/);
  noWrites(s);
});

test('pr-sync: an already closed PR does not move an Issue that has another open PR', t => {
  const s = sandbox(t, { specs: [spec] });
  s.change(v => {
    v.pulls[101] = merged(101, 27, '2026-10-13T12:00:00Z');
    v.pulls[103] = pullRequest(103, 27);
    v.pullFiles[101] = [];
    v.items = { I_27: { id: 'ITEM_I_27', status: 'Review' } };
  });
  ok(s.cli('pr-sync', [101]));
  assert.equal(s.state().items.I_27.status, 'Review');
  noWrites(s);
});
