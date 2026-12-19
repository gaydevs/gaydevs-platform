// Deterministic core of /sdd-review: hashes, fingerprints, review records and the
// state derived from them. The model proposes findings; everything here is computed.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const sha256 = text => createHash('sha256').update(text, 'utf8').digest('hex');
const pad = sequence => String(sequence).padStart(3, '0');

// Edits the flow makes on purpose (state line, approval record, task checkboxes)
// must not make a document review stale.
export function documentHash(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const kept = [];
  let inHeader = true;
  let inApproval = false;
  for (const line of lines) {
    if (/^## /.test(line)) {
      inHeader = false;
      inApproval = /^## Aprovação humana\s*$/.test(line);
      if (inApproval) continue;
    }
    if (inApproval) continue;
    if (inHeader && /^Estado:/.test(line)) continue;
    kept.push(line.replace(/^(\s*[-*]\s+)\[[ xX]\]/, '$1[ ]').replace(/\s+$/, ''));
  }
  return sha256(kept.join('\n').replace(/\n+$/, ''));
}

// Review records are excluded, so recording a review never makes it stale.
export const reviewsPathspec = ':(exclude,glob)specs/*/reviews/**';
export function branchDiffHash(git, base) {
  const diff = git('diff', '--no-color', '--no-ext-diff', `${base}...HEAD`, '--', '.', reviewsPathspec);
  return sha256(diff.replace(/\r\n?/g, '\n'));
}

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

const severities = ['low', 'medium', 'high'];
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
  check(isText(section) || (isPositive(startLine) && isPositive(endLine) && endLine >= startLine), `${where}: location exige linhas válidas ou section`);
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
    onlyFields(reviewer, ['id', 'ran', 'independent', 'rawFindings', 'droppedByVerifier', 'durationMs', 'tokens'], at);
    check(isText(reviewer.id) && typeof reviewer.ran === 'boolean' && typeof reviewer.independent === 'boolean', `${at}: id, ran e independent obrigatórios`);
    check(isCount(reviewer.rawFindings) && isCount(reviewer.droppedByVerifier) && isCount(reviewer.durationMs), `${at}: contagens inválidas`);
    check(reviewer.tokens === undefined || isCount(reviewer.tokens), `${at}: tokens inválido`);
  });
  check(['isolated', 'reduced'].includes(record.independence), `${where}: independence deve ser isolated ou reduced`);
  check(typeof record.bootstrap === 'boolean' && typeof record.touchesReviewer === 'boolean', `${where}: bootstrap e touchesReviewer devem ser booleanos`);
  check(isObject(record.checks), `${where}: checks deve ser objeto`);
  check(Array.isArray(record.findings), `${where}: findings deve ser lista`);
  record.findings.forEach((finding, i) => validateFinding(finding, `${where}: findings[${i}]`));
  check(Array.isArray(record.verifications), `${where}: verifications deve ser lista`);
  record.verifications.forEach((item, i) => check(isObject(item) && isFingerprint(item.fingerprint) && ['fixed', 'still-present'].includes(item.result) && Object.keys(item).length === 2, `${where}: verifications[${i}] inválida`));
  check(Array.isArray(record.dropped), `${where}: dropped deve ser lista`);
  record.dropped.forEach((item, i) => check(isObject(item) && isText(item.reviewer) && isText(item.title) && isText(item.reason), `${where}: dropped[${i}] inválido`));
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
  check(isText(record.reason), `${where}: reason obrigatório`);
}

function validateWaiver(record, where) {
  onlyFields(record, ['schema', 'sequence', 'createdAt', 'stage', 'kind', 'coversScope', 'gdev', 'humanApproved', 'reason'], where);
  check(new RegExp(`^(?:${stagePattern}|risk)$`).test(record.stage ?? ''), `${where}: stage inválido`);
  check(['missing', 'stale', 'risk-reduction'].includes(record.kind), `${where}: kind deve ser missing, stale ou risk-reduction`);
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
      errors.push(error.message);
    }
  }
  records.sort((a, b) => a.sequence - b.sequence);
  return { records, errors };
}

const blocksAsHuman = finding => finding.severity === 'high' || finding.category === 'security';

export function deriveFindings(records) {
  const findings = new Map();
  const errors = [];
  for (const record of records) {
    if (record.schema === 'sdd-review/round@1') {
      for (const finding of record.findings) {
        if (findings.has(finding.fingerprint)) continue;
        findings.set(finding.fingerprint, { finding, stage: record.stage, sequence: record.sequence, state: finding.preExisting ? 'pre-existing' : 'open' });
      }
      for (const { fingerprint: id, result } of record.verifications) {
        const entry = findings.get(id);
        if (entry?.state === 'open' && result === 'fixed') entry.state = 'fixed';
      }
    } else if (record.schema === 'sdd-review/decision@1') {
      const entries = record.fingerprints.map(id => findings.get(id));
      const unknown = record.fingerprints.filter((id, i) => !entries[i]);
      if (unknown.length) { errors.push(`${pad(record.sequence)}: decisão sobre impressão digital desconhecida ${unknown.join(', ')}`); continue; }
      if (record.actor === 'agent' && record.outcome !== 'reopen' && entries.some(entry => blocksAsHuman(entry.finding))) {
        errors.push(`${pad(record.sequence)}: agente não pode decidir achado alto ou de segurança`);
        continue;
      }
      for (const entry of entries) {
        if (record.outcome === 'reopen') entry.state = 'open';
        else entry.state = record.actor === 'gdev' ? 'decided-by-gdev' : 'dismissed-by-agent';
      }
    }
  }
  return { findings, errors };
}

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
const scopeHash = scope => scope.contentHash ?? scope.diffHash ?? scope.patchHash;
const maxRounds = 3;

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
    if (entry.state === 'open' && blocksAsHuman(entry.finding)) blocking.push(`achado aberto ${id} (${entry.finding.severity}, ${entry.finding.category})`);
  }
  const escalate = [];
  for (const stage of new Set(rounds.map(record => record.stage))) {
    const resetAt = Math.max(0, ...records.filter(record =>
      (record.schema === 'sdd-review/waiver@1' && record.stage === stage) ||
      (record.schema === 'sdd-review/decision@1' && record.actor === 'gdev' && record.fingerprints.some(id => derived.findings.get(id)?.stage === stage)),
    ).map(record => record.sequence));
    const count = rounds.filter(record => record.stage === stage && record.sequence > resetAt).length;
    const open = [...derived.findings.values()].some(entry => entry.stage === stage && entry.state === 'open');
    if (count >= maxRounds && open) {
      escalate.push(stage);
      blocking.push(`${stage}: ${maxRounds} rodadas com achados abertos; peça a decisão de um gdev`);
    }
  }
  return { stages, blocking, warnings, escalate };
}

const riskOrder = { low: 0, medium: 1, high: 2 };
export function riskReduced(initial, current) {
  return riskOrder[current] < riskOrder[initial];
}
