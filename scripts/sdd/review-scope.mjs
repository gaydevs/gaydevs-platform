// What a /sdd-review round covers, read from the spec and from git. review-context,
// review-record, review-decide and review-check all use these functions, so the scope
// written by one is byte-identical to the scope checked by the others.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { config, currentSddBranch, git, localSpecDirectory, root, specIdForIssue, specMarker, specRisk } from './core.mjs';
import { activeBypass, branchDiffHash, documentHash, documentsPathspec, reviewsPathspec, textHash } from './review-core.mjs';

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

// True when an earlier commit of the spec carried the marker that the current text lacks:
// removing it must not exempt the spec (the PR check blocks the same case).
export function markerRemoved(target) {
  const relativeSpec = `${target.relativeDirectory}/spec.md`;
  const commits = git('log', '--format=%H', '--', relativeSpec).split('\n').filter(Boolean);
  return commits.some(commit => {
    try { return specMarker(git('cat-file', '-p', `${commit}:${relativeSpec}`)); } catch { return false; }
  });
}
// The risk recorded when the marked spec first appeared on the branch history.
export function initialRisk(target) {
  const relativeSpec = `${target.relativeDirectory}/spec.md`;
  const commits = git('log', '--reverse', '--format=%H', '--', relativeSpec).split('\n').filter(Boolean);
  for (const commit of commits) {
    let text;
    // A commit that deleted the spec has no file to read: the next one is the one that counts.
    try { text = git('cat-file', '-p', `${commit}:${relativeSpec}`); } catch { continue; }
    if (specMarker(text)) {
      try { return specRisk(text); } catch { return 'high'; }
    }
  }
  return target.risk;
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
// change under review cannot loosen the review of itself (D4).
export const reviewerPromptDirectory = '.agents/skills/sdd-review/reviewers';
export const reviewerPaths = ['.agents/skills/sdd-review/', '.claude/skills/sdd-review/'];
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

// The prefixes are fixed: the parsers below read a/ and b/, whatever diff.noprefix or
// diff.mnemonicPrefix say in the user's git config.
const prefixes = ['--src-prefix=a/', '--dst-prefix=b/'];
const diffArgs = ['diff', '--no-color', '--no-ext-diff', ...prefixes];
// NUL-delimited: git quotes names with accents or quotes otherwise, and the quoted text is
// not a path any later git command would accept.
export function branchFiles() {
  return git('diff', '--name-only', '-z', '--no-renames', `${baseRef()}...HEAD`, '--', '.', reviewsPathspec).split('\0').filter(Boolean);
}
export function branchDiff() {
  return git(...diffArgs, `${baseRef()}...HEAD`, '--', '.', reviewsPathspec);
}
export function branchScope() {
  return { baseCommit: git('rev-parse', baseRef()), headCommit: headCommit(), diffHash: branchDiffHash(git, baseRef()) };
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
// very diff it reviews, and spec.md, plan.md and tasks.md are left out too (checkbox, state and
// approval edits are not work to review; the document reviews cover their text). Conflict resolutions inside a merge commit are not part of it (the branch review sees them).
export function taskDiff(base) {
  return git('log', '-p', '--first-parent', '--no-merges', '--reverse', '--format=', '--no-color', '--no-ext-diff', ...prefixes, `${base}..HEAD`, '--', '.', reviewsPathspec, ...documentsPathspec);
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
