// The /sdd-review rules as the PR check sees them: everything is read from the PR head
// through the API (the check runs from the base checkout), and everything read is
// untrusted data, validated before it counts.
import { compareCommits, parsePrContract, specMarker, specRisk } from './core.mjs';
import { activeBypass, deriveFindings, documentHash, evaluateStages, isBlocking, isUnregistered, lostRecords, parseRecordName, riskReduced, strayReviewFiles, unmarkedNewSpec, validateRecord, withBypass } from './review-core.mjs';
import { commitsTouching, fileAt, isPublished, latestSummaries, isRegistryChange, isReviewRecord, listDirectory, patchHash, prCommits, prFiles, readSummaries } from './review-github.mjs';

const documents = ['spec', 'plan', 'tasks'];

function readRecords(directory, ref) {
  const records = [];
  const errors = [];
  const seen = new Map();
  for (const { name, type } of listDirectory(`${directory}/reviews`, ref).sort((a, b) => a.name.localeCompare(b.name))) {
    if (type !== 'file') continue;
    const parsed = parseRecordName(name);
    if (!parsed) { errors.push(`${name}: nome fora do padrão de registro`); continue; }
    if (seen.has(parsed.sequence)) { errors.push(`${String(parsed.sequence).padStart(3, '0')}: sequência repetida (${seen.get(parsed.sequence)} e ${name})`); continue; }
    seen.set(parsed.sequence, name);
    try {
      const record = validateRecord(JSON.parse(fileAt(`${directory}/reviews/${name}`, ref) ?? 'null'), name);
      if (record.sequence !== parsed.sequence) throw new Error(`${name}: sequence diverge do nome`);
      if (parsed.kind === 'round' && (record.stage !== parsed.stage || record.round !== parsed.round)) throw new Error(`${name}: etapa ou rodada diverge do nome`);
      if (parsed.kind !== 'round' && record.schema !== `sdd-review/${parsed.kind}@1`) throw new Error(`${name}: tipo diverge do nome`);
      records.push(record);
    } catch (error) {
      errors.push(error.message.includes(name) ? error.message : `${name}: ${error.message}`);
    }
  }
  return { records: records.sort((a, b) => a.sequence - b.sequence), errors };
}

// The spec directory of a PR: the one its files point at, else the one at the commit whose
// name starts with the spec's stable ID.
function findSpecDirectory(files, sha, specId) {
  const pattern = new RegExp(`^(specs/${specId}-[^/]+)/`);
  const found = new Set(files.filter(file => file.status !== 'removed').map(file => pattern.exec(file.filename)?.[1]).filter(Boolean));
  for (const entry of listDirectory('specs', sha)) if (entry.type === 'dir' && entry.name.startsWith(`${specId}-`)) found.add(`specs/${entry.name}`);
  // Two folders for one spec ID cannot be told apart: the local helpers refuse it too, and
  // picking one would let a PR hide the marked spec behind an unmarked twin.
  if (found.size > 1) throw Object.assign(new Error(`spec: mais de uma pasta para o ID ${specId} (${[...found].sort((a, b) => a.localeCompare(b)).join(', ')})`), { ambiguousSpec: true });
  return [...found][0];
}

// Where the spec may have lived before the PR renamed its directory: the PR's own rename
// (previous_filename) and the directory the base commit has for the same spec ID.
function specPathsBefore(files, specPath, specId, pr) {
  const paths = new Set([specPath]);
  for (const file of files) if (file.filename === specPath && file.previous_filename) paths.add(file.previous_filename);
  const atBase = listDirectory('specs', pr.base.sha).find(entry => entry.type === 'dir' && entry.name.startsWith(`${specId}-`));
  if (atBase) paths.add(`specs/${atBase.name}/spec.md`);
  return [...paths];
}

// The base and the PR's commits that touched any of the paths: the only ones worth reading.
function relevantCommits(paths, pr, commits) {
  const touched = new Set(commits.length ? paths.flatMap(item => [...commitsTouching(item, pr.head.sha)]) : []);
  return [pr.base.sha, ...commits.map(commit => commit.sha).filter(sha => touched.has(sha))];
}
// The highest risk the spec had while it carried the marker, from the base to the last commit
// of the PR and wherever the spec was called; null when it never carried it. An escalation
// made in the PR cannot be undone without a gdev.
function highestMarkedRisk(specPaths, pr, commits) {
  let highest = null;
  for (const sha of relevantCommits(specPaths, pr, commits)) {
    for (const specPath of specPaths) {
      const text = fileAt(specPath, sha);
      if (!text || !specMarker(text)) continue;
      let risk;
      // A risk line that does not parse counts as High, never as a crash of the check.
      try { risk = specRisk(text) ?? 'high'; } catch { risk = 'high'; }
      if (highest === null || riskReduced(risk, highest)) highest = risk;
    }
  }
  return highest;
}
// A record deleted or edited after an earlier commit of the PR (or the base) had it.
function lostAtHead(directory, specPaths, pr, commits) {
  const reviews = [...new Set([directory, ...specPaths.map(item => item.replace(/\/spec\.md$/, ''))])].map(item => `${item}/reviews`);
  const head = listDirectory(`${directory}/reviews`, pr.head.sha);
  const history = relevantCommits(reviews, pr, commits)
    .flatMap(sha => reviews.flatMap(folder => listDirectory(folder, sha).map(entry => ({ ...entry, where: { sha, folder } }))));
  return lostRecords(history, head, (where, name) => fileAt(`${where?.folder ?? `${directory}/reviews`}/${name}`, where?.sha ?? pr.head.sha));
}

// The spec ID a PR body names; a body that does not parse names none.
function prSpecId(pr) {
  try { return parsePrContract(pr.body || '').specId; } catch { return undefined; }
}

// The records of the PR's spec as its head shows them, for a /sdd-review --pr run on a
// checkout that is not the PR's branch, with the errors of the ones that cannot be read (the
// caller decides if they stop it). A missing file or spec means no records; a failed
// GitHub read is an error, so it never looks like an empty registry.
export function remoteRecords(pr, files) {
  const specId = prSpecId(pr);
  const directory = specId && findSpecDirectory(files, pr.head.sha, specId);
  return directory ? readRecords(directory, pr.head.sha) : { records: [], errors: [] };
}
// The spec of the PR ({ id, directory }) as its head has it, for the reviewers to read.
export function remoteSpec(pr, files) {
  const id = prSpecId(pr);
  const directory = id && findSpecDirectory(files, pr.head.sha, id);
  return directory ? { id, directory } : null;
}

// The risk the spec carries at the PR head, which is what a /sdd-review --pr round must use
// (a local checkout of the same branch may differ). No spec, or a risk line that does not
// parse, is High; a failed GitHub read is an error.
export function remoteSpecRisk(pr, files) {
  const specId = prSpecId(pr);
  const directory = specId && findSpecDirectory(files, pr.head.sha, specId);
  const text = directory && fileAt(`${directory}/spec.md`, pr.head.sha);
  if (!text) return 'high';
  try { return specRisk(text) ?? 'high'; } catch { return 'high'; }
}

// Returns { exempt, spec, risk, blocking, warnings, stages }. Never throws for bad data in
// the PR: that is a finding of the check.
// True while nothing but review records and administrative edits (task checkboxes, state
// line, approval: what documentHash ignores) changed between a commit and the PR head.
const isDocument = file => /^specs\/[^/]+\/(spec|plan|tasks)\.md$/.test(file);
function sameDocument(file, sha, headSha) {
  const before = fileAt(file, sha);
  const after = fileAt(file, headSha);
  return before !== null && after !== null && documentHash(before) === documentHash(after);
}
// A commit named by a record the PR carries is data the author controls: only a plain ref
// (no slash, ?, # or ..) may reach the compare endpoint.
export const plainRef = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value);
function onlyAdministrativeSince(sha, headSha) {
  if (!plainRef(sha)) return false;
  if (sha === headSha) return true;
  try {
    const comparison = compareCommits(sha, headSha);
    if (comparison.status === 'identical') return true;
    // The compare API lists at most 300 files: a longer list may be cut, so it proves nothing.
    if (comparison.status !== 'ahead' || (comparison.files ?? []).length >= 300) return false;
    // A rename counts by both ends: moving a source file into a record path is not maintenance.
    return (comparison.files ?? []).every(file => isRegistryChange(file) || (isDocument(file.filename) && file.status === 'modified' && sameDocument(file.filename, sha, headSha)));
  } catch {
    return false;
  }
}

export function remoteReviewCheck(pr, number, specId, { integrityOnly = false } = {}) {
  const files = prFiles(number);
  const headSha = pr.head.sha;
  let directory;
  try {
    directory = findSpecDirectory(files, headSha, specId);
  } catch (error) {
    if (error.ambiguousSpec) return { exempt: false, spec: specId, risk: 'high', stages: {}, warnings: [], blocking: [error.message] };
    throw error;
  }
  if (!directory) {
    // A PR that deletes the whole folder of a marked spec leaves nothing at the head to
    // find: the marker the spec had at the base, or in any commit of the PR, still counts,
    // and removing the folder does not exempt it.
    const atBase = listDirectory('specs', pr.base.sha).find(entry => entry.type === 'dir' && entry.name.startsWith(`${specId}-`));
    const removed = files.filter(file => file.status === 'removed' && new RegExp(`^specs/${specId}-[^/]+/spec\\.md$`).test(file.filename)).map(file => file.filename);
    const commits = prCommits(number);
    const named = new Set([...removed, ...(atBase ? [`specs/${atBase.name}/spec.md`] : [])]);
    // A folder created and deleted inside the PR is in neither the net file list nor the base:
    // the commits that had it show its name.
    for (const commit of commits) {
      for (const entry of listDirectory('specs', commit.sha)) if (entry.type === 'dir' && entry.name.startsWith(`${specId}-`)) named.add(`specs/${entry.name}/spec.md`);
    }
    const paths = [...named];
    if (paths.length && highestMarkedRisk(paths, pr, commits)) {
      return { exempt: false, spec: specId, risk: 'high', stages: {}, warnings: [], blocking: [`spec: o PR removeu a pasta da spec ${specId}, que tinha SDD review; a remoção não dispensa as revisões. Restaure a pasta; para dispensar as revisões, um gdev registra o bypass nela`] };
    }
    return { exempt: true, spec: specId };
  }
  const registry = readRecords(directory, headSha);
  const result = (integrityOnly ? specIntegrity : evaluateSpec)({ pr, number, specId, files, directory, registry });
  return withBypass(result, activeBypass(registry.records, bypassAtBase(pr, specId)));
}

// The other specs a PR may belong to: the SDD ID of its branch name and every spec folder
// its files touch that the base does not have yet (work of this PR). The body names the Issue,
// and the author writes the body: a PR must not leave a marked spec out of the check by citing
// another Issue. A spec already merged is someone else's finished work: editing its text does
// not make the PR its work, so it goes to `merged`, which only checks its integrity.
export function otherSpecIds(pr, files, citedId, merged = mergedAtBase(pr)) {
  const ids = new Set();
  const finished = new Set();
  const branch = /^(?:feat|fix|refactor|techdebt)\/(\d{5,})-/.exec(pr.head?.ref ?? '');
  if (branch) ids.add(branch[1]);
  for (const file of files) {
    for (const name of [file.filename, file.previous_filename]) {
      const match = /^specs\/(\d{5,})-[^/]+\//.exec(name ?? '');
      if (match && !ids.has(match[1])) (merged(match[1]) ? finished : ids).add(match[1]);
    }
  }
  ids.delete(citedId);
  for (const id of [...ids, citedId]) finished.delete(id);
  const sorted = set => [...set].sort((a, b) => a.localeCompare(b));
  return Object.assign(sorted(ids), { merged: sorted(finished) });
}

// The spec IDs the base already has, read once.
function mergedAtBase(pr) {
  let names;
  return id => {
    names ??= listDirectory('specs', pr.base.sha).filter(entry => entry.type === 'dir').map(entry => entry.name);
    return names.some(name => name.startsWith(`${id}-`));
  };
}

// A merged marked spec the PR edits without being its work: no review stage is due, but the
// PR must not remove its marker, lower its Risk without a gdev decision, lose or rewrite its
// records, or add records to it (a forged decision would count from then on).
function specIntegrity({ pr, number, specId, files, directory, registry: { errors } }) {
  const specPath = `${directory}/spec.md`;
  const specText = fileAt(specPath, pr.head.sha);
  const commits = prCommits(number);
  const specPaths = specPathsBefore(files, specPath, specId, pr);
  const highest = highestMarkedRisk(specPaths, pr, commits);
  const marked = specText !== null && specMarker(specText);
  if (!marked && !highest) return { exempt: true, spec: specId };
  const blocking = [...errors, ...lostAtHead(directory, specPaths, pr, commits)];
  if (!marked) blocking.push('spec: a marcação SDD review: v1 foi removida do spec.md');
  let risk = highest;
  if (marked) {
    try { risk = specRisk(specText) ?? 'high'; } catch { blocking.push('spec: a linha Risk: do spec.md é inválida (use Low, Medium ou High)'); }
    if (highest && riskReduced(highest, risk)) blocking.push(`risk: redução de ${highest} para ${risk}; só no PR do trabalho dessa spec, com decisão de gdev`);
  }
  const prefix = new RegExp(`^specs/${specId}-[^/]+/reviews/`);
  for (const file of files) {
    if (file.status !== 'removed' && prefix.test(file.filename) && isReviewRecord(file.filename)) blocking.push(`${file.filename}: registro novo ou alterado numa spec já mergeada que não é o trabalho deste PR`);
  }
  return { exempt: false, spec: specId, risk, stages: {}, warnings: [], blocking: [...new Set(blocking)] };
}

// Tells whether the base already has a review record of this name, for this spec ID.
function bypassAtBase(pr, specId) {
  let names;
  return name => {
    if (!names) {
      const atBase = listDirectory('specs', pr.base.sha).find(entry => entry.type === 'dir' && entry.name.startsWith(`${specId}-`));
      names = new Set(atBase ? listDirectory(`specs/${atBase.name}/reviews`, pr.base.sha).map(entry => entry.name) : []);
    }
    return names.has(name);
  };
}

function evaluateSpec({ pr, number, specId, files, directory, registry: { records, errors } }) {
  const headSha = pr.head.sha;
  const specPath = `${directory}/spec.md`;
  const specText = fileAt(specPath, headSha);
  const commits = prCommits(number);
  const specPaths = specPathsBefore(files, specPath, specId, pr);
  const highest = highestMarkedRisk(specPaths, pr, commits);
  const marked = specText !== null && specMarker(specText);
  // An unmarked spec the base has is an old one: exempt. One the base lacks is new work
  // without the marker, and it blocks (REQ-053).
  if (!marked && !highest) return mergedAtBase(pr)(specId) ? { exempt: true, spec: specId } : { exempt: false, spec: specId, risk: 'high', stages: {}, warnings: [], blocking: [unmarkedNewSpec] };
  if (!marked) return { exempt: false, spec: specId, risk: 'high', stages: {}, warnings: [], blocking: ['spec: a marcação SDD review: v1 foi removida do spec.md'] };

  let risk;
  try { risk = specRisk(specText) ?? 'high'; } catch {
    return { exempt: false, spec: specId, risk: 'high', stages: {}, warnings: [], blocking: ['spec: a linha Risk: do spec.md é inválida (use Low, Medium ou High)'] };
  }
  const current = {};
  for (const artifact of documents) {
    const text = fileAt(`${directory}/${artifact}.md`, headSha);
    if (text !== null) current[artifact] = documentHash(text);
  }
  current.pr = patchHash(files, headSha, pr.base.sha);
  // The branch scope is a git diff the API cannot reproduce: it counts as current while
  // nothing outside the review records changed after the commit the round saw.
  const branchRound = records.filter(record => record.schema === 'sdd-review/round@1' && record.stage === 'branch').at(-1);
  current.branch = `sem-rodada:${headSha}`;
  if (branchRound?.scope?.headCommit) {
    if (onlyAdministrativeSince(branchRound.scope.headCommit, headSha)) current.branch = branchRound.scope.diffHash;
  }
  // The git diff hash a branch waiver covers cannot be recomputed from the API, so the
  // waiver names the commit the gdev approved (headCommit): it counts only while nothing but
  // review records and administrative edits changed after that commit, and it must be newer
  // than the last branch round. Code committed together with the waiver is outside it.
  const branchWaiver = records.filter(record => record.schema === 'sdd-review/waiver@1' && record.stage === 'branch').at(-1);
  if (branchWaiver && branchWaiver.sequence > (branchRound?.sequence ?? 0) && current.branch !== branchRound?.scope?.diffHash) {
    if (branchWaiver.headCommit && onlyAdministrativeSince(branchWaiver.headCommit, headSha)) current.branch = branchWaiver.coversScope;
  }
  const result = evaluateStages({ records, risk, current, until: 'merge', errors: [
    ...errors, ...lostAtHead(directory, specPaths, pr, commits),
    ...strayReviewFiles(files.filter(file => file.status !== 'removed').map(file => file.filename), specId),
  ] });
  // The registry can be pushed with its publication cut short: whoever approves the PR would
  // see part of the findings under a green check. A waived review has nothing to publish.
  const summaries = readSummaries(pr);
  const prRound = records.filter(record => record.schema === 'sdd-review/round@1' && record.stage === 'pr').at(-1);
  if (result.stages.pr === 'ok' && !isPublished(summaries, { sequence: prRound.sequence, patchHash: current.pr })) {
    result.blocking.push(`pr: a publicação da rodada ${String(prRound.sequence).padStart(3, '0')} no PR não terminou (falta o resumo dela); repita o review-pr.mjs e rode este check de novo`);
  }
  // A finding outside the PR's files has no thread to resolve: when a round run off the branch
  // posts one, only the summary carries it until a versioned round takes it over.
  const known = deriveFindings(records).findings;
  const pending = new Map(latestSummaries(summaries).flatMap(({ findings }) => findings).filter(item => item.finding && isBlocking(item.finding) && !item.finding.preExisting && isUnregistered(known.get(item.fingerprint), item)).map(({ fingerprint: id, finding }) => [id, finding]));
  for (const [id, finding] of pending) {
    result.blocking.push(`achado ${id} (${finding.severity}, ${finding.category}) está só no resumo do PR; rode /sdd-review --pr na branch do PR para trazê-lo ao registro`);
  }
  // Task reviews only warn: say so when the PR changes code and no task round exists.
  if (risk !== 'low' && !records.some(record => record.schema === 'sdd-review/round@1' && record.stage.startsWith('task-')) && files.some(file => !isReviewRecord(file.filename) && !file.filename.startsWith('specs/'))) {
    result.warnings.push('task: o PR altera código e não há revisão de task registrada');
  }
  if (highest && riskReduced(highest, risk)) {
    const scope = `${highest}->${risk}`;
    const waived = records.some(record => record.schema === 'sdd-review/waiver@1' && record.stage === 'risk' && record.kind === 'risk-reduction' && record.coversScope === scope);
    if (!waived) result.blocking.push(`risk: redução de ${highest} para ${risk} sem decisão de gdev`);
  }
  return { exempt: false, spec: specId, risk, ...result };
}
