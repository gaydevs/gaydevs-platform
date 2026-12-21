// The /sdd-review rules as the PR check sees them: everything is read from the PR head
// through the API (the check runs from the base checkout), and everything read is
// untrusted data, validated before it counts.
import { compareCommits, parsePrContract, specMarker, specRisk } from './core.mjs';
import { documentHash, evaluateStages, parseRecordName, riskReduced, validateRecord } from './review-core.mjs';
import { fileAt, isReviewRecord, listDirectory, patchHash, prCommits, prFiles } from './review-github.mjs';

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

// The risk of the first commit (base included) in which the spec carried the marker.
function initialMarked(specPath, pr, commits) {
  for (const sha of [pr.base.sha, ...commits.map(commit => commit.sha)]) {
    const text = fileAt(specPath, sha);
    if (text && specMarker(text)) {
      // A risk line that does not parse counts as High, never as a crash of the check.
      try { return { sha, risk: specRisk(text) ?? 'high' }; } catch { return { sha, risk: 'high' }; }
    }
  }
  return null;
}

// The records of the PR's spec as its head shows them, for a /sdd-review --pr run on a
// checkout that is not the PR's branch. Anything unreadable just means no records.
export function remoteRecords(pr, files) {
  try {
    const { specId } = parsePrContract(pr.body || '');
    if (!specId) return [];
    const found = files.map(file => new RegExp(`^(specs/${specId}-[^/]+)/`).exec(file.filename)?.[1]).find(Boolean)
      ?? listDirectory('specs', pr.head.sha).find(entry => entry.type === 'dir' && entry.name.startsWith(`${specId}-`))?.name;
    if (!found) return [];
    return readRecords(found.startsWith('specs/') ? found : `specs/${found}`, pr.head.sha).records;
  } catch {
    return [];
  }
}

// Returns { exempt, spec, risk, blocking, warnings, stages }. Never throws for bad data in
// the PR: that is a finding of the check.
// True while nothing but review records changed between a commit and the PR head.
function onlyReviewRecordsSince(sha, headSha) {
  if (sha === headSha) return true;
  try {
    const comparison = compareCommits(sha, headSha);
    return comparison.status === 'identical' || (comparison.status === 'ahead' && (comparison.files ?? []).every(file => isReviewRecord(file.filename)));
  } catch {
    return false;
  }
}

export function remoteReviewCheck(pr, number, specId) {
  const files = prFiles(number);
  const headSha = pr.head.sha;
  const found = files.map(file => new RegExp(`^(specs/${specId}-[^/]+)/`).exec(file.filename)?.[1]).find(Boolean)
    ?? listDirectory('specs', headSha).find(entry => entry.type === 'dir' && entry.name.startsWith(`${specId}-`))?.name;
  const directory = found?.startsWith('specs/') ? found : found && `specs/${found}`;
  if (!directory) return { exempt: true, spec: specId };
  const specPath = `${directory}/spec.md`;
  const specText = fileAt(specPath, headSha);
  const commits = prCommits(number);
  const initial = initialMarked(specPath, pr, commits);
  const marked = specText !== null && specMarker(specText);
  if (!marked && !initial) return { exempt: true, spec: specId };
  if (!marked) return { exempt: false, spec: specId, risk: 'high', stages: {}, warnings: [], blocking: ['spec: a marcação SDD review: v1 foi removida do spec.md'] };

  let risk;
  try { risk = specRisk(specText) ?? 'high'; } catch {
    return { exempt: false, spec: specId, risk: 'high', stages: {}, warnings: [], blocking: ['spec: a linha Risk: do spec.md é inválida (use Low, Medium ou High)'] };
  }
  const { records, errors } = readRecords(directory, headSha);
  const current = {};
  for (const artifact of documents) {
    const text = fileAt(`${directory}/${artifact}.md`, headSha);
    if (text !== null) current[artifact] = documentHash(text);
  }
  current.pr = patchHash(files);
  // The branch scope is a git diff the API cannot reproduce: it counts as current while
  // nothing outside the review records changed after the commit the round saw.
  const branchRound = records.filter(record => record.schema === 'sdd-review/round@1' && record.stage === 'branch').at(-1);
  current.branch = `sem-rodada:${headSha}`;
  if (branchRound?.scope?.headCommit) {
    if (onlyReviewRecordsSince(branchRound.scope.headCommit, headSha)) current.branch = branchRound.scope.diffHash;
  }
  // The git diff hash a branch waiver covers cannot be recomputed from the API, so the
  // waiver is tied to the commit that added it: it counts only while nothing but review
  // records changed after that commit, and it must be newer than the last branch round.
  const branchWaiver = records.filter(record => record.schema === 'sdd-review/waiver@1' && record.stage === 'branch').at(-1);
  if (branchWaiver && branchWaiver.sequence > (branchRound?.sequence ?? 0) && current.branch !== branchRound?.scope?.diffHash) {
    const name = `${String(branchWaiver.sequence).padStart(3, '0')}-waiver.json`;
    const added = commits.find(commit => fileAt(`${directory}/reviews/${name}`, commit.sha) !== null);
    if (added && onlyReviewRecordsSince(added.sha, headSha)) current.branch = branchWaiver.coversScope;
  }
  const result = evaluateStages({ records, risk, current, until: 'merge', errors });
  // Task reviews only warn: say so when the PR changes code and no task round exists.
  if (risk !== 'low' && !records.some(record => record.schema === 'sdd-review/round@1' && record.stage.startsWith('task-')) && files.some(file => !isReviewRecord(file.filename) && !file.filename.startsWith('specs/'))) {
    result.warnings.push('task: o PR altera código e não há revisão de task registrada');
  }
  if (initial && riskReduced(initial.risk, risk)) {
    const scope = `${initial.risk}->${risk}`;
    const waived = records.some(record => record.schema === 'sdd-review/waiver@1' && record.stage === 'risk' && record.kind === 'risk-reduction' && record.coversScope === scope);
    if (!waived) result.blocking.push(`risk: redução de ${initial.risk} para ${risk} sem decisão de gdev`);
  }
  return { exempt: false, spec: specId, risk, ...result };
}
