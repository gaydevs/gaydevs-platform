// Deterministic core of /sdd-review: hashes, fingerprints, review records and the
// state derived from them. The model proposes findings; everything here is computed.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const sha256 = text => createHash('sha256').update(text, 'utf8').digest('hex');
const pad = sequence => String(sequence).padStart(3, '0');

// The only lines the approval section can carry without counting as content: the record of
// an approval (gdev, date and, when there is one, the issue or PR link) and the template's
// placeholder. Anything else there is content, so scope cannot hide under that heading.
const approvalRecord = /^Aprovad[ao] por `?[A-Za-z0-9][A-Za-z0-9-]*`? em \d{4}-\d{2}-\d{2}(?:: https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:issues|pull)\/\d+(?:#[\w-]+)?)?\.?$/;
const approvalPending = /^Pendente\.(?: Antes (?:do plan|de tasks\/implementação), trocar esta linha por: Aprovad[ao] por `gdev` em AAAA-MM-DD: LINK)?$/;
const isApprovalRecord = line => !line.trim() || approvalRecord.test(line.trim()) || approvalPending.test(line.trim());

// Edits the flow makes on purpose (state line, approval record, task checkboxes)
// must not make a document review stale.
// The Medium fast-track checkpoint rewrites this sentence of plan.md (fast-track.mjs).
const checkpointDone = 'Checkpoint Medium Risk aprovado; implementação autorizada.';
const checkpointPending = 'Implementação pendente do checkpoint Medium Risk.';

export function documentHash(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').replaceAll(checkpointDone, checkpointPending).split('\n');
  const kept = [];
  let inHeader = true;
  let inApproval = false;
  let approvalHeading = null;
  for (const line of lines) {
    if (/^## /.test(line)) {
      inHeader = false;
      inApproval = /^## Aprovação humana\s*$/.test(line);
      if (inApproval) { approvalHeading = line.trimEnd(); continue; }
    }
    if (inApproval) {
      if (isApprovalRecord(line)) continue;
      if (approvalHeading) kept.push(approvalHeading);
      approvalHeading = null;
    }
    if (inHeader && /^Estado:/.test(line)) continue;
    kept.push(line.replace(/^(\s*[-*]\s+)\[[ xX]\]/, '$1[ ]').trimEnd());
  }
  return sha256(kept.join('\n').trimEnd());
}

// Review records are excluded, so recording a review never makes it stale.
export const reviewsPathspec = ':(exclude,glob)specs/*/reviews/**';
export const textHash = text => sha256(String(text).replace(/\r\n?/g, '\n'));
// spec.md, plan.md and tasks.md carry edits the flow makes on purpose (state line, approval,
// checkboxes). Their raw diff would make a branch review stale on every such edit, so they
// count by documentHash instead, which leaves exactly those edits out (REQ-033).
export const documentGlobs = ['spec', 'plan', 'tasks'].map(name => `specs/*/${name}.md`);
export const documentsPathspec = documentGlobs.map(glob => `:(exclude,glob)${glob}`);
// A hashed diff must read the same on every machine: everything git config could change in
// the text (prefixes, abbreviated index hashes, context, algorithm, renames) is fixed here.
export const stableDiffArgs = ['diff', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', '--full-index',
  '-U3', '--inter-hunk-context=0', '--diff-algorithm=myers', '--indent-heuristic', '--no-renames'];
// spec.md, plan.md and tasks.md changed from `from` to HEAD beyond administrative edits (a
// checkbox, the state line, the approval line): [[file, hash at HEAD or null]] (REQ-033).
export function changedDocuments(git, from, range = `${from}...HEAD`) {
  const changed = git('diff', '--name-only', '-z', '--no-renames', range, '--', ...documentGlobs.map(glob => `:(glob)${glob}`)).split('\0').filter(Boolean).sort();
  const hashAt = (ref, file) => {
    try { return documentHash(git('cat-file', '-p', `${ref}:${file}`)); } catch { return null; }
  };
  return changed.map(file => [file, hashAt('HEAD', file)]).filter(([file, hash]) => hash === null || hash !== hashAt(from, file));
}
export function branchDiffHash(git, base) {
  const raw = git(...stableDiffArgs, `${base}...HEAD`, '--', '.', reviewsPathspec, ...documentsPathspec);
  // A document whose only change is administrative hashes like the base: it adds nothing, so
  // the branch review does not go stale (REQ-033).
  const documents = changedDocuments(git, base);
  return textHash(documents.length ? `${raw}\n\0documents ${JSON.stringify(documents)}` : raw);
}

const severities = ['low', 'medium', 'high'];
export function normalizeQuote(quote) {
  return String(quote).replace(/\s+/g, ' ').trim();
}

// Line numbers are left out on purpose: moving code must not change the fingerprint.
export function fingerprint({ path: file, section = '', category, quote }) {
  return sha256([file, section, category, normalizeQuote(quote)].join('\n')).slice(0, 20);
}

const stagePattern = '(?:spec|plan|tasks|staged|branch|pr|task-T\\d{3,})';
const recordName = new RegExp(`^(\\d{3,})-(?:(decision|waiver)|(${stagePattern})-r([1-9]\\d*))\\.json$`);
export function parseRecordName(name) {
  const match = recordName.exec(name);
  if (!match) return null;
  const sequence = Number(match[1]);
  if (match[2]) return { sequence, kind: match[2] };
  return { sequence, kind: 'round', stage: match[3], round: Number(match[4]) };
}

const droppedBy = ['triage', 'verifier', 'quote'];
const categories = ['bug', 'acceptance', 'tests', 'quality', 'security', 'spec', 'plan', 'tasks', 'thread'];
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim().length > 0;
const isCount = value => Number.isInteger(value) && value >= 0;
const isPositive = value => Number.isInteger(value) && value >= 1;
const isFingerprint = value => typeof value === 'string' && /^[0-9a-f]{20}$/.test(value);

function check(condition, message) {
  if (!condition) throw new Error(message);
}
function onlyFields(record, allowed, where) {
  for (const key of Object.keys(record)) check(allowed.includes(key), `${where}: campo desconhecido ${key}`);
}

function validateFinding(finding, where) {
  check(isObject(finding), `${where}: achado deve ser objeto`);
  onlyFields(finding, ['fingerprint', 'reviewer', 'severity', 'category', 'title', 'location', 'quote', 'evidence', 'suggestion', 'preExisting', 'prComment'], where);
  check(isFingerprint(finding.fingerprint), `${where}: fingerprint inválido`);
  check(isText(finding.reviewer), `${where}: reviewer obrigatório`);
  check(severities.includes(finding.severity), `${where}: severity deve ser low, medium ou high`);
  check(categories.includes(finding.category), `${where}: category inválida`);
  check(isText(finding.title), `${where}: title obrigatório`);
  check(isObject(finding.location) && isText(finding.location.path), `${where}: location.path obrigatório`);
  const { startLine, endLine, section } = finding.location;
  check(isText(section) || (isPositive(startLine) && isPositive(endLine)), `${where}: location exige linhas válidas ou section`);
  // Lines are checked even next to a section: they reach the PR summary as they are.
  check(startLine === undefined || isPositive(startLine), `${where}: location.startLine deve ser inteiro positivo`);
  check(endLine === undefined || (isPositive(endLine) && startLine !== undefined && endLine >= startLine), `${where}: location.endLine deve ser inteiro positivo, depois de startLine`);
  check(isText(finding.quote), `${where}: quote obrigatório`);
  check(isText(finding.evidence), `${where}: evidence obrigatório`);
  check(typeof finding.suggestion === 'string', `${where}: suggestion deve ser texto`);
  check(typeof finding.preExisting === 'boolean', `${where}: preExisting deve ser booleano`);
  check(finding.prComment === undefined || isObject(finding.prComment), `${where}: prComment deve ser objeto`);
}

function validateRound(record, where) {
  onlyFields(record, ['schema', 'sequence', 'stage', 'round', 'createdAt', 'risk', 'scope', 'reviewers', 'independence', 'bootstrap', 'touchesReviewer', 'checks', 'findings', 'verifications', 'dropped'], where);
  check(new RegExp(`^${stagePattern}$`).test(record.stage ?? ''), `${where}: stage inválido`);
  check(isPositive(record.round), `${where}: round inválido`);
  check(severities.includes(record.risk), `${where}: risk deve ser low, medium ou high`);
  check(isObject(record.scope), `${where}: scope deve ser objeto`);
  check(Array.isArray(record.reviewers), `${where}: reviewers deve ser lista`);
  record.reviewers.forEach((reviewer, i) => {
    const at = `${where}: reviewers[${i}]`;
    check(isObject(reviewer), `${at} deve ser objeto`);
    onlyFields(reviewer, ['id', 'ran', 'independent', 'rawFindings', 'droppedByTriage', 'droppedByVerifier', 'droppedByQuote', 'duplicates', 'durationMs', 'tokens', 'agent', 'model', 'effort'], at);
    check(isText(reviewer.id) && typeof reviewer.ran === 'boolean' && typeof reviewer.independent === 'boolean', `${at}: id, ran e independent obrigatórios`);
    check(isCount(reviewer.rawFindings) && isCount(reviewer.droppedByVerifier) && isCount(reviewer.durationMs), `${at}: contagens inválidas`);
    check(reviewer.tokens === undefined || isCount(reviewer.tokens), `${at}: tokens inválido`);
    for (const key of ['droppedByTriage', 'droppedByQuote', 'duplicates']) check(reviewer[key] === undefined || isCount(reviewer[key]), `${at}: ${key} inválido`);
    for (const key of ['agent', 'model', 'effort']) check(reviewer[key] === undefined || isText(reviewer[key]), `${at}: ${key} inválido`);
  });
  // A round only counts when every reviewer its stage and risk require ran (an empty list or
  // ran: false must not satisfy a gate). Reduced independence is a separate field and still valid.
  let required;
  try { required = reviewersFor(record.stage.startsWith('task-') ? 'task' : record.stage, record.risk); } catch (error) { throw new Error(`${where}: ${error.message}`); }
  const ran = new Set(record.reviewers.filter(reviewer => reviewer.ran).map(reviewer => reviewer.id));
  const missing = required.filter(id => !ran.has(id));
  check(missing.length === 0, `${where}: revisores exigidos que não rodaram: ${missing.join(', ')}`);
  check(['isolated', 'reduced'].includes(record.independence), `${where}: independence deve ser isolated ou reduced`);
  check(typeof record.bootstrap === 'boolean' && typeof record.touchesReviewer === 'boolean', `${where}: bootstrap e touchesReviewer devem ser booleanos`);
  check(isObject(record.checks), `${where}: checks deve ser objeto`);
  check(Array.isArray(record.findings), `${where}: findings deve ser lista`);
  record.findings.forEach((finding, i) => validateFinding(finding, `${where}: findings[${i}]`));
  check(Array.isArray(record.verifications), `${where}: verifications deve ser lista`);
  record.verifications.forEach((item, i) => check(isObject(item) && isFingerprint(item.fingerprint) && ['fixed', 'still-present'].includes(item.result) && Object.keys(item).length === 2, `${where}: verifications[${i}] inválida`));
  check(Array.isArray(record.dropped), `${where}: dropped deve ser lista`);
  record.dropped.forEach((item, i) => check(isObject(item) && isText(item.reviewer) && isText(item.title) && isText(item.reason) && (item.by === undefined || droppedBy.includes(item.by)) && Object.keys(item).every(key => ['reviewer', 'title', 'reason', 'by', 'severity', 'category'].includes(key)), `${where}: dropped[${i}] inválido`));
}

function validateHuman(record, where) {
  check(isText(record.gdev), `${where}: gdev obrigatório para decisão humana`);
  check(record.humanApproved === true, `${where}: humanApproved deve ser true`);
}

function validateDecision(record, where) {
  onlyFields(record, ['schema', 'sequence', 'createdAt', 'fingerprints', 'outcome', 'actor', 'gdev', 'humanApproved', 'reason'], where);
  check(Array.isArray(record.fingerprints) && record.fingerprints.length > 0 && record.fingerprints.every(isFingerprint), `${where}: fingerprints inválidos`);
  check(['dismissed', 'accepted-risk', 'reopen'].includes(record.outcome), `${where}: outcome inválido`);
  check(['agent', 'gdev'].includes(record.actor), `${where}: actor deve ser agent ou gdev`);
  if (record.actor === 'gdev') validateHuman(record, where);
  check(record.outcome !== 'accepted-risk' || record.actor === 'gdev', `${where}: aceitar o risco é decisão de gdev`);
  check(isText(record.reason), `${where}: reason obrigatório`);
}

function validateWaiver(record, where) {
  onlyFields(record, ['schema', 'sequence', 'createdAt', 'stage', 'kind', 'coversScope', 'headCommit', 'gdev', 'humanApproved', 'reason'], where);
  check(record.headCommit === undefined || /^[0-9a-f]{7,64}$/.test(record.headCommit), `${where}: headCommit inválido`);
  check(new RegExp(`^(?:${stagePattern}|risk|all)$`).test(record.stage ?? ''), `${where}: stage inválido`);
  check(['missing', 'stale', 'risk-reduction', 'bypass'].includes(record.kind), `${where}: kind deve ser missing, stale, risk-reduction ou bypass`);
  check((record.stage === 'all') === (record.kind === 'bypass'), `${where}: a etapa all e o kind bypass só valem juntos`);
  check(isText(record.coversScope), `${where}: coversScope obrigatório`);
  validateHuman(record, where);
  check(isText(record.reason), `${where}: reason obrigatório`);
}

const validators = { 'sdd-review/round@1': validateRound, 'sdd-review/decision@1': validateDecision, 'sdd-review/waiver@1': validateWaiver };
export function validateRecord(record, where = 'registro') {
  check(isObject(record), `${where}: registro deve ser objeto JSON`);
  const validate = validators[record.schema];
  check(validate, `${where}: schema desconhecido`);
  check(isPositive(record.sequence), `${where}: sequence inválido`);
  check(isText(record.createdAt), `${where}: createdAt obrigatório`);
  validate(record, where);
  return record;
}

// Reads specs/NNNNN-*/reviews/. Anything wrong becomes an error to report, never a crash
// that would hide the other problems.
export function loadRecords(directory) {
  const records = [];
  const errors = [];
  if (!existsSync(directory)) return { records, errors };
  const seen = new Map();
  for (const name of readdirSync(directory).sort()) {
    const parsed = parseRecordName(name);
    if (!parsed) { errors.push(`${name}: nome fora do padrão de registro`); continue; }
    if (seen.has(parsed.sequence)) { errors.push(`${pad(parsed.sequence)}: sequência repetida (${seen.get(parsed.sequence)} e ${name})`); continue; }
    seen.set(parsed.sequence, name);
    try {
      const record = validateRecord(JSON.parse(readFileSync(path.join(directory, name), 'utf8')), name);
      check(record.sequence === parsed.sequence, `${name}: sequence diverge do nome`);
      if (parsed.kind === 'round') check(record.stage === parsed.stage && record.round === parsed.round, `${name}: etapa ou rodada diverge do nome`);
      else check(record.schema === `sdd-review/${parsed.kind}@1`, `${name}: tipo diverge do nome`);
      records.push(record);
    } catch (error) {
      errors.push(error.message.includes(name) ? error.message : `${name}: ${error.message}`);
    }
  }
  records.sort((a, b) => a.sequence - b.sequence);
  return { records, errors };
}

// Records are immutable: each one an earlier commit had must still be at the head, unchanged.
// `history` lists the records ({ name, sha, where }) of the base and of the branch's commits,
// `head` those of the head. A record renumbered after a merge (same content, another sequence)
// is not missing: `read(where, name)` gives the text to compare.
export function lostRecords(history, head, read) {
  const atHead = new Map(head.map(entry => [entry.name, entry.sha]));
  const content = text => {
    try { const { sequence, ...rest } = JSON.parse(text); return JSON.stringify(rest); } catch { return null; }
  };
  const lost = new Map();
  let kept;
  for (const { name, sha, where } of history) {
    if (!parseRecordName(name) || atHead.get(name) === sha || lost.has(`${name} ${sha}`)) continue;
    kept ??= new Set(head.map(entry => content(read(null, entry.name))));
    const original = content(read(where, name));
    if (original === null || !kept.has(original)) lost.set(`${name} ${sha}`, name);
  }
  return [...new Set(lost.values())].sort((a, b) => a.localeCompare(b))
    .map(name => `${name}: registro apagado ou alterado depois de gravado (os registros são imutáveis); restaure-o ou peça o bypass de um gdev`);
}
// Files under reviews/ are left out of every review, so only this spec's records may be there.
export const strayReviewFiles = (files, specId) => files
  .filter(file => /^specs\/[^/]+\/reviews\//.test(file))
  .filter(file => {
    const [, folder, , name, ...deeper] = file.split('/');
    return !folder.startsWith(`${specId}-`) || deeper.length > 0 || !parseRecordName(name);
  })
  .map(file => `${file}: não é registro de revisão da spec ${specId}, e a pasta reviews/ fica fora das revisões; retire o arquivo`);

// Only a gdev may dismiss a high or security finding.
export const blocksAsHuman = finding => finding.severity === 'high' || finding.category === 'security';
// What blocks a stage: high, medium and security findings. A low finding is informative
// (Google's "Nit:", Conventional Comments' "non-blocking"). A pre-existing finding never
// reaches the "open" state, so it never blocks either.
export const isBlocking = finding => blocksAsHuman(finding) || finding.severity === 'medium';

const severityRank = finding => severities.indexOf(finding.severity);
export const moreSevere = (finding, other) => severityRank(finding) > severityRank(other);
// Whether a finding reported again changes what the registry holds, instead of being a repeat:
// a fixed one came back, a later round found it introduced by the change, or it is worse than
// recorded. A gdev decision stands: only a gdev reopens it.
export function supersedes(entry, finding) {
  if (entry.state === 'fixed') return true;
  if (entry.state === 'pre-existing') return !finding.preExisting;
  return entry.state !== 'decided-by-gdev' && moreSevere(finding, entry.finding);
}
// Whether something the PR carries is still missing from the registry: a finding it never had,
// or one a round off the branch saw come back (`reportedAt` is the last record that round knew)
// and no later record dealt with.
export const isUnregistered = (entry, { finding, reportedAt }) => !entry
  || (reportedAt !== undefined && Boolean(finding) && supersedes(entry, finding) && entry.changedAt <= reportedAt);

export function deriveFindings(records) {
  const findings = new Map();
  const errors = [];
  for (const record of records) {
    if (record.schema === 'sdd-review/round@1') {
      for (const finding of record.findings) {
        const known = findings.get(finding.fingerprint);
        if (known) { if (supersedes(known, finding)) { known.state = 'open'; known.finding = finding; known.changedAt = record.sequence; } continue; }
        findings.set(finding.fingerprint, { finding, stage: record.stage, sequence: record.sequence, changedAt: record.sequence, state: finding.preExisting ? 'pre-existing' : 'open' });
      }
      for (const { fingerprint: id, result } of record.verifications) {
        const entry = findings.get(id);
        if (entry?.state === 'open' && result === 'fixed') { entry.state = 'fixed'; entry.changedAt = record.sequence; }
      }
    } else if (record.schema === 'sdd-review/decision@1') {
      const entries = record.fingerprints.map(id => findings.get(id));
      const unknown = record.fingerprints.filter((id, i) => !entries[i]);
      if (unknown.length) { errors.push(`${pad(record.sequence)}: decisão sobre impressão digital desconhecida ${unknown.join(', ')}`); continue; }
      if (record.actor === 'agent' && record.outcome !== 'reopen' && entries.some(entry => blocksAsHuman(entry.finding))) {
        errors.push(`${pad(record.sequence)}: agente não pode decidir achado alto ou de segurança`);
        continue;
      }
      // A gdev decision stands until a gdev reopens it (REQ-014).
      if (record.actor === 'agent' && record.outcome === 'reopen' && entries.some(entry => entry.state === 'decided-by-gdev')) {
        errors.push(`${pad(record.sequence)}: agente não pode reabrir a decisão de um gdev`);
        continue;
      }
      for (const entry of entries) {
        entry.changedAt = record.sequence;
        if (record.outcome === 'reopen') entry.state = 'open';
        else entry.state = record.actor === 'gdev' ? 'decided-by-gdev' : 'dismissed-by-agent';
      }
    }
  }
  return { findings, errors };
}

// A spec the base does not have yet and that lacks the marker is not an old spec: it must
// not pass as exempt (REQ-053).
export const unmarkedNewSpec = 'spec: spec nova sem a marcação SDD review: v1; acrescente as linhas "SDD review: v1" e "Risk: Low, Medium ou High" ao spec.md, ou peça a dispensa de um gdev (review-decide --waive all)';

export function requiredStages(risk) {
  if (risk === 'low') return { branch: 'required', pr: 'required' };
  return { spec: 'required', plan: 'required', tasks: 'required', task: 'warning', branch: 'required', pr: 'required' };
}

// Which earlier stages must have been reviewed before entering each point of the flow.
const stagesBefore = {
  plan: ['spec'],
  tasks: ['spec', 'plan'],
  implement: ['spec', 'plan', 'tasks'],
  pr: ['spec', 'plan', 'tasks', 'branch'],
  merge: ['spec', 'plan', 'tasks', 'branch', 'pr'],
};
export const checkpoints = Object.keys(stagesBefore);
export const scopeHash = scope => scope.contentHash ?? scope.diffHash ?? scope.patchHash;
// A cost valve, not a quality rule: it only stops a stage that keeps producing blocking findings.
export const maxRounds = 10;

export function evaluateStages({ records, risk, current, until, errors = [] }) {
  if (!stagesBefore[until]) throw new Error(`Etapa desconhecida: ${until}`);
  const required = requiredStages(risk);
  const rounds = records.filter(record => record.schema === 'sdd-review/round@1');
  const waivers = records.filter(record => record.schema === 'sdd-review/waiver@1');
  const stages = {};
  const blocking = [...errors];
  const warnings = [];
  for (const stage of stagesBefore[until]) {
    if (required[stage] !== 'required') continue;
    const latest = rounds.filter(record => record.stage === stage).at(-1);
    const waived = waivers.some(record => record.stage === stage && record.coversScope === current[stage]);
    let status;
    if (latest && scopeHash(latest.scope) === current[stage]) status = 'ok';
    else if (waived) status = 'waived';
    else status = latest ? 'stale' : 'missing';
    stages[stage] = status;
    if (status === 'missing') blocking.push(`${stage}: revisão faltante`);
    if (status === 'stale') (stage === 'pr' ? blocking : warnings).push(`${stage}: revisão vencida`);
  }
  const derived = deriveFindings(records);
  blocking.push(...derived.errors);
  for (const [id, entry] of derived.findings) {
    if (entry.state === 'open' && isBlocking(entry.finding)) blocking.push(`achado aberto ${id} (${entry.finding.severity}, ${entry.finding.category})`);
  }
  const informative = [...derived.findings.values()].filter(entry => entry.state === 'open' && !isBlocking(entry.finding)).length;
  if (informative) warnings.push(`${informative} ${informative === 1 ? 'achado informativo aberto' : 'achados informativos abertos'} (baixos; não bloqueiam)`);
  const escalate = [];
  for (const stage of new Set(rounds.map(record => record.stage))) {
    if (roundState(records, stage, derived).exceeded) {
      escalate.push(stage);
      blocking.push(`${stage}: ${maxRounds} rodadas com achados bloqueantes abertos; peça a decisão de um gdev`);
    }
  }
  return { stages, blocking, warnings, escalate };
}

// The gdev bypass of every /sdd-review rule, for one PR. A record the base branch already
// has belongs to a merged PR, so it does not carry over to the next PR of the same spec.
export const activeBypass = (records, atBase) => records
  .filter(record => record.schema === 'sdd-review/waiver@1' && record.stage === 'all' && !atBase(recordFileName(record))).at(-1);
// Nothing blocks, but what the bypass let through stays visible as warnings.
export function withBypass(result, bypass) {
  if (!bypass || result.exempt) return result;
  return {
    ...result,
    bypass: { sequence: bypass.sequence, gdev: bypass.gdev, reason: bypass.reason },
    warnings: [
      `revisão dispensada por ${bypass.gdev} em ${bypass.createdAt} (registro ${pad(bypass.sequence)}): ${bypass.reason}`,
      ...result.blocking.map(item => `dispensado: ${item}`), ...result.warnings,
    ],
    blocking: [], escalate: [],
  };
}

// Rounds count from the last gdev decision or waiver for the stage. The cost valve only
// applies while the stage still has open blocking findings: those born in it and those its
// rounds reported again or saw still present, wherever they were born (REQ-010).
function roundState(records, stage, derived = deriveFindings(records)) {
  const seen = new Set(records.filter(record => record.schema === 'sdd-review/round@1' && record.stage === stage)
    .flatMap(record => [...record.findings.map(finding => finding.fingerprint), ...record.verifications.filter(item => item.result === 'still-present').map(item => item.fingerprint)]));
  const ofStage = id => derived.findings.get(id)?.stage === stage || seen.has(id);
  const resetAt = Math.max(0, ...records.filter(record =>
    (record.schema === 'sdd-review/waiver@1' && [stage, 'all'].includes(record.stage)) ||
    (record.schema === 'sdd-review/decision@1' && record.actor === 'gdev' && record.fingerprints.some(ofStage)),
  ).map(record => record.sequence));
  const count = records.filter(record => record.schema === 'sdd-review/round@1' && record.stage === stage && record.sequence > resetAt).length;
  const open = [...derived.findings.entries()].some(([id, entry]) => ofStage(id) && entry.state === 'open' && isBlocking(entry.finding));
  return { count, exceeded: count >= maxRounds && open };
}
export function nextRound(records, stage) {
  const { count, exceeded } = roundState(records, stage);
  return { round: count + 1, exceeded };
}

// Every numbered file counts, valid or not, so a new record never reuses a number.
export function nextSequence(names) {
  return Math.max(0, ...names.map(name => /^(\d{3,})-/.exec(name)).filter(Boolean).map(match => Number(match[1]))) + 1;
}
export const recordFileName = record => record.schema === 'sdd-review/round@1'
  ? `${pad(record.sequence)}-${record.stage}-r${record.round}.json`
  : `${pad(record.sequence)}-${record.schema === 'sdd-review/decision@1' ? 'decision' : 'waiver'}.json`;

// Records are immutable: the sequence is taken at write time and the file is never overwritten.
// Only a bypass is written next to an invalid record: it is the way out of that state too.
export function writeRecord(directory, build, { allowInvalid = false } = {}) {
  const { records, errors } = loadRecords(directory);
  if (errors.length && !allowInvalid) throw new Error(`Corrija os registros de revisão antes de gravar:\n- ${errors.join('\n- ')}`);
  const sequence = nextSequence(existsSync(directory) ? readdirSync(directory) : []);
  const record = validateRecord(build({ records, sequence }), 'novo registro');
  mkdirSync(directory, { recursive: true });
  const name = recordFileName(record);
  writeFileSync(path.join(directory, name), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' });
  // The name carries the kind, so two writers can pick the same sequence without 'wx'
  // refusing either. Whoever finds a twin withdraws its own file and fails, instead of
  // leaving two records with one sequence.
  const twins = readdirSync(directory).filter(other => other !== name && parseRecordName(other)?.sequence === record.sequence);
  if (twins.length) {
    rmSync(path.join(directory, name));
    throw new Error(`Outra gravação usou a sequência ${pad(record.sequence)} ao mesmo tempo (${twins.join(', ')}). Rode o comando de novo.`);
  }
  return { name, record };
}

const documentReviewers = { spec: ['spec-fidelity', 'spec-quality'], plan: ['plan'], tasks: ['tasks'] };
const codeReviewers = { low: ['general'], medium: ['general', 'bugs', 'acceptance', 'tests'], high: ['general', 'bugs', 'acceptance', 'tests', 'security'] };
export function reviewersFor(mode, risk) {
  check(severities.includes(risk), `Risco inválido: ${risk}`);
  if (documentReviewers[mode]) {
    check(risk !== 'low', `--${mode} não roda em Low Risk: a revisão de documentos só existe em Medium e High.`);
    return [...documentReviewers[mode], 'triage', 'verifier'];
  }
  if (mode === 'task') return ['general', 'verifier'];
  check(['branch', 'staged', 'pr'].includes(mode), `Modo desconhecido: ${mode}`);
  const reviewers = [...codeReviewers[risk], ...(mode === 'pr' ? ['pr-threads'] : [])];
  return [...reviewers, ...(risk === 'low' ? [] : ['triage']), 'verifier'];
}

// Paths come from model output: keep them relative and inside the repository.
const isRepoPath = value => isText(value) && !path.isAbsolute(value) && !/^[a-zA-Z]:/.test(value) && !value.replaceAll('\\', '/').split('/').includes('..');
const proposalFields = ['severity', 'category', 'title', 'location', 'quote', 'evidence', 'suggestion', 'preExisting'];
export function validateProposal(item, where, extra = []) {
  check(isObject(item), `${where}: achado deve ser objeto`);
  onlyFields(item, [...proposalFields, ...extra], where);
  check(isObject(item.location) && isRepoPath(item.location.path), `${where}: location.path deve ser um caminho relativo do repositório`);
  onlyFields(item.location, ['path', 'startLine', 'endLine', 'section'], `${where}: location`);
  validateFinding({ ...item, fingerprint: 'f'.repeat(20), reviewer: item.reviewer ?? 'model' }, where);
}
export function validateReviewerOutput(output, reviewer) {
  const where = `raw/${reviewer}.json`;
  check(isObject(output), `${where}: deve ser objeto JSON`);
  onlyFields(output, ['reviewer', 'durationMs', 'tokens', 'agent', 'model', 'effort', 'findings'], where);
  check(output.reviewer === reviewer, `${where}: reviewer deve ser ${reviewer}`);
  check(isCount(output.durationMs), `${where}: durationMs obrigatório`);
  check(output.tokens === undefined || isCount(output.tokens), `${where}: tokens inválido`);
  for (const key of ['agent', 'model', 'effort']) check(output[key] === undefined || isText(output[key]), `${where}: ${key} inválido`);
  check(Array.isArray(output.findings), `${where}: findings deve ser lista`);
  output.findings.forEach((item, i) => validateProposal(item, `${where}: findings[${i}]`));
  return output;
}
export function validateVerified(output) {
  const where = 'verified.json';
  check(isObject(output), `${where}: deve ser objeto JSON`);
  onlyFields(output, ['independence', 'checks', 'findings', 'dropped', 'verifications'], where);
  check(['isolated', 'reduced'].includes(output.independence), `${where}: independence deve ser isolated ou reduced`);
  check(isObject(output.checks), `${where}: checks deve ser objeto`);
  check(Array.isArray(output.findings), `${where}: findings deve ser lista`);
  output.findings.forEach((item, i) => {
    check(isText(item?.reviewer), `${where}: findings[${i}]: reviewer obrigatório`);
    validateProposal(item, `${where}: findings[${i}]`, ['reviewer']);
  });
  check(Array.isArray(output.dropped), `${where}: dropped deve ser lista`);
  output.dropped.forEach((item, i) => check(isObject(item) && isText(item.reviewer) && isText(item.title) && isText(item.reason) && (item.by === undefined || ['triage', 'verifier'].includes(item.by)) && Object.keys(item).every(key => ['reviewer', 'title', 'reason', 'by', 'severity', 'category'].includes(key)), `${where}: dropped[${i}] inválido (by: triage ou verifier)`));
  check(Array.isArray(output.verifications), `${where}: verifications deve ser lista`);
  output.verifications.forEach((item, i) => check(isObject(item) && isFingerprint(item.fingerprint) && ['fixed', 'still-present'].includes(item.result) && Object.keys(item).length === 2, `${where}: verifications[${i}] inválida`));
  return output;
}

export const quoteFound = (text, quote) => normalizeQuote(text).includes(normalizeQuote(quote));

// The path of a "+++ " header. Git quotes names with accents, quotes or control characters
// ("b/a\303\247\303\243o.mjs") and ends the others that contain a space with a tab.
const escapes = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '"': 34, '\\': 92 };
export function diffPath(header) {
  const tab = header.indexOf('\t');
  let text = tab === -1 ? header : header.slice(0, tab);
  if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) {
    const bytes = [];
    const inner = text.slice(1, -1);
    for (let i = 0; i < inner.length; i += 1) {
      const octal = /^[0-3][0-7]{2}/.exec(inner.slice(i + 1, i + 4));
      if (inner[i] !== '\\') bytes.push(...Buffer.from(inner[i], 'utf8'));
      else if (octal) { bytes.push(Number.parseInt(octal[0], 8)); i += 3; }
      else { bytes.push(escapes[inner[i + 1]] ?? inner[i + 1].charCodeAt(0)); i += 1; }
    }
    text = Buffer.from(bytes).toString('utf8');
  }
  return text.replace(/^b\//, '');
}
// Lines added by a unified diff, per file. A quote containing one of them was touched
// by the change, so it can never be pre-existing.
export function addedLines(diff) {
  const added = new Map();
  let file = null;
  let oldLeft = 0;
  let newLeft = 0;
  for (const line of String(diff).replace(/\r\n?/g, '\n').split('\n')) {
    // Inside a hunk the counters of the "@@" line say what each line is, so an added
    // line whose text starts with "++ " is never mistaken for a file header.
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith('+')) newLeft -= 1;
      else if (line.startsWith('-')) oldLeft -= 1;
      else if (!line.startsWith('\\')) { oldLeft -= 1; newLeft -= 1; }
      if (line.startsWith('+') && file) {
        const text = normalizeQuote(line.slice(1));
        if (text) added.set(file, [...(added.get(file) ?? []), text]);
      }
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
    if (hunk) { oldLeft = Number(hunk[1] ?? 1); newLeft = Number(hunk[2] ?? 1); continue; }
    if (line.startsWith('+++ ')) { file = line === '+++ /dev/null' ? null : diffPath(line.slice(4)); continue; }
    if (line.startsWith('diff --git ')) file = null;
  }
  return added;
}
// Compared line by line, and only lines with letters or digits: a lone "}" must not
// mark half the file as changed. A false "touched" only keeps a finding blocking.
export function touchedByChange(added, file, quote) {
  const lines = added.get(file) ?? [];
  return String(quote).replace(/\r\n?/g, '\n').split('\n').map(normalizeQuote)
    .filter(line => /[\p{L}\p{N}]/u.test(line))
    .some(part => lines.some(line => line.includes(part)));
}

const riskOrder = { low: 0, medium: 1, high: 2 };
export function riskReduced(initial, current) {
  return riskOrder[current] < riskOrder[initial];
}
