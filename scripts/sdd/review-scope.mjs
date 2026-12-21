// What a /sdd-review round covers, read from the spec and from git. review-context,
// review-record, review-decide and review-check all use these functions, so the scope
// written by one is byte-identical to the scope checked by the others.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { config, currentSddBranch, git, localSpecDirectory, root, specIdForIssue, specMarker, specRisk } from './core.mjs';
import { branchDiffHash, documentHash, reviewsPathspec, textHash } from './review-core.mjs';

export const baseRef = () => `origin/${config.baseBranch}`;
export const repoPath = file => path.relative(root, file).replaceAll('\\', '/');
export const documentModes = ['spec', 'plan', 'tasks'];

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
  if (!directory) throw new Error(`Spec ${id} não encontrada.`);
  const specText = readFileSync(path.join(directory, 'spec.md'), 'utf8');
  return {
    issue, id, directory, specText,
    relativeDirectory: repoPath(directory),
    reviews: path.join(directory, 'reviews'),
    marked: specMarker(specText),
    // Spec without a Risk line counts as High, marked or not.
    risk: specRisk(specText) ?? 'high',
  };
}

// The risk recorded when the marked spec first appeared on the branch history.
export function initialRisk(target) {
  const relativeSpec = `${target.relativeDirectory}/spec.md`;
  const commits = git('log', '--reverse', '--format=%H', '--', relativeSpec).split('\n').filter(Boolean);
  for (const commit of commits) {
    const text = git('cat-file', '-p', `${commit}:${relativeSpec}`);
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

const diffArgs = ['diff', '--no-color', '--no-ext-diff'];
export function branchFiles() {
  return git('diff', '--name-only', '--no-renames', `${baseRef()}...HEAD`, '--', '.', reviewsPathspec).split('\n').filter(Boolean);
}
export function branchDiff() {
  return git(...diffArgs, `${baseRef()}...HEAD`, '--', '.', reviewsPathspec);
}
export function branchScope() {
  return { baseCommit: git('rev-parse', baseRef()), headCommit: headCommit(), diffHash: branchDiffHash(git, baseRef()) };
}

// A task review covers the commits since the previous task review (or since develop).
// Only files the branch itself changes count (branchFiles), so a merge of develop does
// not leak into the task. The review records under reviews/ are left out by the
// pathspec, since each round would otherwise change the very diff it reviews.
function isAncestor(commit) {
  return git('log', '--format=%H', 'HEAD').split('\n').includes(commit);
}
export function taskBase(records) {
  const last = records.filter(record => record.schema === 'sdd-review/round@1' && record.stage.startsWith('task-')).at(-1);
  const previous = last?.scope?.headCommit;
  return previous && isAncestor(previous) ? previous : git('rev-parse', baseRef());
}
export function taskDiff(base) {
  const files = branchFiles();
  return files.length ? git(...diffArgs, `${base}...HEAD`, '--', ...files) : '';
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
