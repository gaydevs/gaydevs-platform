import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sandbox, issue, ok, fail } from './sandbox/index.mjs';

const noWrites = s => assert.deepEqual(s.mutations(), []);

test('pr-create: creates a referenced PR and the existing check accepts it', t => {
  const s = sandbox(t, {
    branch: 'feat/00027-technical-fixture-27',
    specs: ['00027-technical-fixture-27'],
  });
  assert.match(ok(s.cli('pr-create', ['--title', 'Custom title', '--body', 'Summary and test notes. \n'])), /PR #101 criado/);
  const create = s.calls().find(call => call.method === 'POST');
  assert.equal(create.endpoint, 'repos/gaydevs/gaydevs-platform/pulls');
  assert.deepEqual(create.body, {
    title: 'Custom title',
    head: 'feat/00027-technical-fixture-27',
    base: 'develop',
    body: 'Summary and test notes. \n\n\nSpec: 00027\nRefs #27',
  });
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido para Issue #27/);
  assert.equal(s.mutations().length, 1);
  assert.deepEqual(s.mutations()[0].body, create.body);
});

// A real warning passed on by pr-create is covered in review-flow.test.mjs, with a marked spec.
test('pr-create: spec sem a marcação é anunciada como isenta e o PR é criado', t => {
  const s = sandbox(t, { branch: 'feat/00027-technical-fixture-27', specs: ['00027-technical-fixture-27'] });
  const output = ok(s.cli('pr-create'));
  assert.match(output, /PR #101 criado/);
  assert.match(output, /isenta/, 'a saída do review-check é repassada');
});

test('pr-create: uses Issue title and omits Spec for a non-Feature without one', t => {
  const s = sandbox(t, { branch: 'fix/00028-fix-fixture', published: true });
  assert.match(ok(s.cli('pr-create')), /PR #101 criado/);
  const pull = s.state().pulls[101];
  assert.equal(pull.title, 'Technical fixture 28');
  assert.equal(pull.body, 'Refs #28');
  assert.match(ok(s.cli('pr-check', [101])), /contrato SDD válido para Issue #28/);
});

for (const [label, branch, specs, state, pattern, published] of [
  ['invalid branch', 'main', [], undefined, /Branch atual inválida/, true],
  ['missing Issue', 'feat/99999-missing-fixture', [], undefined, /Missing fixture Issue 99999/, true],
  ['prefix/type mismatch', 'fix/00027-wrong-type', [], undefined, /não corresponde ao tipo Feature/, true],
  ['closed Issue', 'feat/00027-closed-fixture', [], undefined, /Issue precisa estar aberta/, true],
  ['Feature missing spec', 'feat/00027-no-spec', [], undefined, /exige uma spec/, true],
  ['ambiguous spec', 'feat/00027-ambiguous-spec', ['00027-first', '00027-second'], undefined, /Mais de uma spec encontrada/, true],
  ['unpublished branch', 'feat/00027-unpublished', ['00027-local-spec'], undefined, /ainda não está publicada/, false],
]) {
  test(`pr-create: ${label} fails without creating a PR`, t => {
    const s = sandbox(t, {
      branch,
      specs,
      state,
      published,
    });
    if (label === 'closed Issue') s.change(v => { v.issues[27].state = 'closed'; });
    fail(s.cli('pr-create'), pattern);
    noWrites(s);
  });
}

test('pr-create: rejects additional content that duplicates mandatory references', t => {
  const s = sandbox(t, { branch: 'fix/00028-conflicting-body' });
  fail(s.cli('pr-create', ['--body', 'Refs #28']), /exatamente um Refs/);
  noWrites(s);
});

test('pr-create: rejects additional content with a conflicting Spec ID', t => {
  const s = sandbox(t, {
    branch: 'feat/00027-conflicting-spec',
    specs: ['00027-technical-fixture-27'],
  });
  fail(s.cli('pr-create', ['--body', 'Spec: 00028']), /no máximo um Spec/);
  noWrites(s);
});

test('pr-create: rejects closing keywords before creating a PR', t => {
  const s = sandbox(t, { branch: 'fix/00028-closing-keyword' });
  fail(s.cli('pr-create', ['--body', 'Resolves #28']), /Closes\/Fixes\/Resolves/);
  noWrites(s);
});

for (const args of [
  ['--unknown', 'value'],
  ['--title'],
  ['--body', '--title'],
  ['--title', 'One', '--title', 'Two'],
]) test(`pr-create: rejects invalid arguments (${args.join(' ')})`, t => {
  const s = sandbox(t, { branch: 'fix/00028-invalid-arguments' });
  fail(s.cli('pr-create', args), /Opção|Informe/);
  noWrites(s);
});

test('pr-create: accepts Issue without marker when native SDD type is valid', t => {
  const s = sandbox(t, { branch: 'fix/00028-no-marker' });
  s.change(v => { v.issues[28] = issue(28, 'Bug', { body: 'No form marker' }); });
  assert.match(ok(s.cli('pr-create')), /PR #101 criado/);
  assert.equal(s.state().pulls[101].body, 'Refs #28');
});

function commitSpec(s, folder) {
  mkdirSync(path.join(s.repo, 'specs', folder), { recursive: true });
  writeFileSync(path.join(s.repo, 'specs', folder, 'spec.md'), '# Technical fixture\n');
  s.git('add', 'specs');
  s.git('commit', '-m', `add ${folder}`);
}
// The sandbox only allows first-publication pushes, so the bare remote pulls the branch instead.
const publish = (s, branch) => ok(s.run('git', ['fetch', s.repo, `+refs/heads/${branch}:refs/heads/${branch}`], s.remote));

test('pr-create: refuses a branch stacked on another open work branch', t => {
  const s = sandbox(t, { branch: 'fix/00028-stacked' });
  commitSpec(s, '00099-open-parent');
  publish(s, 'fix/00028-stacked');
  fail(s.cli('pr-create'), /Trabalho empilhado.*specs\/00099-open-parent/);
  noWrites(s);
});

test('pr-create: bringing develop in with a merge commit is not stacking', t => {
  const s = sandbox(t, { branch: 'fix/00028-merged-develop' });
  s.git('switch', 'develop');
  commitSpec(s, '00099-merged-parent');
  publish(s, 'develop');
  s.git('switch', 'fix/00028-merged-develop');
  s.git('merge', '--no-ff', '-m', 'merge develop', 'develop');
  assert.match(ok(s.cli('pr-create')), /PR #101 criado/);
});

test('pr-create: a parent merged into develop stops counting without updating the branch', t => {
  const s = sandbox(t, { branch: 'fix/00028-parent-merged' });
  commitSpec(s, '00099-merged-parent');
  publish(s, 'fix/00028-parent-merged');
  s.git('switch', 'develop');
  s.git('merge', '--no-ff', '-m', 'merge parent', 'fix/00028-parent-merged');
  publish(s, 'develop');
  s.git('switch', 'fix/00028-parent-merged');
  assert.match(ok(s.cli('pr-create')), /PR #101 criado/);
});

test('pr-create: a parent squashed into develop counts as present in the base', t => {
  const s = sandbox(t, { branch: 'fix/00028-parent-squashed' });
  commitSpec(s, '00099-integração');
  publish(s, 'fix/00028-parent-squashed');
  s.git('switch', 'develop');
  commitSpec(s, '00099-integração');
  s.git('commit', '--allow-empty', '-m', 'keep develop apart');
  publish(s, 'develop');
  s.git('switch', 'fix/00028-parent-squashed');
  assert.match(ok(s.cli('pr-create')), /PR #101 criado/);
});

test('pr-create: validates the published tip, not the local HEAD', t => {
  const s = sandbox(t, { branch: 'fix/00028-unpushed-removal' });
  commitSpec(s, '00099-open-parent');
  publish(s, 'fix/00028-unpushed-removal');
  s.git('rm', '-r', 'specs/00099-open-parent');
  s.git('commit', '-m', 'remove parent spec locally');
  fail(s.cli('pr-create'), /Trabalho empilhado/);
  noWrites(s);
});
