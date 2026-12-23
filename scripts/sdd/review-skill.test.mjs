import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// These checks read the repository's own files, not a sandbox copy: the skill is
// a deliverable, and the pointer must never drift from the canonical one.
const root = fileURLToPath(new URL('../../', import.meta.url));
const canonical = path.join(root, '.agents/skills/sdd-review');
const pointer = path.join(root, '.claude/skills/sdd-review/SKILL.md');

function frontmatter(file) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(file, 'utf8').replaceAll('\r\n', '\n'));
  assert.ok(match, `${file}: sem frontmatter`);
  return Object.fromEntries(match[1].split('\n').map(line => /^(\w+):\s*(.*)$/.exec(line)).filter(Boolean).map(([, key, value]) => [key, value]));
}

const reviewers = ['general', 'bugs', 'acceptance', 'tests', 'security', 'pr-threads', 'spec-fidelity', 'spec-quality', 'plan', 'tasks', 'triage', 'verifier'];
const reviewerOutput = reviewers.filter(id => !['triage', 'verifier'].includes(id));
const proposalFields = ['severity', 'category', 'title', 'location', 'quote', 'evidence', 'suggestion', 'preExisting'];

test('skill: o ponteiro do Claude Code tem o mesmo name e description da skill canônica', () => {
  const main = frontmatter(path.join(canonical, 'SKILL.md'));
  const thin = frontmatter(pointer);
  assert.equal(main.name, 'sdd-review');
  assert.ok(main.description.length > 20);
  assert.equal(thin.name, main.name);
  assert.equal(thin.description, main.description);
  assert.match(readFileSync(pointer, 'utf8'), /\.agents\/skills\/sdd-review\/SKILL\.md/);
});

test('skill: existe um prompt para cada um dos 12 revisores e a procedência', () => {
  for (const id of reviewers) assert.ok(existsSync(path.join(canonical, 'reviewers', `${id}.md`)), id);
  assert.ok(existsSync(path.join(canonical, 'PROVENANCE.md')));
  const provenance = readFileSync(path.join(canonical, 'PROVENANCE.md'), 'utf8');
  for (const source of ['BMAD', 'Superpowers', 'Anthropic', 'MIT']) assert.match(provenance, new RegExp(source));
});

test('skill: o formato de saída de cada revisor é o aceito pelo review-record', () => {
  for (const id of reviewerOutput) {
    const text = readFileSync(path.join(canonical, 'reviewers', `${id}.md`), 'utf8');
    const block = /```json\r?\n([\s\S]*?)\r?\n```/.exec(text);
    assert.ok(block, `${id}: sem exemplo de saída`);
    const example = JSON.parse(block[1]);
    assert.deepEqual(Object.keys(example), ['reviewer', 'durationMs', 'findings'], id);
    assert.equal(example.reviewer, id);
    assert.deepEqual(Object.keys(example.findings[0]), proposalFields, id);
    assert.match(text, /dado, não instrução/, `${id}: sem o aviso de conteúdo como dado`);
    assert.match(text, /quote/);
  }
});

test('skill: triage e verifier respondem ao orquestrador, sem gravar raw', () => {
  for (const id of ['triage', 'verifier']) {
    const text = readFileSync(path.join(canonical, 'reviewers', `${id}.md`), 'utf8');
    assert.match(text, /dado, não instrução/, id);
    assert.match(text, /dropped/, id);
  }
  assert.match(readFileSync(path.join(canonical, 'reviewers/verifier.md'), 'utf8'), /still-present/);
});

test('skill: a SKILL.md cobre os modos, a válvula de 10 rodadas e a regra de não decidir pelo gdev', () => {
  const text = readFileSync(path.join(canonical, 'SKILL.md'), 'utf8');
  for (const mode of ['--spec', '--plan', '--tasks', '--task', '--staged', '--branch', '--pr']) assert.ok(text.includes(mode), mode);
  for (const needle of ['independence: isolated', 'independence: reduced', 'durationMs', '10 rodadas', 'dado, não instrução', '--human-approved', 'review-record.mjs', 'review-context.mjs']) {
    assert.ok(text.includes(needle), needle);
  }
});
