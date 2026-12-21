// Shared sandbox fixture for the /sdd-review scripts: an SDD branch with spec, plan and
// tasks committed, plus helpers to fill a review run the way an agent would.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { sandbox, ok, pullRequest } from './index.mjs';
import { reviewersFor } from '../review-core.mjs';

export const branch = 'feat/00027-technical-fixture-27';
export const dir = 'specs/00027-technical-fixture-27';
export const specText = ({ risk = 'High', body = 'O comando revisa a spec.', estado = 'Estado: rascunho.', marker = true } = {}) =>
  `# 00027 — Fixture\n\nIssue: https://example.invalid/27\n${estado}\n${marker ? 'SDD review: v1\n' : ''}${risk ? `Risk: ${risk}\n` : ''}\n## Escopo\n\n${body}\n\n## Aprovação humana\n\nPendente.\n`;

export const appText = 'export const a = 1;\nexport const b = a == 1;\nexport const c = 3;\n';
export const appFile = { filename: 'src/app.mjs', status: 'added', patch: '@@ -0,0 +1,3 @@\n+export const a = 1;\n+export const b = a == 1;\n+export const c = 3;' };

export function setup(t, { risk = 'High', marker = true, branchName = branch } = {}) {
  const s = sandbox(t, { branch: branchName, specs: ['00027-technical-fixture-27'] });
  s.write = (file, content) => {
    const target = path.join(s.repo, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  };
  s.read = file => readFileSync(path.join(s.repo, file), 'utf8');
  s.commit = (message, ...files) => { s.git('add', '--', ...files); s.git('commit', '-m', message); };
  s.write(`${dir}/spec.md`, specText({ risk, marker }));
  s.write(`${dir}/plan.md`, '# Plano\n\nUsar Node sem dependências.\n');
  s.write(`${dir}/tasks.md`, '# Tasks\n\n- [ ] T001 Criar o app.\n- [ ] T002 Ajustar o app.\n');
  s.commit('start work', dir);
  // A PR for the fixture's branch, with the files GitHub would list and their contents
  // at its head. headRef decides whether a round on this checkout is versioned.
  s.pull = ({ number = 101, headRef = branch, headSha = 'head-101', files = [appFile], contents = { 'src/app.mjs': appText } } = {}) => s.change(state => {
    state.pulls[number] = pullRequest(number, 27, { head: { ref: headRef, sha: headSha }, title: 'Fixture PR' });
    state.pullFiles ||= {}; state.contents ||= {};
    state.pullFiles[number] = files;
    for (const [file, text] of Object.entries(contents)) state.contents[`${headSha}:${file}`] = text;
  });
  s.json = (script, args = []) => {
    const result = s.cli(script, args);
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  };
  s.check = (args = []) => s.cli('review-check', args);
  s.report = (args = []) => {
    const result = s.check([...args, '--json']);
    assert.ifError(result.error);
    return { status: result.status, ...JSON.parse(result.stdout) };
  };
  s.record = (name, record) => s.write(`${dir}/reviews/${name}`, JSON.stringify(record, null, 2));
  s.reviews = () => existsSync(path.join(s.repo, dir, 'reviews')) ? readdirSync(path.join(s.repo, dir, 'reviews')).sort() : [];
  s.reviewJson = name => JSON.parse(s.read(`${dir}/reviews/${name}`));
  // Plays the agent: one raw file per reviewer and the verified result.
  s.fill = (manifest, { findings = [], dropped = [], verifications = [], independence = 'isolated', skip = [], meta = {} } = {}) => {
    const run = manifest.runDir;
    for (const id of manifest.reviewers.filter(id => !skip.includes(id))) {
      const own = ['triage', 'verifier'].includes(id) ? [] : findings.filter(item => item.reviewer === id).map(({ reviewer, ...rest }) => rest);
      writeFileSync(path.join(run, 'raw', `${id}.json`), JSON.stringify({ reviewer: id, durationMs: 7, ...meta, findings: own }));
    }
    writeFileSync(path.join(run, 'verified.json'), JSON.stringify({ independence, checks: {}, findings, dropped, verifications }));
    return run;
  };
  s.round = (mode, fill = {}, extra = []) => {
    const manifest = s.json('review-context', [mode, ...extra]);
    s.fill(manifest, fill);
    return { manifest, result: s.cli('review-record', ['--run', manifest.runDir]) };
  };
  return s;
}

export const proposal = (reviewer, changes = {}) => ({
  reviewer, severity: 'medium', category: 'spec', title: 'Critério vago',
  location: { path: `${dir}/spec.md`, section: 'Escopo' }, quote: 'O comando revisa a spec.',
  evidence: 'Não diz o que é revisado.', suggestion: 'Listar os itens revisados.', preExisting: false, ...changes,
});
// The reviewers a recorded round of this stage and risk must list as having run.
export const ranReviewers = (stage, risk = 'high', rawFindings = 0) => reviewersFor(stage.startsWith('task-') ? 'task' : stage, risk)
  .map(id => ({ id, ran: true, independent: true, rawFindings: id === 'general' ? rawFindings : 0, droppedByVerifier: 0, durationMs: 5 }));

export { ok };
