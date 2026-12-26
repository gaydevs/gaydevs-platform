// Origin of the work branch: recorded in the spec, used by pr-create and accepted by pr-check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sandbox, issue, pullRequest, ok, fail } from './sandbox/index.mjs';
import { parseOrigin } from './core.mjs';

const PARENT = 'feat/00031-parent-fixture';
const GITHUB = 'https://github.com/gaydevs/gaydevs-platform.git';
const noWrites = s => assert.deepEqual(s.mutations(), []);
const specDir = (s, name = '00027-technical-fixture-27') => path.join(s.repo, 'specs', name);
const writeSpec = (s, text, name) => {
  mkdirSync(specDir(s, name), { recursive: true });
  writeFileSync(path.join(specDir(s, name), 'spec.md'), text);
};
// Publishes a work branch with its own commit, then returns to the branch that was checked out.
function publish(s, name = PARENT) {
  const current = s.git('branch', '--show-current');
  s.git('remote', 'set-url', 'origin', s.remote);
  s.git('switch', '-c', name);
  writeFileSync(path.join(s.repo, 'parent.txt'), 'parent work\n');
  s.git('add', 'parent.txt');
  s.git('commit', '-m', 'parent work');
  s.git('push', '-u', 'origin', 'HEAD');
  const sha = s.git('rev-parse', 'HEAD');
  s.git('switch', current);
  s.git('remote', 'set-url', 'origin', GITHUB);
  return sha;
}

test('parseOrigin: reads develop and work branches, rejects anything else, accepts a recorded waiver', () => {
  assert.deepEqual(parseOrigin('Issue: x\nOrigem: develop\n'), { origin: 'develop', waived: false });
  assert.equal(parseOrigin(`Origem: ${PARENT}`).origin, PARENT);
  assert.equal(parseOrigin('# sem origem').origin, undefined);
  assert.throws(() => parseOrigin('Origem: main'), /Origem inválida/);
  assert.throws(() => parseOrigin('Origem: develop\nOrigem: develop'), /no máximo uma/);
  assert.equal(parseOrigin('Dispensa de origem: luvittor; 2026-12-25; Issue #202').waived, true);
  assert.equal(parseOrigin('Dispensa de origem: luvittor').waived, false);
});

test('from-issue: every new spec records Origem: develop by default', t => {
  const s = sandbox(t);
  assert.equal(JSON.parse(ok(s.cli('from-issue', [27]))).origin, 'develop');
  const work = JSON.parse(ok(s.cli('from-issue', [27, '--start'])));
  assert.equal(work.origin, 'develop');
  assert.match(readFileSync(path.join(s.repo, work.directory, 'spec.md'), 'utf8'), /^Origem: develop$/m);
});

test('from-issue --fast-track: the succinct spec records Origem: develop', t => {
  const s = sandbox(t);
  const work = JSON.parse(ok(s.cli('from-issue', [27, '--start', '--fast-track', '--risk', 'low', '--human-approved'])));
  assert.match(readFileSync(path.join(s.repo, work.directory, 'spec.md'), 'utf8'), /^Origem: develop$/m);
});

for (const fastTrack of [false, true]) {
  test(`from-issue --base: branches from the parent and records it${fastTrack ? ' (fast-track)' : ''}`, t => {
    const s = sandbox(t);
    const parent = publish(s);
    const flags = fastTrack ? ['--fast-track', '--risk', 'low', '--human-approved'] : [];
    const work = JSON.parse(ok(s.cli('from-issue', [27, '--start', '--base', PARENT, ...flags])));
    assert.equal(work.origin, PARENT);
    assert.equal(s.git('rev-parse', 'HEAD'), parent);
    assert.match(readFileSync(path.join(s.repo, work.directory, 'spec.md'), 'utf8'), new RegExp(`^Origem: ${PARENT}$`, 'm'));
    assert.match(s.state().comments[27][0].body, new RegExp(`Origem: \`${PARENT}\``));
  });
}

test('from-issue --base develop is the same as no --base', t => {
  const s = sandbox(t);
  const work = JSON.parse(ok(s.cli('from-issue', [27, '--start', '--base', 'develop'])));
  assert.equal(work.origin, 'develop');
  assert.doesNotMatch(s.state().comments[27][0].body, /empilhado/);
});

for (const [label, args, pattern] of [
  ['non-work branch', ['--base', 'main'], /--base deve ser develop ou uma branch de trabalho/],
  ['branch missing on origin', ['--base', 'feat/00099-missing'], /não existe em origin/],
  ['no value', ['--base'], /--base exige/],
  ['flag as value', ['--base', '--start'], /--base exige/],
  ['repeated', ['--base', PARENT, '--base', PARENT], /--base exige/],
]) {
  test(`from-issue --base: ${label} fails without writes`, t => {
    const s = sandbox(t);
    fail(s.cli('from-issue', [27, '--start', ...args]), pattern);
    noWrites(s);
    assert.equal(s.git('branch', '--show-current'), 'develop');
  });
}

test('pr-create: a stacked branch opens the PR against its origin and pr-check accepts it', t => {
  const s = sandbox(t, { branch: 'feat/00027-technical-fixture-27' });
  publish(s);
  const spec = `# 00027\n\nOrigem: ${PARENT}\n`;
  writeSpec(s, spec);
  assert.match(ok(s.cli('pr-create')), /PR #101 criado/);
  assert.equal(s.state().pulls[101].base.ref, PARENT);
  s.change(v => {
    v.pullFiles[101] = [{ filename: 'specs/00027-technical-fixture-27/spec.md', status: 'added' }];
    v.contents = { 'specs/00027-technical-fixture-27/spec.md@head-101': spec };
  });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido para Issue #27/);
});

test('pr-create: without a stack the PR still points to develop', t => {
  const s = sandbox(t, { branch: 'feat/00027-technical-fixture-27' });
  writeSpec(s, '# 00027\n\nOrigem: develop\n');
  ok(s.cli('pr-create'));
  assert.equal(s.state().pulls[101].base.ref, 'develop');
});

test('pr-create: a legacy spec without Origem keeps working and targets develop', t => {
  const s = sandbox(t, { branch: 'feat/00027-technical-fixture-27', specs: ['00027-technical-fixture-27'] });
  ok(s.cli('pr-create'));
  assert.equal(s.state().pulls[101].base.ref, 'develop');
});

test('pr-create: a new spec without Origem is refused, unless a gdev waiver is recorded', t => {
  const s = sandbox(t, { branch: 'feat/00027-technical-fixture-27' });
  writeSpec(s, '# 00027\n');
  fail(s.cli('pr-create'), /Spec nova exige a linha Origem:/);
  noWrites(s);
  writeSpec(s, '# 00027\n\nDispensa de origem: luvittor; 2026-12-25; Issue #202\n');
  ok(s.cli('pr-create'));
  assert.equal(s.state().pulls[101].base.ref, 'develop');
});

test('pr-create: an origin that is not published fails without creating a PR', t => {
  const s = sandbox(t, { branch: 'feat/00027-technical-fixture-27' });
  writeSpec(s, `# 00027\n\nOrigem: ${PARENT}\n`);
  fail(s.cli('pr-create'), /origem feat\/00031-parent-fixture não está publicada/);
  noWrites(s);
});

test('pr-create: an invalid Origem fails without creating a PR', t => {
  const s = sandbox(t, { branch: 'feat/00027-technical-fixture-27' });
  writeSpec(s, '# 00027\n\nOrigem: main\n');
  fail(s.cli('pr-create'), /Origem inválida/);
  noWrites(s);
});

const stackedPr = (s, { base = PARENT, spec = `# 00027\n\nOrigem: ${PARENT}\n`, status = 'added' } = {}) => s.change(v => {
  v.pulls[101] = pullRequest(101, 27, { base: { ref: base, sha: 'parent-sha' } });
  v.pullFiles[101] = [{ filename: 'specs/00027-technical-fixture-27/spec.md', status }];
  v.contents = { 'specs/00027-technical-fixture-27/spec.md@head-101': spec };
});

test('pr-check: stacked PR is accepted only when the spec declares that base as Origem', t => {
  const s = sandbox(t);
  stackedPr(s);
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido/);
  noWrites(s);
  stackedPr(s, { spec: '# 00027\n\nOrigem: feat/00032-other\n' });
  fail(s.cli('pr-check', [101]), /não para feat\/00031-parent-fixture/);
  stackedPr(s, { spec: '# 00027\n\nOrigem: develop\n' });
  fail(s.cli('pr-check', [101]), /\(develop\), não para/);
  stackedPr(s, { spec: '# 00027\n' });
  fail(s.cli('pr-check', [101]), /Spec nova exige a linha Origem:/);
  noWrites(s);
});

test('pr-check: a waiver does not authorize a stacked base', t => {
  const s = sandbox(t);
  stackedPr(s, { spec: '# 00027\n\nDispensa de origem: luvittor; 2026-12-25; Issue #202\n' });
  fail(s.cli('pr-check', [101]), /\(ausente\), não para/);
  assert.deepEqual(s.mutations(), []);
});

test('pr-check: after the parent reaches develop the child PR points to develop and stays green', t => {
  const s = sandbox(t);
  stackedPr(s, { base: 'develop' });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido/);
  noWrites(s);
});

test('pr-check: a new spec without Origem is refused on develop, a gdev waiver passes', t => {
  const s = sandbox(t);
  stackedPr(s, { base: 'develop', spec: '# 00027\n' });
  fail(s.cli('pr-check', [101]), /Spec nova exige a linha Origem:/);
  stackedPr(s, { base: 'develop', spec: '# 00027\n\nDispensa de origem: luvittor; 2026-12-25; Issue #202\n' });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido/);
});

test('pr-check: an existing spec (not added by the PR) without Origem is not retroactively refused', t => {
  const s = sandbox(t);
  stackedPr(s, { base: 'develop', spec: '# 00027\n', status: 'modified' });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido/);
});

test('pr-check: a PR to a branch that is not develop and has no spec is refused', t => {
  const s = sandbox(t);
  s.change(v => {
    v.pulls[101] = pullRequest(101, 28, { body: 'Refs #28', base: { ref: PARENT, sha: 'parent-sha' } });
    v.pullFiles[101] = [{ filename: 'docs/fix.md' }];
  });
  fail(s.cli('pr-check', [101]), /PR deve apontar para develop/);
  assert.deepEqual(s.mutations(), []);
});

test('pr-sync: a stacked PR merged into its parent leaves the Project status untouched', t => {
  const s = sandbox(t);
  stackedPr(s);
  s.change(v => {
    Object.assign(v.pulls[101], { state: 'closed', merged: true, merged_at: '2026-12-25T00:00:00Z', merge_commit_sha: 'merge-101' });
    v.issues[27] = issue(27, 'Feature');
    v.items.I_27 = { id: 'ITEM_I_27', status: 'Review' };
  });
  assert.match(ok(s.cli('pr-sync', [101])), /Review -> Review \(no-op\)/);
  assert.equal(s.state().items.I_27.status, 'Review');
  noWrites(s);
});

test('pr-check: a spec moved in from a non-spec path counts as new and needs Origem', t => {
  const s = sandbox(t);
  stackedPr(s, { base: 'develop', spec: '# 00027\n', status: 'renamed' });
  s.change(v => { v.pullFiles[101][0].previous_filename = 'notes.md'; });
  fail(s.cli('pr-check', [101]), /Spec nova exige a linha Origem:/);
  s.change(v => { v.pullFiles[101][0].previous_filename = 'specs/00027-old-name/spec.md'; });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido/);
});

test('from-issue --base: a parent with an older template still yields a spec with Origem', t => {
  const s = sandbox(t);
  const template = '.specify/templates/overrides/spec-template.md';
  const current = s.git('branch', '--show-current');
  s.git('remote', 'set-url', 'origin', s.remote);
  s.git('switch', '-c', PARENT);
  writeFileSync(path.join(s.repo, template), readFileSync(path.join(s.repo, template), 'utf8').replace(/^Origem:.*\n/m, ''));
  s.git('add', template);
  s.git('commit', '-m', 'older template');
  s.git('push', '-u', 'origin', 'HEAD');
  s.git('switch', current);
  s.git('remote', 'set-url', 'origin', GITHUB);
  const work = JSON.parse(ok(s.cli('from-issue', [27, '--start', '--base', PARENT])));
  assert.match(readFileSync(path.join(s.repo, work.directory, 'spec.md'), 'utf8'), new RegExp(`^Issue: .*\\nOrigem: ${PARENT}$`, 'm'));
});

test('pr-create: a legacy spec is recognised even without a local origin/develop ref', t => {
  const s = sandbox(t, { branch: 'feat/00027-technical-fixture-27', specs: ['00027-technical-fixture-27'] });
  s.git('update-ref', '-d', 'refs/remotes/origin/develop');
  ok(s.cli('pr-create'));
  assert.equal(s.state().pulls[101].base.ref, 'develop');
});
