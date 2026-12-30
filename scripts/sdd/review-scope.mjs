// What a /sdd-review round covers, read from the spec and from git. review-context,
// review-record, review-decide and review-check all use these functions, so the scope
// written by one is byte-identical to the scope checked by the others.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { config, currentSddBranch, git, localSpecDirectory, root, specIdForIssue, specMarker, specRisk } from './core.mjs';
import { branchSpec, chooseOrigin, defaultLimit, limitCandidates, originCandidates } from './review-origin.mjs';
import { activeBypass, branchDiffHash, changedDocuments, documentGlobs, stableDiffArgs, documentHash, documentsPathspec, lostRecords, reviewsPathspec, riskReduced, strayReviewFiles, textHash } from './review-core.mjs';

export const baseRef = () => `origin/${config.baseBranch}`;
export const repoPath = file => path.relative(root, file).replaceAll('\\', '/');
export const documentModes = ['spec', 'plan', 'tasks'];

function unmarkedRisk(specText) {
  try { return specRisk(specText) ?? 'high'; } catch { return 'high'; }
}

// The spec of the current SDD branch. Outside one, returns null when allowed.
export function reviewTarget({ required = true } = {}) {
  let issue;
  try {
    issue = currentSddBranch().issueNumber;
  } catch {
    if (required) throw new Error('Fora de uma branch SDD, só --staged e --pr rodam, e sem versionar.');
    return null;
  }
  const id = specIdForIssue(issue);
  const directory = localSpecDirectory(issue);
  if (!directory) {
    // Bug, Refactor and Tech Debt may have no spec: --staged and --pr then run unversioned, at High risk.
    if (required) throw new Error(`Spec ${id} não encontrada.`);
    return null;
  }
  const specText = readFileSync(path.join(directory, 'spec.md'), 'utf8');
  const marked = specMarker(specText);
  return {
    issue, id, directory, specText,
    relativeDirectory: repoPath(directory),
    reviews: path.join(directory, 'reviews'),
    marked,
    // Spec without a Risk line counts as High, marked or not. The line is only parsed for a
    // marked spec: an unmarked one is exempt, whatever its Risk line says ("N/A" in old specs).
    risk: marked ? specRisk(specText) ?? 'high' : unmarkedRisk(specText),
  };
}

// True when the base branch has no folder for this spec ID: the work creates the spec, so it
// is not one of the old specs the missing marker exempts (REQ-053). Without a readable base
// nothing is known, and the spec keeps today's exemption.
export function specNewAtBase(target) {
  let names;
  try { names = git('ls-tree', '--name-only', `${baseRef()}:specs`).split('\n').filter(Boolean); } catch { return false; }
  return !names.some(name => name.startsWith(`${target.id}-`));
}

// True when the base of the branch or one of its commits carried the marker that the current
// text lacks: removing it must not exempt the spec (the PR check blocks the same case). Like
// the PR check, only the base and the branch's own commits count: a removal a gdev already
// let through in a merged PR is not this branch's.
export function markerRemoved(target) {
  const relativeSpec = `${target.relativeDirectory}/spec.md`;
  return branchCommits(relativeSpec).some(commit => {
    try { return specMarker(git('cat-file', '-p', `${commit}:${relativeSpec}`)); } catch { return false; }
  });
}
// The base of the branch and the branch's own commits that touched a path. A base with no
// common ancestor (a shallow clone) falls back to develop itself.
function branchCommits(file) {
  let base;
  try { base = git('merge-base', baseRef(), 'HEAD'); } catch { base = git('rev-parse', baseRef()); }
  return [base, ...git('log', '--reverse', '--format=%H', `${base}..HEAD`, '--', file).split('\n').filter(Boolean)];
}
// The highest risk the marked spec had, from the base of the branch to its last commit: an
// escalation made on the branch cannot be undone without a gdev.
export function highestRisk(target) {
  const relativeSpec = `${target.relativeDirectory}/spec.md`;
  let highest = target.risk;
  for (const commit of branchCommits(relativeSpec)) {
    let text;
    // A commit without the spec (not created yet, or deleted) has no risk to compare.
    try { text = git('cat-file', '-p', `${commit}:${relativeSpec}`); } catch { continue; }
    if (!specMarker(text)) continue;
    let risk;
    try { risk = specRisk(text) ?? 'high'; } catch { risk = 'high'; }
    if (riskReduced(risk, highest)) highest = risk;
  }
  return highest;
}

// What breaks the registry on this branch: a record deleted or edited after it was committed,
// or a file under reviews/ that is not a record of this spec (it would escape every review).
export function registryErrors(target) {
  const reviews = `${target.relativeDirectory}/reviews`;
  const entries = commit => git('ls-tree', '-z', commit, '--', `${reviews}/`).split('\0').filter(Boolean).map(line => {
    const [, sha, file] = /^\S+ \S+ (\S+)\t(.+)$/s.exec(line);
    return { name: file.slice(reviews.length + 1), sha, where: commit };
  });
  const read = (commit, name) => git('cat-file', '-p', `${commit ?? 'HEAD'}:${reviews}/${name}`);
  const added = git('diff', '--name-only', '-z', '--no-renames', '--diff-filter=d', `${baseRef()}...HEAD`, '--', ':(glob)specs/*/reviews/**').split('\0').filter(Boolean);
  return [...lostRecords(branchCommits(reviews).flatMap(entries), entries('HEAD'), read), ...strayReviewFiles(added, target.id)];
}

export function documentScope(target, artifact) {
  const file = path.join(target.directory, `${artifact}.md`);
  if (!existsSync(file)) throw new Error(`${artifact}.md não encontrado em ${target.relativeDirectory}.`);
  return { artifact, path: `${target.relativeDirectory}/${artifact}.md`, contentHash: documentHash(readFileSync(file, 'utf8')) };
}

export function currentScopes(target) {
  const current = {};
  for (const artifact of documentModes) {
    if (existsSync(path.join(target.directory, `${artifact}.md`))) current[artifact] = documentScope(target, artifact).contentHash;
  }
  current.branch = branchDiffHash(git, baseRef());
  return current;
}

// The bypass in force for the PR of this branch, if a gdev recorded one.
export const branchBypass = (target, records) => activeBypass(records, name => {
  try { git('cat-file', '-e', `${baseRef()}:${target.relativeDirectory}/reviews/${name}`); return true; } catch { return false; }
});

export const headCommit = () => git('rev-parse', 'HEAD');

// The reviewers' own rules. In --branch and --pr they are read from develop, so a
// change under review cannot loosen the review of itself (D4). The scripts do run from the
// branch, so a change to them is flagged too.
export const reviewerPromptDirectory = '.agents/skills/sdd-review/reviewers';
export const reviewerPaths = ['.agents/skills/sdd-review/', '.claude/skills/sdd-review/', 'scripts/sdd/review-', 'scripts/sdd/core.mjs', 'scripts/sdd/pr-check.mjs'];
export const touchesReviewer = files => files.some(file => reviewerPaths.some(prefix => file.startsWith(prefix)));
export function developPrompt(id) {
  try {
    return git('cat-file', '-p', `${baseRef()}:${reviewerPromptDirectory}/${id}.md`);
  } catch {
    return null;
  }
}

// Uncommitted changes, ignoring the review records the flow writes itself. git() trims
// the output, so the first line may have lost its leading status space.
export function uncommittedFiles() {
  return git('status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean)
    .map(line => /^[ MADRCUT?!]{1,2} (.+)$/.exec(line)?.[1] ?? line)
    .map(file => file.includes(' -> ') ? file.split(' -> ')[1] : file)
    .map(file => file.replace(/^"|"$/g, ''))
    .filter(file => !/^specs\/[^/]+\/reviews\//.test(file));
}
export function assertCommitted() {
  const files = uncommittedFiles();
  if (files.length) throw new Error(`Há alterações sem commit (${files.slice(0, 5).join(', ')}). Faça commit antes de revisar código.`);
}

// The output is fixed whatever the user's git config says: the parsers below read a/ and b/,
// and the hashes must match on another machine (stableDiffArgs).
const diffArgs = stableDiffArgs;
// NUL-delimited: git quotes names with accents or quotes otherwise, and the quoted text is
// not a path any later git command would accept.
export function branchFiles() {
  return git('diff', '--name-only', '-z', '--no-renames', `${baseRef()}...HEAD`, '--', '.', reviewsPathspec).split('\0').filter(Boolean);
}
export function branchDiff() {
  return git(...diffArgs, `${baseRef()}...HEAD`, '--', '.', reviewsPathspec);
}
// The base is the merge base, the point the three-dot diff starts at: a fetch that moves
// develop without a merge into the branch changes neither it nor the diff, so it does not
// invalidate a round under way.
export function branchScope() {
  let base;
  try { base = git('merge-base', baseRef(), 'HEAD'); } catch { base = git('rev-parse', baseRef()); }
  return { baseCommit: base, headCommit: headCommit(), diffHash: branchDiffHash(git, baseRef()) };
}

// The commit the last branch round reviewed, when the next round can review only what came
// after it (CodeRabbit's per-push review): { base } for an incremental round, or { reason }
// for the whole branch. A merge since then brings develop's changes and its conflict
// resolutions, which no per-commit diff separates: the whole branch is reviewed again.
export function branchIncrement(records, risk, limit = defaultLimit) {
  const last = records.filter(record => record.schema === 'sdd-review/round@1' && record.stage === 'branch').at(-1);
  const previous = last?.scope?.headCommit;
  if (!previous) return firstRoundIncrement(limit);
  // An escalation asks for reviewers the earlier rounds did not have: they read everything.
  if (riskReduced(risk, last.risk)) return { reason: `o risco subiu de ${last.risk} para ${risk} desde a última revisão da branch: revisão da branch inteira com os revisores do novo nível` };
  if (!/^[0-9a-f]{40}$/.test(previous) || !isAncestor(previous)) return { reason: `o commit da última revisão da branch (${String(previous).slice(0, 12)}) não está no histórico (rebase?): revisão da branch inteira` };
  if (git('log', '--merges', '--format=%H', `${previous}..HEAD`)) return { reason: 'há merge na branch desde a última revisão da branch: revisão da branch inteira' };
  return { base: previous };
}
// The first round has no earlier round to start from, but the branch may have been built on
// another work branch (REQ-049): then only what it added to that branch is reviewed, from the
// point where they diverged. Nothing to choose from keeps the whole branch, with no extra note.
const whole = 'primeira rodada da branch: revisão da branch inteira';
function firstRoundIncrement(limit) {
  try {
    const own = git('rev-parse', '--abbrev-ref', 'HEAD');
    const spec = branchSpec(own);
    if (!spec) return { reason: whole };
    const remote = git('branch', '--remotes', '--format=%(refname)').split('\n').filter(Boolean).map(ref => ref.replace(/^refs\/remotes\/origin\//, ''));
    const picked = originCandidates(remote, spec, own);
    if (picked.reason) return { reason: `primeira rodada da branch: ${picked.reason}: revisão da branch inteira` };
    if (!picked.names.length) return { reason: whole };
    // The ones already in develop are done and merged (REQ-050): not candidates, not counted.
    const merged = new Set(git('branch', '--remotes', '--merged', baseRef(), '--format=%(refname)').split('\n').filter(Boolean).map(ref => ref.replace(/^refs\/remotes\/origin\//, '')));
    const limited = limitCandidates(picked.names, merged, limit);
    if (limited.reason) return { reason: `primeira rodada da branch: ${limited.reason}: revisão da branch inteira` };
    if (!limited.names.length) return { reason: whole };
    const head = git('rev-parse', 'HEAD');
    const measure = range => git('diff', '--numstat', '--no-ext-diff', range, '--', '.', reviewsPathspec).split('\n').filter(Boolean)
      .map(line => line.split('\t')).map(([added, removed]) => (Number(added) || 0) + (Number(removed) || 0));
    const candidates = limited.names.map(name => {
      const changed = measure(`origin/${name}...HEAD`);
      const mergeBase = git('merge-base', `origin/${name}`, 'HEAD');
      return { name, files: changed.length, lines: changed.reduce((sum, lines) => sum + lines, 0), contains: mergeBase === head, mergeBase };
    });
    const chosen = chooseOrigin({ candidates, ownFiles: measure(`${baseRef()}...HEAD`).length, date: candidate => git('log', '-1', '--format=%cI', `origin/${candidate.name}`) });
    if (chosen.reason) return { reason: `primeira rodada da branch: ${chosen.reason}: revisão da branch inteira` };
    return { base: chosen.origin.mergeBase, origin: chosen.origin.name, ignored: limited.ignored };
  } catch (error) {
    return { reason: `primeira rodada da branch: não deu para achar a branch de origem (${error.message}): revisão da branch inteira` };
  }
}
// What changed on the branch since that commit, with the same paths as the branch diff.
// `only` limits it to the branch's own files: when the base is the point where the branch left
// another work branch, a merge of develop since then would otherwise bring develop's files in.
export function incrementDiff(base, only = null) {
  return git(...diffArgs, base, 'HEAD', '--', ...(only ? only.map(file => `:(literal)${file}`) : ['.']), reviewsPathspec);
}

function isAncestor(commit) {
  return git('log', '--format=%H', 'HEAD').split('\n').includes(commit);
}
// The base of the next task review: the head of the previous one, else develop.
export function taskBase(records) {
  const last = records.filter(record => record.schema === 'sdd-review/round@1' && record.stage.startsWith('task-')).at(-1);
  const previous = last?.scope?.headCommit;
  return previous && isAncestor(previous) ? previous : git('rev-parse', baseRef());
}
// A task review covers the commits since the previous task review (or since develop): the
// patches of the branch's own commits (first parent, merge commits left out), so what a
// merge of develop brings never leaks into the task, not even into a file both sides
// changed, and a file restored to its develop content still shows up. The review records
// under reviews/ are left out by the pathspec, since each round would otherwise change the
// very diff it reviews (decision 2 of Phase 2). spec.md, plan.md and tasks.md, from the same
// own commits, enter only when their text changed beyond the administrative edits (marking
// the task done, the state line), like in the branch hash (REQ-033). Conflict resolutions
// inside a merge commit are not part of it (the branch review sees them).
export function taskDiff(base) {
  const range = ['--first-parent', '--no-merges', '--reverse', '--no-show-signature', '--format=', `${base}..HEAD`];
  const patch = paths => git('log', '-p', ...range, ...stableDiffArgs.slice(1), '--', ...paths);
  const code = patch(['.', reviewsPathspec, ...documentsPathspec]);
  // A document counts when one of the branch's own commits changed it beyond the administrative
  // edits, compared with that commit's parent: what develop brought by a merge does not count.
  const globs = documentGlobs.map(glob => `:(glob)${glob}`);
  const commits = git('log', ...range.filter(arg => arg !== '--format='), '--format=%H', '--', ...globs).split('\n').map(line => line.trim()).filter(Boolean);
  const documents = [...new Set(commits.flatMap(commit => {
    const files = git('diff', '--name-only', '-z', '--no-renames', `${commit}^`, commit, '--', ...globs).split('\0').filter(Boolean);
    return changedDocuments(git, `${commit}^`, files, commit).map(([file]) => file);
  }))].sort((a, b) => (a < b ? -1 : Number(a > b)));
  if (!documents.length) return code;
  const text = patch(documents.map(file => `:(literal)${file}`));
  return code ? `${code.replace(/\n?$/, '\n')}${text}` : text;
}
export function taskScope(base) {
  const diff = taskDiff(base);
  return { scope: { baseCommit: base, headCommit: headCommit(), diffHash: textHash(diff) }, diff };
}
export const uncoveredTaskChanges = records => taskDiff(taskBase(records)) !== '';

export function stagedDiff() {
  return git(...diffArgs, '--cached', '--', '.', reviewsPathspec);
}
export function stagedScope() {
  const diff = stagedDiff();
  return { scope: { headCommit: headCommit(), diffHash: textHash(diff) }, diff };
}

// Where a quoted passage must exist: the working tree for documents, the reviewed
// commit for code, the index for staged changes.
export function reviewedContent(mode, scope, file) {
  try {
    if (documentModes.includes(mode)) {
      const target = path.join(root, file);
      return existsSync(target) ? readFileSync(target, 'utf8') : null;
    }
    return git('cat-file', '-p', mode === 'staged' ? `:${file}` : `${scope.headCommit}:${file}`);
  } catch {
    return null;
  }
}
