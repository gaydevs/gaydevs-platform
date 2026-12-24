// Records a /sdd-review round from the run directory review-context created. The model
// proposed the findings; this script checks the quotes, computes fingerprints, drops
// repeats, applies the round limit and writes the immutable record.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { main } from './core.mjs';
import { currentPullRequestScope, fileAt, prFiles, readPr } from './review-github.mjs';
import { assertCovered, isDivided, partName } from './review-parts.mjs';
import { remoteRecords } from './review-remote.mjs';
import {
  addedLines, blocksAsHuman, deriveFindings, isBlocking, isUnregistered, fingerprint, loadRecords, maxRounds, moreSevere, nextRound, quoteFound, supersedes, touchedByChange,
  validateRecord, validateReviewerOutput, validateVerified, writeRecord,
} from './review-core.mjs';
import {
  assertCommitted, branchScope, documentModes, documentScope, repoPath, reviewTarget, reviewedContent,
  stagedScope, taskScope,
} from './review-scope.mjs';

function parseArguments(args) {
  if (args.length !== 2 || args[0] !== '--run' || !args[1]) throw new Error('Use: review-record.mjs --run DIR');
  return { run: path.resolve(args[1]) };
}
function readJson(file, label) {
  if (!existsSync(file)) throw new Error(`${label} não encontrado: ${file}`);
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (error) { throw new Error(`${label} não é JSON válido: ${error.message}`); }
}

// The reviewed content must still be what review-context captured.
function currentScope(manifest, target) {
  if (manifest.mode === 'pr') return currentPullRequestScope(manifest.scope.number, manifest.scope.incrementalFrom);
  if (documentModes.includes(manifest.mode)) return documentScope(target, manifest.mode);
  if (manifest.mode === 'staged') return stagedScope().scope;
  assertCommitted();
  if (manifest.mode === 'branch') return branchScope();
  return taskScope(manifest.scope.baseCommit).scope;
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

main(() => {
  const { run } = parseArguments(process.argv.slice(2));
  const manifest = readJson(path.join(run, 'manifest.json'), 'manifest.json');
  if (manifest.version !== 1 || !Array.isArray(manifest.reviewers) || typeof manifest.record !== 'boolean') throw new Error('manifest.json inválido.');
  // A second run would record a round nobody did, with every finding counted as a repeat, and
  // hide the ones still to be published.
  if (existsSync(path.join(run, 'record.json'))) {
    throw new Error(`Esta rodada já foi gravada (${path.join(run, 'record.json')}).${manifest.mode === 'pr' ? ' Para concluir a publicação, repita só o review-pr.mjs.' : ''} Para outra rodada, rode review-context de novo.`);
  }
  const target = reviewTarget({ required: manifest.record });
  if (manifest.record && target.id !== manifest.spec) throw new Error(`A rodada é da spec ${manifest.spec}, mas a branch atual é da spec ${target.id}.`);
  if (JSON.stringify(currentScope(manifest, target)) !== JSON.stringify(manifest.scope)) {
    throw new Error('O conteúdo revisado mudou depois do contexto. Rode review-context de novo.');
  }

  // A round off the PR's branch has no registry to write to, but it must still know what the
  // PR head's registry decided (fixed, dismissed): that is what keeps it from reposting.
  const { records, errors } = manifest.record ? loadRecords(target.reviews)
    : manifest.mode === 'pr' ? remoteRecords(readPr(manifest.scope.number), prFiles(manifest.scope.number)) : { records: [], errors: [] };
  if (errors.length) throw new Error(`Corrija os registros de revisão antes de gravar:\n- ${errors.join('\n- ')}`);
  // In a split round every part must have been answered by every reviewer that reads the diff.
  if (manifest.parts) {
    assertCovered(manifest.files, manifest.parts);
    const unanswered = manifest.reviewers.filter(isDivided).flatMap(id => manifest.parts.map(part => partName(id, part.number)))
      .filter(name => !existsSync(path.join(run, 'raw', `${name}.json`)));
    if (unanswered.length) throw new Error(`A mudança não foi revisada por inteiro: faltam ${unanswered.map(name => `raw/${name}.json`).join(', ')}.`);
  }
  const raw = new Map(manifest.reviewers.map(id => {
    const file = path.join(run, 'raw', `${id}.json`);
    if (!existsSync(file)) throw new Error(`O revisor ${id} não rodou: falta raw/${id}.json.`);
    return [id, validateReviewerOutput(readJson(file, `raw/${id}.json`), id)];
  }));
  const verified = validateVerified(readJson(path.join(run, 'verified.json'), 'verified.json'));
  const proposing = manifest.reviewers.filter(id => !['triage', 'verifier'].includes(id));
  for (const item of [...verified.findings, ...verified.dropped]) {
    if (!proposing.includes(item.reviewer)) throw new Error(`O revisor ${item.reviewer} não faz parte desta rodada (${proposing.join(', ')}).`);
  }

  const derived = deriveFindings(records);
  // In a PR round, a quote lives at the PR head, which may not be checked out here, and
  // "touched by the change" is about the whole PR, not only the commits reviewed now.
  const contentOf = file => manifest.mode === 'pr' ? fileAt(file, manifest.scope.headSha) : reviewedContent(manifest.mode, manifest.scope, file);
  const pullContext = manifest.mode === 'pr' ? readJson(path.join(run, 'pr-context.json'), 'pr-context.json') : { existing: [], incorporate: [] };
  const known = new Set(pullContext.existing);
  const diffFile = path.join(run, existsSync(path.join(run, 'full.patch')) ? 'full.patch' : 'diff.patch');
  const added = existsSync(diffFile) ? addedLines(readFileSync(diffFile, 'utf8')) : new Map();
  const findings = [];
  const dropped = [...verified.dropped];
  const byQuote = new Map();
  const duplicates = new Map();
  const count = (map, id) => map.set(id, (map.get(id) ?? 0) + 1);
  // Where each finding of this round is in `findings`.
  const seen = new Map();
  const commented = new Map(pullContext.incorporate.map(item => [item.fingerprint, item]));
  for (const item of verified.findings) {
    const file = item.location.path.replaceAll('\\', '/');
    const content = contentOf(file);
    if (content === null || !quoteFound(content, item.quote)) {
      dropped.push({ reviewer: item.reviewer, title: item.title, reason: `trecho não encontrado em ${file} no conteúdo revisado`, by: 'quote' });
      count(byQuote, item.reviewer);
      continue;
    }
    const id = fingerprint({ path: file, section: item.location.section ?? '', category: item.category, quote: item.quote });
    const finding = {
      fingerprint: id, reviewer: item.reviewer, severity: item.severity, category: item.category, title: item.title,
      location: { ...item.location, path: file }, quote: item.quote, evidence: item.evidence, suggestion: item.suggestion,
      // A passage the change touched is never pre-existing.
      // In a document round the whole document is the change, and there is no diff to check
      // the claim against: nothing is pre-existing there.
      preExisting: item.preExisting && !documentModes.includes(manifest.mode) && !touchedByChange(added, file, item.quote),
    };
    // Two reviewers can see the same passage with different severities: the worse one stays.
    // If either says the change introduced it, it is not pre-existing: a pre-existing twin
    // must not hide a finding that blocks.
    if (seen.has(id)) {
      const place = seen.get(id);
      const worse = moreSevere(finding, findings[place]);
      count(duplicates, worse ? findings[place].reviewer : item.reviewer);
      const introduced = !finding.preExisting || !findings[place].preExisting;
      if (worse) findings[place] = finding;
      if (introduced && findings[place].preExisting) findings[place] = { ...findings[place], preExisting: false };
      continue;
    }
    // What the registry already has is a repeat, unless it came back or is worse than recorded.
    const entry = derived.findings.get(id);
    if (entry ? !supersedes(entry, finding) : known.has(id) && !(commented.has(id) && moreSevere(finding, commented.get(id)))) {
      count(duplicates, item.reviewer);
      continue;
    }
    seen.set(id, findings.push(finding) - 1);
  }
  // Findings posted by earlier, unversioned PR rounds: the registry takes them over. They were
  // verified when they were posted. A passage that is gone does not prove a fix: the verifier
  // says so, in this round or in the next one, as for any open finding.
  const takenOver = new Set();
  if (manifest.record) {
    for (const item of pullContext.incorporate) {
      if (seen.has(item.fingerprint) || !isUnregistered(derived.findings.get(item.fingerprint), { finding: item, reportedAt: item.reportedAt })) continue;
      takenOver.add(item.fingerprint);
      seen.set(item.fingerprint, findings.length);
      findings.push({ fingerprint: item.fingerprint, reviewer: item.reviewer, severity: item.severity, category: item.category, title: item.title,
        location: item.location, quote: item.quote, evidence: item.evidence, suggestion: item.suggestion,
        preExisting: item.preExisting && !documentModes.includes(manifest.mode) && !touchedByChange(added, item.location.path, item.quote), prComment: item.prComment });
    }
  }
  for (const { fingerprint: id } of verified.verifications) {
    const state = derived.findings.get(id)?.state;
    if (state !== 'open' && !takenOver.has(id)) throw new Error(`Verificação de ${id}: o achado ${state ? `não está aberto (${state})` : 'é desconhecido'}.`);
  }

  const { round, exceeded } = nextRound(records, manifest.stage);
  if (manifest.record && exceeded) {
    throw new Error(`${manifest.stage}: ${maxRounds} rodadas com achados bloqueantes abertos. Peça a decisão de um gdev (review-decide --gdev LOGIN --human-approved) antes de outra rodada.`);
  }
  const body = {
    schema: 'sdd-review/round@1', stage: manifest.stage, round, createdAt: new Date().toISOString(), risk: manifest.risk,
    scope: manifest.scope,
    reviewers: manifest.reviewers.map(id => {
      const output = raw.get(id);
      return {
        id, ran: true, independent: verified.independence === 'isolated', rawFindings: output.findings.length,
        droppedByTriage: verified.dropped.filter(item => item.reviewer === id && item.by === 'triage').length,
        // A drop without "by" is the verifier's, as before this field existed.
        droppedByVerifier: verified.dropped.filter(item => item.reviewer === id && item.by !== 'triage').length,
        droppedByQuote: byQuote.get(id) ?? 0, duplicates: duplicates.get(id) ?? 0, durationMs: output.durationMs,
        ...(output.tokens !== undefined && { tokens: output.tokens }),
        ...Object.fromEntries(['agent', 'model', 'effort'].filter(key => output[key] !== undefined).map(key => [key, output[key]])),
      };
    }),
    independence: verified.independence, bootstrap: manifest.bootstrap === true, touchesReviewer: manifest.touchesReviewer === true,
    checks: { ...(manifest.checks ?? {}), ...verified.checks }, findings, verifications: verified.verifications, dropped,
  };

  let where;
  if (manifest.record) {
    const { name, record } = writeRecord(target.reviews, ({ sequence }) => ({ ...body, sequence }));
    writeFileSync(path.join(run, 'record.json'), `${JSON.stringify(record, null, 2)}\n`);
    where = `Registro gravado: ${repoPath(path.join(target.reviews, name))}`;
  } else {
    validateRecord({ ...body, sequence: 1 }, 'record.json');
    writeFileSync(path.join(run, 'record.json'), `${JSON.stringify(body, null, 2)}\n`);
    where = `Rodada não versionada (fora de branch SDD): ${path.join(run, 'record.json')}`;
  }
  const after = deriveFindings([...records, { ...body, sequence: Number.MAX_SAFE_INTEGER }]).findings;
  const open = [...after.values()].filter(entry => entry.state === 'open');
  const blocking = open.filter(entry => isBlocking(entry.finding));
  const informative = open.length - blocking.length;
  console.log([
    where,
    `${plural(findings.length, 'achado novo', 'achados novos')}, ${plural(open.length, 'aberto', 'abertos')}, ${plural(dropped.length, 'descartado', 'descartados')}.`,
    ...(blocking.length ? ['Bloqueantes (alto, médio ou segurança):', ...blocking.map(entry => `- ${entry.finding.fingerprint} ${entry.finding.severity}/${entry.finding.category}: ${entry.finding.title}${blocksAsHuman(entry.finding) ? ' [só um gdev recusa]' : ''}`)] : []),
    ...(informative ? [`${plural(informative, 'achado informativo', 'achados informativos')} (baixos; não bloqueiam).`] : []),
  ].join('\n'));
});
