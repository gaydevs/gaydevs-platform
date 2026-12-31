// The GitHub side of /sdd-review --pr: what a round reads from a pull request, and the
// few writes the command is allowed to make (a COMMENT review, comments, thread replies
// and resolving threads). Nothing here approves, requests changes, merges or closes.
//
// Everything read from GitHub is untrusted data. Only comments by repository members
// count as /sdd-review markers, so a stranger cannot hide a finding or move the
// "last reviewed commit" by pasting a marker.
import { api, compareCommits, config, graphql, listPullRequestFiles, readPullRequest } from './core.mjs';
import { documentHash, fingerprint, textHash, validateProposal } from './review-core.mjs';
import { branchSpec, chooseOrigin, defaultLimit, limitCandidates, originCandidates } from './review-origin.mjs';

const repository = config.repository;
const [owner, name] = repository.split('/');

export const isReviewRecord = file => /^specs\/[^/]+\/reviews\//.test(file);
// A rename counts by both ends: moving a source file into a record path is not maintenance.
export const isRegistryChange = file => isReviewRecord(file.filename) && (!file.previous_filename || isReviewRecord(file.previous_filename));
const trustedAssociations = ['OWNER', 'MEMBER', 'COLLABORATOR'];
export const isTrusted = comment => trustedAssociations.includes(comment?.author_association);
// Each segment of a path is encoded on its own, so a ? or # in a path coming from model
// output cannot change the ref or the endpoint it is sent to.
const encodePath = file => String(file).split('/').map(encodeURIComponent).join('/');
// The login of whoever runs the command: the "last reviewed commit" of the summary is only
// believed when this person wrote it, because a trusted association alone also covers any
// member of the organization. 
// A failed read is an error: it must not look like "nobody wrote a summary" and post a second one.
function authenticatedLogin() {
  const login = api('user')?.login;
  if (!login) throw new Error('Não foi possível ler o usuário autenticado do gh (api user).');
  return login;
}

// ---- markers ---------------------------------------------------------------------
export const findingMarker = id => `<!-- sdd-review:finding ${id} -->`;
const findingFields = ['reviewer', 'severity', 'category', 'title', 'location', 'quote', 'evidence', 'suggestion', 'preExisting'];
// The finding itself, so a later versioned round can take over a comment from an
// unversioned one. It is validated again, and its fingerprint recomputed, on the way in.
// The long texts are cut: a comment cannot hold more than GitHub's limit, and the fingerprint
// does not depend on them.
const carried = (key, value) => (['evidence', 'suggestion'].includes(key) && typeof value === 'string' ? value.slice(0, 4000) : value);
export const dataMarker = finding => `<!-- sdd-review:data ${Buffer.from(JSON.stringify(Object.fromEntries(findingFields.map(key => [key, carried(key, finding[key])])))).toString('base64url')} -->`;
// `sequence` is the versioned round whose publication this summary closes (it is posted last).
export const summaryMarker = ({ headSha, patchHash, sequence }) => `<!-- sdd-review:summary ${JSON.stringify({ headSha, patchHash, ...(sequence && { sequence }) })} -->`;

// A finding the registry had settled and a round off the branch saw again, with the last
// record that round knew.
export const reportedMarker = sequence => `<!-- sdd-review:reported ${sequence} -->`;

const pairPattern = /<!-- sdd-review:finding ([0-9a-f]{20}) -->(?:\s*<!-- sdd-review:data ([A-Za-z0-9_-]+) -->)?(?:\s*<!-- sdd-review:reported (\d{1,9}) -->)?/g;
const summaryPattern = /<!-- sdd-review:summary (\{[^{}]*\}) -->/;

function decodeFinding(encoded, id) {
  if (!encoded) return null;
  try {
    const item = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    validateProposal(item, 'comentário', ['reviewer']);
    if (typeof item.reviewer !== 'string' || !item.reviewer.trim()) return null;
    const file = item.location.path.replaceAll('\\', '/');
    const computed = fingerprint({ path: file, section: item.location.section ?? '', category: item.category, quote: item.quote });
    return computed === id ? { ...item, location: { ...item.location, path: file } } : null;
  } catch {
    return null;
  }
}

// Markers of one comment body: fingerprints (with the finding, when it checks out) and
// the "last reviewed" summary marker, if any.
export function parseMarkers(body = '') {
  const findings = [...String(body).matchAll(pairPattern)].map(match => ({ fingerprint: match[1], finding: decodeFinding(match[2], match[1]), ...(match[3] && { reportedAt: Number(match[3]) }) }));
  let summary = null;
  try {
    const parsed = JSON.parse(summaryPattern.exec(body)?.[1] ?? 'null');
    if (parsed && /^[\w.-]{1,64}$/.test(parsed.headSha) && /^[0-9a-f]{64}$/.test(parsed.patchHash)) {
      summary = { headSha: parsed.headSha, patchHash: parsed.patchHash, ...(Number.isSafeInteger(parsed.sequence) && parsed.sequence > 0 && { sequence: parsed.sequence }) };
    }
  } catch { /* a malformed marker is just not a marker */ }
  return { findings, summary };
}

// ---- reads -----------------------------------------------------------------------
// Every branch of the repository with its tip, page by page.
export function listBranches() {
  const branches = [];
  for (let page = 1; ; page += 1) {
    const list = api(`repos/${repository}/branches?per_page=100&page=${page}`);
    branches.push(...list.map(branch => ({ name: branch.name, sha: branch.commit?.sha ?? null })));
    if (list.length < 100) return branches;
  }
}
// `candidate...head` as a candidate for the origin of a PR: how many files and lines the
// head adds to it, whether it already holds the head, and where they diverge. The compare
// API lists at most 300 files, so more than that may be a truncated list.
export function measureCandidate(name, headSha) {
  const files = [];
  let first;
  for (let page = 1; page <= 3; page += 1) {
    const comparison = api(`repos/${repository}/compare/${name}...${headSha}?per_page=100&page=${page}`);
    first ||= comparison;
    files.push(...(comparison.files ?? []));
    if ((comparison.files ?? []).length < 100) break;
  }
  // At 300 the list may be cut: the size is unknown, only that it is at least that.
  const truncated = files.length >= 300;
  return {
    truncated,
    name, files: files.length, lines: files.reduce((sum, file) => sum + (file.additions ?? 0) + (file.deletions ?? 0), 0),
    contains: ['behind', 'identical'].includes(first.status), mergeBase: first.merge_base_commit?.sha ?? null,
  };
}
// Whether a branch is already in develop (REQ-050): then it is not an origin, its work is
// done and merged, and it does not count against the limit.
const isIntegrated = name => ['behind', 'identical'].includes(api(`repos/${repository}/compare/develop...${name}?per_page=1`).status);
const tipDate = sha => api(`repos/${repository}/commits/${sha}`).commit?.committer?.date ?? null;

// Where the first round of a PR starts when no branch round was recorded: the point where it
// left the other work branch it was built on (REQ-049), so that what it imported from there
// is not reviewed. Null when there is nothing to choose from; a reason when something was
// considered and the whole PR comes back.
export function originBase(pr, files, { branches = listBranches, measure = measureCandidate, date = tipDate, integrated = isIntegrated, limit = defaultLimit } = {}) {
  const spec = branchSpec(pr.head.ref);
  if (!spec) return null;
  try {
    const all = branches();
    const picked = originCandidates(all.map(branch => branch.name), spec, pr.head.ref);
    if (picked.reason) return { reason: picked.reason };
    if (!picked.names.length) return null;
    const limited = limitCandidates(picked.names, new Set(picked.names.filter(name => integrated(name))), limit);
    if (limited.reason) return { reason: limited.reason };
    if (!limited.names.length) return null;
    const tips = new Map(all.map(branch => [branch.name, branch.sha]));
    const measured = limited.names.map(name => measure(name, pr.head.sha));
    // A candidate with 300 files or more is certainly bigger than a PR that fits in the list,
    // so it cannot reduce the diff: it is dropped, not a reason to give up on the others.
    // When the PR itself reaches that size the comparison is not conclusive.
    if (files.length >= 300 && measured.some(candidate => candidate.truncated)) throw new Error('a comparação com uma candidata pode estar truncada');
    const candidates = measured.filter(candidate => !candidate.truncated);
    const chosen = chooseOrigin({ candidates, ownFiles: files.length, date: candidate => (tips.get(candidate.name) ? date(tips.get(candidate.name)) : null) });
    if (chosen.reason) return { reason: chosen.reason };
    if (!plainRefSha(chosen.origin.mergeBase)) return { reason: `a base de ${chosen.origin.name} não é um commit válido` };
    return { from: chosen.origin.mergeBase, origin: chosen.origin.name, tip: tips.get(chosen.origin.name) ?? null, ignored: limited.ignored };
  } catch (error) {
    return { reason: `não deu para achar a branch de origem (${error.message})` };
  }
}
const plainRefSha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);

// Blob of every path in the tree of a commit, in one read (REQ-052); null when the list is cut.
export function readTree(sha) {
  const tree = api(`repos/${repository}/git/trees/${sha}?recursive=1`);
  if (tree.truncated || !Array.isArray(tree.tree)) return null;
  return new Map(tree.tree.filter(entry => entry.type === 'blob').map(entry => [entry.path, entry.sha]));
}

// In an incremental round of a PR built on another work branch (REQ-052): what came in by a
// merge of that branch is not the PR's own. A file leaves the round only when its blob at the
// head is the one at the origin tip (or it is absent from both); anything that cannot be
// compared stays. Null when there is no origin; { reason } when it was not used.
export function originDiff(pr, files, reviewed, { origin = originBase, tree = readTree, limit = defaultLimit } = {}) {
  try {
    const found = origin(pr, files, { limit });
    if (!found || (found.reason && !found.origin)) return found ? { reason: found.reason } : null;
    if (!found.origin) return null;
    if (!plainRefSha(found.tip)) return { reason: `a ponta de ${found.origin} não é um commit válido` };
    const blobs = tree(found.tip);
    if (!blobs) return { reason: `a árvore de ${found.origin} veio cortada` };
    const own = new Map(files.map(file => [file.filename, file]));
    const excluded = [];
    const kept = reviewed.filter(file => {
      const item = own.get(file.filename);
      // Renamed or without a blob: nothing to compare, it stays. A missing patch (too large or
      // binary) does not matter: the blob says whether the content is the same.
      if (!item || item.status === 'renamed') return true;
      const atTip = blobs.get(file.filename);
      const same = item.status === 'removed' ? atTip === undefined : typeof item.sha === 'string' && item.sha === atTip;
      if (same) excluded.push(file.filename);
      return !same;
    });
    return { kept, excluded, origin: found.origin, tip: found.tip };
  } catch (error) {
    return { reason: `não deu para conferir a branch de origem (${error.message})` };
  }
}

export const readPr = number => readPullRequest(number);
export const prFiles = number => listPullRequestFiles(number);
export const issueComments = number => api(`repos/${repository}/issues/${number}/comments?per_page=100`, { paginate: true });
export const reviewComments = number => api(`repos/${repository}/pulls/${number}/comments?per_page=100`, { paginate: true });

const threadsQuery = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    reviewThreads(first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { id isResolved path line comments(first: 100) { nodes { databaseId body author { login } } } }
    }
  } }
}`;
// Some sessions (Claude Code cloud) refuse GraphQL and offer REST routes for the same data.
const graphqlUnavailable = error => /GraphQL is not available/.test(String(error?.message));
const restThread = (number, commentId) => `rest:${number}:${commentId}`;
const parseRestThread = thread => {
  const match = /^rest:(\d+):(\d+)$/.exec(String(thread));
  return match ? { number: Number(match[1]), commentId: Number(match[2]) } : null;
};
function restReviewThreads(number) {
  const comments = new Map(reviewComments(number).map(comment => [comment.id, comment]));
  return api(`repos/${repository}/pulls/${number}/ccr/review_threads`).map(thread => ({
    id: restThread(number, thread.comment_ids[0]), isResolved: thread.resolved === true, path: thread.path, line: thread.line ?? null,
    comments: { nodes: thread.comment_ids.flatMap(id => comments.has(id) ? [{ databaseId: id, body: comments.get(id).body, author: { login: comments.get(id).user?.login ?? null } }] : []) },
  }));
}
export function reviewThreads(number) {
  try {
    return graphqlReviewThreads(number);
  } catch (error) {
    if (!graphqlUnavailable(error)) throw error;
    return restReviewThreads(number);
  }
}
function graphqlReviewThreads(number) {
  const threads = [];
  let after = null;
  for (;;) {
    const page = graphql(threadsQuery, { owner, name, number, after }).repository.pullRequest.reviewThreads;
    threads.push(...page.nodes);
    if (!page.pageInfo.hasNextPage) return threads;
    after = page.pageInfo.endCursor;
  }
}

export function checkSummary(number, sha) {
  const runs = api(`repos/${repository}/commits/${sha}/check-runs?per_page=100`, { paginate: true }).flatMap(page => page.check_runs ?? []);
  const failed = ['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale'];
  const done = runs.filter(run => run.status === 'completed');
  return {
    pr: number, sha, total: runs.length,
    success: done.filter(run => !failed.includes(run.conclusion)).length,
    failing: done.filter(run => failed.includes(run.conclusion)).map(run => run.name),
    pending: runs.filter(run => run.status !== 'completed').map(run => run.name),
  };
}

// Only the status gh reports counts: a network failure can quote a path or a commit with "404" in it.
const notFound = error => /\(HTTP 404\)/.test(error.message);
// The content of a file at a commit, or null when it is not there.
export function fileAt(file, ref) {
  try {
    const answer = api(`repos/${repository}/contents/${encodePath(file)}?ref=${encodeURIComponent(ref)}`);
    if (answer?.encoding === 'base64') return Buffer.from(answer.content, 'base64').toString('utf8');
    if (answer?.type !== 'file') return null;
    // Above 1 MB the contents API answers without the content (encoding "none"): the file is
    // there, so it is read as a blob; null stays for a path that does not exist.
    const blob = answer.sha && api(`repos/${repository}/git/blobs/${answer.sha}`);
    if (blob?.encoding !== 'base64') throw new Error(`Não foi possível ler ${file} em ${ref}: o GitHub não devolveu o conteúdo.`);
    return Buffer.from(blob.content, 'base64').toString('utf8');
  } catch (error) {
    if (notFound(error)) return null;
    throw error;
  }
}

// The entries ({ name, type, sha }) of a directory at a commit, or [] when it is not there.
export function listDirectory(directory, ref) {
  try {
    const answer = api(`repos/${repository}/contents/${encodePath(directory)}?ref=${encodeURIComponent(ref)}`);
    return Array.isArray(answer) ? answer.map(entry => ({ name: entry.name, type: entry.type, sha: entry.sha })) : [];
  } catch (error) {
    if (notFound(error)) return [];
    throw error;
  }
}
export const prCommits = number => api(`repos/${repository}/pulls/${number}/commits?per_page=100`, { paginate: true });
// The commits reachable from `sha` that touched a path (a file or a directory, deleted or not).
export const commitsTouching = (file, sha) => new Set(api(`repos/${repository}/commits?sha=${encodeURIComponent(sha)}&path=${encodeURIComponent(file)}&per_page=100`, { paginate: true }).map(commit => commit.sha));

// ---- diffs -----------------------------------------------------------------------
export function unifiedDiff(files) {
  return files.map(file => {
    const before = file.previous_filename ?? file.filename;
    return [
      `diff --git a/${before} b/${file.filename}`,
      file.status === 'added' ? '--- /dev/null' : `--- a/${before}`,
      file.status === 'removed' ? '+++ /dev/null' : `+++ b/${file.filename}`,
      file.patch ?? '',
    ].join('\n');
  }).join('\n');
}
// Same hash for the same PR changes, whatever else develop did: only the PR's own
// files count, and the records the flow writes are left out.
// spec.md, plan.md and tasks.md count by their documentHash at the head (when it is given):
// a task checkbox, the state line or the approval section must not make the PR review stale,
// not even when that edit is what brings the document into the PR.
const isSddDocument = file => /^specs\/[^/]+\/(spec|plan|tasks)\.md$/.test(file);
export function patchHash(files, headSha, baseSha) {
  let base;
  const administrative = file => {
    if (!headSha || !baseSha || file.status !== 'modified' || !isSddDocument(file.filename)) return false;
    // The PR's diff starts at the merge base, not at the tip of develop.
    base ??= api(`repos/${repository}/compare/${baseSha}...${headSha}?per_page=1`).merge_base_commit?.sha ?? baseSha;
    const before = fileAt(file.filename, base);
    return before !== null && documentHash(before) === documentHash(fileAt(file.filename, headSha) ?? '');
  };
  const patchOf = file => {
    // Binary or large files come without a patch: their blob sha stands for the content.
    if (!headSha || !isSddDocument(file.filename)) return file.patch ?? `sem-patch:${file.sha ?? ''}`;
    return file.status === 'removed' ? '' : `documento:${documentHash(fileAt(file.filename, headSha) ?? '')}`;
  };
  const own = files.filter(file => !isRegistryChange(file) && !administrative(file))
    .map(file => ({ file: file.filename, from: file.previous_filename ?? null, status: file.status, patch: patchOf(file) }))
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return textHash(JSON.stringify(own));
}
// Lines of the new side that the PR diff shows, which are the only ones GitHub lets a
// review comment point at.
export function visibleLines(patch = '') {
  const lines = new Set();
  let line = 0;
  for (const text of String(patch).split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (hunk) { line = Number(hunk[1]); continue; }
    if (!line || text.startsWith('-') || text.startsWith('\\')) continue;
    lines.add(line);
    line += 1;
  }
  return lines;
}
// Where a finding can be posted: on its line, on its file, or only in the summary.
export function place(finding, files) {
  const file = files.find(item => item.filename === finding.location.path);
  if (!file) return { kind: 'summary' };
  const { startLine, endLine } = finding.location;
  if (endLine === undefined) return { kind: 'file', path: file.filename };
  const visible = visibleLines(file.patch);
  if (!visible.has(endLine)) return { kind: 'file', path: file.filename };
  let multiline = startLine < endLine;
  for (let line = startLine; multiline && line <= endLine; line += 1) multiline = visible.has(line);
  return { kind: 'line', path: file.filename, line: endLine, ...(multiline && { startLine }) };
}

// ---- what the PR already says ----------------------------------------------------
// Finding comments, their threads and the single summary, from trusted authors only.
export function readMarked(number) {
  // A marker counts only when the person running the command wrote the comment: a trusted
  // association also covers any member of the organization, and a marker copied into a
  // member's comment would make a real finding look as already posted.
  const me = authenticatedLogin();
  const threads = reviewThreads(number);
  const byComment = new Map(threads.flatMap(thread => thread.comments.nodes[0] ? [[thread.comments.nodes[0].databaseId, thread]] : []));
  const found = new Map();
  // Finding comments of other trusted members: they never hide a finding (see above), but a
  // versioned round may take them over into the registry, where they stay open until decided.
  const others = new Map();
  for (const comment of reviewComments(number)) {
    if (!isTrusted(comment) || comment.in_reply_to_id) continue;
    const mine = comment.user?.login === me;
    const target = mine ? found : others;
    for (const { fingerprint: id, finding } of parseMarkers(comment.body).findings) {
      if (target.has(id) || (!mine && found.has(id))) continue;
      const thread = byComment.get(comment.id);
      target.set(id, { fingerprint: id, kind: comment.subject_type === 'file' || comment.line == null ? 'file' : 'line', url: comment.html_url, thread: thread?.id ?? null, resolved: thread?.isResolved === true, finding });
    }
  }
  // A finding that came back is listed in the summary next to its old comment: the summary's
  // version is the current one.
  const fromSummary = (target, { fingerprint: id, finding, reportedAt }) => {
    if (!target.has(id)) target.set(id, { fingerprint: id, kind: 'summary', url: null, thread: null, resolved: false, finding, ...(reportedAt && { reportedAt }) });
    else if (reportedAt) Object.assign(target.get(id), { finding, reportedAt });
  };
  const summaryComments = issueComments(number).filter(comment => isTrusted(comment) && parseMarkers(comment.body).summary).sort((a, b) => a.id - b.id);
  // Only the executor's own summary is the baseline and the one to edit; the findings other
  // members keep only in their summaries (outside the diff) are still there to be taken over.
  // Only the most recent summary of each of them counts (REQ-051): an item that a later summary
  // of the same member no longer lists was fixed, and must not come back from the old one.
  const latestOfOthers = new Map();
  for (const comment of summaryComments.filter(item => item.user?.login !== me)) {
    const current = latestOfOthers.get(comment.user?.login);
    if (!current || (Date.parse(comment.created_at) || 0) > (Date.parse(current.created_at) || 0) || ((Date.parse(comment.created_at) || 0) === (Date.parse(current.created_at) || 0) && comment.id > current.id)) latestOfOthers.set(comment.user?.login, comment);
  }
  for (const comment of latestOfOthers.values()) {
    for (const item of parseMarkers(comment.body).findings) fromSummary(others, item);
  }
  // Each round posts its own summary (REQ-051): the base is the most recent one by creation date
  // (an edit keeps it), the larger id breaking a tie; a summary that was deleted or lost its
  // marker is no longer here, so the previous valid one takes its place.
  const createdAt = comment => Date.parse(comment.created_at) || 0;
  const ownSummaries = summaryComments.filter(comment => comment.user?.login === me)
    .map(comment => ({ id: comment.id, body: comment.body, createdAt: createdAt(comment), ...parseMarkers(comment.body).summary }))
    .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  const summary = ownSummaries[0] ?? null;
  if (summary) {
    for (const item of parseMarkers(summary.body).findings) fromSummary(found, item);
  }
  return { me, found, others, summary, ownSummaries, threads };
}

// The /sdd-review summaries of a PR, for the CI check. The PR author counts too: the token
// of the check may not see a private organization membership.
export function readSummaries(pr) {
  return issueComments(pr.number)
    .filter(comment => isTrusted(comment) || (comment.user?.login && comment.user.login === pr.user?.login))
    .map(comment => ({ ...parseMarkers(comment.body), id: comment.id, login: comment.user?.login ?? null, createdAt: Date.parse(comment.created_at) || 0 }))
    .filter(markers => markers.summary);
}
// Only the most recent summary of each executor speaks for it (REQ-051): by creation date, the
// larger id breaking a tie. The earlier ones stay as history and are not read for findings.
export function latestSummaries(summaries) {
  const latest = new Map();
  for (const item of summaries) {
    const current = latest.get(item.login);
    if (!current || item.createdAt > current.createdAt || (item.createdAt === current.createdAt && item.id > current.id)) latest.set(item.login, item);
  }
  return [...latest.values()];
}
// Whether the publication of a versioned round reached its last step, the summary.
export const isPublished = (summaries, { sequence, patchHash: patch }) => summaries.some(({ summary }) => summary.patchHash === patch && (summary.sequence ?? 0) >= sequence);

// The PR as a round sees it. `incrementalFrom` is the last reviewed head from the
// summary, unless the whole PR is asked for or that commit is no longer behind the head.
export function loadPullRequest(number, { full = false, branchBase = () => null, originFiles = () => null } = {}) {
  const pr = readPr(number);
  if (pr.state !== 'open' || pr.merged) throw new Error(`O PR #${number} está fechado ou mergeado: nada a revisar nem a publicar.`);
  const files = prFiles(number);
  const marked = readMarked(number);
  const headSha = pr.head.sha;
  let incrementalFrom = full ? null : marked.summary?.headSha ?? null;
  let note = null;
  // The first round of the PR continues the chain of the branch rounds: it reviews what
  // changed since the last one. The patch hash still covers the whole PR.
  let fromBranch = false;
  let origin = null;
  if (!full && !marked.summary) {
    const base = branchBase(pr, files);
    if (base?.from) {
      incrementalFrom = base.from;
      fromBranch = true;
      origin = base.origin ?? null;
      note = origin
        ? `Primeira rodada do PR, sem revisão de branch registrada: o PR parte da branch ${origin} e só o que ele acrescentou a ela é revisado, desde ${base.from}.${base.ignored ? ` ${base.ignored} branches já integradas em develop foram ignoradas.` : ''} O hash do PR continua cobrindo o PR inteiro.`
        : `Primeira rodada do PR, na sequência da última revisão da branch: só o que mudou desde ${base.from}. O hash do PR continua cobrindo o PR inteiro.`;
    } else {
      note = base?.reason ? `${base.reason}: o PR inteiro será revisado.` : 'Sem comentário de resumo do /sdd-review do autor (primeira rodada, resumo apagado ou sem marcador): o PR inteiro será revisado.';
    }
  } else if (full) note = 'Revisão do PR inteiro pedida com --full.';
  let reviewed = files;
  if (incrementalFrom === headSha && !fromBranch) throw new Error(`Não há commits novos desde a última revisão (${headSha}). Use --full para revisar o PR inteiro.`);
  if (incrementalFrom === headSha) reviewed = [];
  else if (incrementalFrom) {
    try {
      const comparison = compareCommits(incrementalFrom, headSha);
      if (comparison.status !== 'ahead') throw new Error(`o commit ${incrementalFrom} não está mais atrás do head (${comparison.status})`);
      // Develop merged into the branch since the last branch round: the whole PR comes back.
      if (fromBranch && !origin && (comparison.commits ?? []).some(commit => (commit.parents ?? []).length > 1)) throw new Error('há merge desde a última revisão da branch');
      // A merge of develop into the PR branch also lists develop's files here; keep only the PR's own.
      const own = new Set(files.map(file => file.filename));
      reviewed = (comparison.files ?? []).filter(file => own.has(file.filename));
      // The compare API lists at most 300 files; more than that may be a truncated list.
      if ((comparison.files ?? []).length >= 300) throw new Error('a lista de arquivos da comparação pode estar truncada');
    } catch (error) {
      note = `Revisão incremental indisponível (${error.message}); o PR inteiro será revisado.`;
      incrementalFrom = null;
      fromBranch = false;
      // The comparison subset may already have replaced the list: the whole PR is back in.
      reviewed = files;
    }
  }
  const patch = patchHash(files, headSha, pr.base.sha);
  // A push that only takes files out of the PR leaves nothing in the comparison, but the PR changed.
  if (incrementalFrom && !fromBranch && marked.summary.patchHash !== patch && reviewed.every(isRegistryChange)) {
    note = 'Os commits novos só retiraram alterações do PR: o PR inteiro será revisado.';
    incrementalFrom = null;
    reviewed = files;
  }
  // What a merge of the origin branch brought in is not the PR's own (REQ-052).
  let originOnly = false;
  if (incrementalFrom && incrementalFrom !== headSha && !fromBranch) {
    const cut = originFiles(pr, files, reviewed);
    if (cut?.kept) {
      // Everything the round had came by the merge: it still publishes, with nothing to read.
      originOnly = cut.excluded.length > 0 && cut.kept.every(isRegistryChange);
      reviewed = cut.kept;
      note = `${note ? `${note} ` : ''}Origem ${cut.origin} (ponta ${cut.tip.slice(0, 7)}): ${excludedText(cut.excluded)}`;
    } else {
      // REQ-052: the note always says why no origin was used, even when there is none.
      const reason = cut?.reason ?? 'nenhuma branch de origem identificada para este PR';
      note = `${note ? `${note} ` : ''}Arquivos vindos da branch de origem não foram separados (${reason}); vale a lista da comparação.`;
    }
  }
  const scope = { number: pr.number, baseSha: pr.base.sha, headSha, patchHash: patch, incrementalFrom };
  return {
    pr, files, marked, scope, note, fromBranch, originOnly,
    reviewedFiles: reviewed.filter(file => !isRegistryChange(file)),
    reviewFiles: files.filter(file => !isRegistryChange(file)),
  };
}
// Names of files in a note: the PR author chose them, so no line breaks, control characters or
// backticks, and only the first few (REQ-052).
const shownFiles = 10;
export function excludedText(names) {
  if (!names.length) return 'nenhum arquivo da rodada veio dela.';
  const shown = names.slice(0, shownFiles).map(name => `\`${String(name).replace(/[\u0000-\u001f\u007f\u2028\u2029`]/g, '?').slice(0, 200)}\``).join(', ');
  const more = names.length > shownFiles ? ` e mais ${names.length - shownFiles}` : '';
  return `${names.length} ${names.length === 1 ? 'arquivo' : 'arquivos'} da rodada ${names.length === 1 ? 'veio' : 'vieram'} dela e ${names.length === 1 ? 'ficou' : 'ficaram'} de fora: ${shown}${more}.`;
}
// The scope as it is now, for review-record to compare with the one review-context saw.
export function currentPullRequestScope(number, incrementalFrom) {
  const pr = readPr(number);
  if (pr.state !== 'open' || pr.merged) throw new Error(`O PR #${number} está fechado ou mergeado.`);
  return { number: pr.number, baseSha: pr.base.sha, headSha: pr.head.sha, patchHash: patchHash(prFiles(number), pr.head.sha, pr.base.sha), incrementalFrom };
}

// ---- writes (the only ones the command makes) -------------------------------------
export const postReview = (number, { commitId, body, comments }) => api(`repos/${repository}/pulls/${number}/reviews`, {
  method: 'POST', body: { commit_id: commitId, event: 'COMMENT', body, comments },
});
// The batch endpoint above only takes line comments (path plus line); a comment on a whole
// file is a separate review comment with subject_type "file".
export const postFileComment = (number, { commitId, path, body }) => api(`repos/${repository}/pulls/${number}/comments`, {
  method: 'POST', body: { commit_id: commitId, path, subject_type: 'file', body },
});
export const postComment = (number, body) => api(`repos/${repository}/issues/${number}/comments`, { method: 'POST', body: { body } });
export const editComment = (id, body) => api(`repos/${repository}/issues/comments/${id}`, { method: 'PATCH', body: { body } });
export function replyToThread(thread, body) {
  const rest = parseRestThread(thread);
  if (rest) return api(`repos/${repository}/pulls/${rest.number}/comments/${rest.commentId}/replies`, { method: 'POST', body: { body } });
  return graphql(
    'mutation($thread: ID!, $body: String!) { addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $thread, body: $body }) { comment { id databaseId } } }',
    { thread, body },
  );
}
export function resolveThread(thread) {
  const rest = parseRestThread(thread);
  if (rest) return api(`repos/${repository}/pulls/${rest.number}/ccr/comments/${rest.commentId}/resolve`, { method: 'POST' });
  return graphql(
    'mutation($thread: ID!) { resolveReviewThread(input: { threadId: $thread }) { thread { id isResolved } } }',
    { thread },
  );
}
