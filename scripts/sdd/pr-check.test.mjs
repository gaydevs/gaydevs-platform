import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sandbox, issue, pullRequest, ok, fail } from './sandbox/index.mjs';

const noWrites = s => assert.deepEqual(s.mutations(), []);
const root = fileURLToPath(new URL('../../', import.meta.url));

test('pr-check: valid manual PR to develop is read-only', t => {
  const s = sandbox(t);
  s.change(v => {
    v.pulls[101] = pullRequest(101, 27);
    v.contents ||= {};
    v.contents['base-101:specs/00027-technical-fixture-27/spec.md'] = '# 00027 — spec antiga, sem a marcação\n';
    v.pullFiles[101] = [{ filename: 'specs/00027-technical-fixture-27/spec.md' }];
  });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido/);
  const calls = s.calls().map(c => [c.method, c.endpoint]);
  assert.ok(calls.every(([method]) => method === 'GET'));
  // The /sdd-review check then reads the spec and the PR commits, always GET.
  assert.deepEqual(calls.slice(0, 7), [
    ['GET', 'repos/gaydevs/gaydevs-platform/pulls/101'],
    ['GET', 'repos/gaydevs/gaydevs-platform/pulls/101/files?per_page=100'],
    ['GET', 'repos/gaydevs/gaydevs-platform/issues/27'],
    ['GET', 'repos/gaydevs/gaydevs-platform/issues/27/comments?per_page=100'],
    ['GET', 'repos/gaydevs/gaydevs-platform/issues/27/issue-field-values?per_page=100'],
    ['GET', 'repos/gaydevs/gaydevs-platform/issues/27/dependencies/blocked_by?per_page=100'],
    ['GET', 'repos/gaydevs/gaydevs-platform/issues/27/dependencies/blocking?per_page=100'],
  ]);
  noWrites(s);
});

test('pr-check: a PR whose file list passes 1 MB is still validated', t => {
  // Node's default spawnSync maxBuffer is 1 MiB; the files endpoint returns every patch.
  const s = sandbox(t);
  s.change(v => {
    v.pulls[101] = pullRequest(101, 27);
    v.contents ||= {};
    v.contents['base-101:specs/00027-technical-fixture-27/spec.md'] = '# 00027 — spec antiga, sem a marcação\n';
    v.pullFiles[101] = [
      { filename: 'specs/00027-technical-fixture-27/spec.md', patch: '+'.repeat(1_500_000) },
      { filename: 'frontend/src/large.ts', patch: '-'.repeat(1_500_000) },
    ];
  });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido/);
  noWrites(s);
});

test('pr-check: existing local spec requires Spec even when PR does not change spec.md', t => {
  const s = sandbox(t, { specs: ['00028-existing-bug-spec'] });
  s.change(v => {
    v.pulls[101] = pullRequest(101, 28, { body: 'Refs #28' });
    v.pullFiles[101] = [{ filename: 'docs/fix.md' }];
  });
  fail(s.cli('pr-check', [101]), /exige exatamente um Spec/);
  noWrites(s);

  s.change(v => {
    v.pulls[101].body = 'Spec: 00028\nRefs #28';
  });
  assert.match(ok(s.cli('pr-check', [101])), /Spec: 00028/);
  noWrites(s);
});

test('pr-check: Spec remains invalid for non-Feature work without an actual spec', t => {
  const s = sandbox(t);
  s.change(v => {
    v.pulls[101] = pullRequest(101, 28, { body: 'Spec: 00028\nRefs #28' });
    v.pullFiles[101] = [{ filename: 'docs/fix.md' }];
  });
  fail(s.cli('pr-check', [101]), /só deve ser informado quando houver spec/);
  noWrites(s);
});

for (const [label, body, pattern] of [
  ['missing Refs', 'Spec: 00027', /exatamente um Refs/],
  ['multiple Refs', 'Spec: 00027\nRefs #27\nRefs #28', /exatamente um Refs/],
  ['divergent Spec', 'Spec: 00028\nRefs #27', /corresponder/],
  ['closing keyword', 'Spec: 00027\nCloses #27\nRefs #27', /Closes\/Fixes\/Resolves/],
]) test(`pr-check: ${label} fails without writes`, t => {
  const s = sandbox(t);
  s.change(v => {
    v.pulls[101] = pullRequest(101, 27, { body });
    v.pullFiles[101] = [{ filename: 'specs/00027-technical-fixture-27/spec.md' }];
  });
  fail(s.cli('pr-check', [101]), pattern);
  noWrites(s);
});

for (const [label, changes, pattern] of [
  ['missing Issue', { issue: undefined }, /Missing fixture Issue 27/],
  ['PR number instead of Issue', { issue: issue(27, 'Feature', { pull_request: {} }) }, /pertence a um PR/],
  ['non-SDD Issue', { issue: issue(27, 'Task') }, /fora do SDD/],
  ['missing Spec for spec work', { body: 'Refs #27' }, /exige exatamente um Spec/],
]) test(`pr-check: ${label} fails without writes`, t => {
  const s = sandbox(t);
  s.change(v => {
    if (Object.hasOwn(changes, 'issue') && changes.issue === undefined) delete v.issues[27];
    else if (changes.issue) v.issues[27] = changes.issue;
    v.pulls[101] = pullRequest(101, 27, changes.body ? { body: changes.body } : {});
    v.pullFiles[101] = [{ filename: 'specs/00027-technical-fixture-27/spec.md' }];
  });
  fail(s.cli('pr-check', [101]), pattern);
  noWrites(s);
});

const stackedPull = v => {
  v.pulls[101] = pullRequest(101, 27);
  v.pullFiles[101] = [
    { filename: 'specs/00027-technical-fixture-27/spec.md', status: 'added' },
    { filename: 'specs/00099-open-parent/spec.md', status: 'added' },
  ];
};

test('pr-check: a spec of another work that is not in develop fails and explains the alternative', t => {
  const s = sandbox(t);
  s.change(stackedPull);
  const result = s.cli('pr-check', [101]);
  fail(result, /Trabalho empilhado.*specs\/00099-open-parent/);
  assert.match(result.stderr, /blocked by/);
  assert.match(result.stderr, /merge commit/);
  noWrites(s);
});

test('pr-check: a spec folder name with a control character cannot start a workflow command', t => {
  // The forged folder is the only foreign one: it is still stacked work, and its name shows
  // neutralized, without any control character.
  for (const control of ['\n', '\r', '\r\n', '\u001b', '\u007f']) {
    const s = sandbox(t);
    s.change(v => {
      v.pulls[101] = pullRequest(101, 27);
      v.pullFiles[101] = [
        { filename: 'specs/00027-technical-fixture-27/spec.md', status: 'added' },
        { filename: `specs/00098-x${control}::warning::forjado/spec.md`, status: 'added' },
      ];
    });
    const result = s.cli('pr-check', [101]);
    fail(result, /Trabalho empilhado/);
    const neutral = '?'.repeat(control.length);
    assert.ok(result.stderr.includes(`specs/00098-x${neutral}::warning::forjado`), JSON.stringify(result.stderr));
    assert.doesNotMatch(result.stderr, /^::/m);
    assert.doesNotMatch(result.stderr, /[\r\u0000-\u0009\u000b-\u001f\u007f]/);
    noWrites(s);
  }
});

test('pr-check: the stacking lock reads the PR base commit, like the review, not the develop tip', t => {
  const s = sandbox(t);
  s.change(v => {
    stackedPull(v);
    // The mother spec reached develop after the PR's base commit.
    v.specsByRef = { develop: ['00027-technical-fixture-27', '00099-open-parent'], [v.pulls[101].base.sha]: ['00027-technical-fixture-27'] };
  });
  fail(s.cli('pr-check', [101]), /Trabalho empilhado.*specs\/00099-open-parent/);
  s.change(v => { v.specsByRef[v.pulls[101].base.sha].push('00099-open-parent'); });
  assert.doesNotMatch(s.cli('pr-check', [101]).stderr, /Trabalho empilhado/);
  noWrites(s);
});

test('pr-check: a spec already in develop does not count as stacking', t => {
  const s = sandbox(t);
  s.change(v => {
    stackedPull(v);
    // The PR's own spec is in develop too: unmarked and not new, it is exempt from the
    // /sdd-review (REQ-053), so only the stacking rule is under test.
    v.baseSpecs = ['00027-technical-fixture-27', '00099-open-parent'];
  });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido/);
  noWrites(s);
});

test('pr-check: a truncated file list fails closed', t => {
  const s = sandbox(t);
  s.change(v => {
    v.pulls[101] = pullRequest(101, 27, { changed_files: 2 });
    v.pullFiles[101] = [{ filename: 'specs/00027-technical-fixture-27/spec.md' }];
  });
  fail(s.cli('pr-check', [101]), /incompleta \(1 de 2\)/);
  noWrites(s);
});

test('pr-check workflow uses pull_request and read-only permissions only', t => {
  const workflow = readFileSync(path.join(root, '.github/workflows/sdd-pr-check.yml'), 'utf8');
  assert.match(workflow, /pull_request:/);
  assert.doesNotMatch(workflow, /pull_request_target/);
  assert.doesNotMatch(workflow, /GH_PROJECT|APP_ID|PRIVATE_KEY|contents:\s*write|issues:\s*write|pull-requests:\s*write/);
});
