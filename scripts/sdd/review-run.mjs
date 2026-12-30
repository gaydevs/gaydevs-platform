// Closes a /sdd-review round mechanically. The agent runs the reviewers, the triage and the
// verifier and writes their answers plus the timings it measured into DIR/meta.json; this
// script builds raw/ and verified.json from them, checks the shape and records the round.
//
// meta.json: { independence, checks?, timings: { <id>: { durationMs, tokens?, agent?, model?, effort? } },
//              triage?: { findings, dropped? }, verifier?: { findings, dropped?, verifications? } }
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from './core.mjs';
import { isDivided, partName } from './review-parts.mjs';
import { moreSevere, normalizeQuote, validateReviewerOutput, validateVerified } from './review-core.mjs';

const usage = 'Use: review-run.mjs --run DIR [--assemble-only]';
const timingKeys = ['durationMs', 'tokens', 'agent', 'model', 'effort'];

function parseArguments(args) {
  const rest = [...args];
  const assembleOnly = rest.includes('--assemble-only');
  if (assembleOnly) rest.splice(rest.indexOf('--assemble-only'), 1);
  if (rest.length !== 2 || rest[0] !== '--run' || !rest[1]) throw new Error(usage);
  return { run: path.resolve(rest[1]), assembleOnly };
}
function readJson(file, label) {
  if (!existsSync(file)) throw new Error(`${label} não encontrado: ${file}`);
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (error) { throw new Error(`${label} não é JSON válido: ${error.message}`); }
}
const list = (value, label) => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`meta.json: ${label} deve ser lista`);
  return value;
};
// The findings a stage kept must be written down, even when none: a missing field is an
// answer that was not given, not an empty one.
const answered = (value, label) => {
  if (!Array.isArray(value)) throw new Error(`meta.json: ${label} deve ser a lista de achados mantidos (use [] se nenhum).`);
  return value;
};

export function assemble(run) {
  const manifest = readJson(path.join(run, 'manifest.json'), 'manifest.json');
  if (!Array.isArray(manifest.reviewers)) throw new Error('manifest.json inválido.');
  const meta = readJson(path.join(run, 'meta.json'), 'meta.json');
  const timings = meta.timings ?? {};
  const proposing = manifest.reviewers.filter(id => !['triage', 'verifier'].includes(id));

  const raw = new Map();
  for (const id of manifest.reviewers) {
    const timing = timings[id];
    if (!timing || !Number.isInteger(timing.durationMs)) throw new Error(`meta.json: falta timings.${id}.durationMs (tempo medido, em ms).`);
    const measured = Object.fromEntries(timingKeys.filter(key => timing[key] !== undefined).map(key => [key, timing[key]]));
    // The reviewer writes its findings and the placeholder durationMs its prompt asks for; the
    // measures come from meta.json. Any other measure in raw/ that differs from meta.json (one
    // this script did not write), or an unknown field, is refused instead of silently dropped.
    const read = name => {
      const answer = readJson(path.join(run, 'raw', `${name}.json`), `raw/${name}.json`);
      const extra = answer && typeof answer === 'object' && !Array.isArray(answer)
        ? Object.keys(answer).filter(key => !['reviewer', 'findings'].includes(key) && !(key === 'durationMs' && answer[key] === 0) && !(timingKeys.includes(key) && answer[key] === measured[key]))
        : ['(não é objeto)'];
      if (extra.length) throw new Error(`raw/${name}.json: do revisor vêm só reviewer, findings e o durationMs 0 do prompt; ${extra.join(', ')} vão em meta.json (timings.${id}).`);
      if (answer.reviewer !== undefined && answer.reviewer !== id) throw new Error(`raw/${name}.json: reviewer deve ser ${id}.`);
      return validateReviewerOutput({ reviewer: id, ...measured, findings: answer.findings }, id);
    };
    // In a split round the reviewer answered once per part; raw/<id>.json joins the answers.
    const divided = manifest.parts && isDivided(id);
    const written = !proposing.includes(id) ? [] : divided ? manifest.parts.flatMap(part => read(partName(id, part.number)).findings) : read(id).findings;
    const output = validateReviewerOutput({ reviewer: id, ...measured, findings: written }, id);
    writeFileSync(path.join(run, 'raw', `${id}.json`), `${JSON.stringify(output, null, 2)}\n`);
    raw.set(id, output);
  }

  // The verifier may rename the reviewer of a finding; the origin is the raw output that proposed it.
  // Two reviewers can propose the same passage: the informed reviewer stays when it is one of them.
  const origin = new Map();
  for (const id of proposing) {
    for (const item of raw.get(id).findings) {
      const key = `${item.location.path}\n${normalizeQuote(item.quote)}`;
      origin.set(key, [...new Set([...(origin.get(key) ?? []), id])]);
    }
  }
  const triage = meta.triage;
  const verifier = meta.verifier;
  if (manifest.reviewers.includes('triage') && !triage) throw new Error('meta.json: falta a resposta do triage.');
  if (manifest.reviewers.includes('verifier') && !verifier) throw new Error('meta.json: falta a resposta do verifier.');
  if (triage) answered(triage.findings, 'triage.findings');
  const kept = verifier ? answered(verifier.findings, 'verifier.findings')
    : triage ? triage.findings
      : proposing.flatMap(id => raw.get(id).findings.map(item => ({ ...item, reviewer: id })));
  const findings = kept.map(item => {
    const candidates = origin.get(`${item.location?.path}\n${normalizeQuote(item.quote ?? '')}`) ?? [];
    let reviewer = item.reviewer;
    if (candidates.length === 1) [reviewer] = candidates;
    else if (candidates.length > 1 && !candidates.includes(reviewer)) {
      throw new Error(`meta.json: o achado "${item.title}" foi proposto por mais de um revisor (${candidates.join(', ')}); informe um deles em reviewer.`);
    }
    if (!reviewer) throw new Error(`meta.json: achado sem revisor de origem: ${item.title}`);
    return { ...item, reviewer };
  });
  const dropped = [
    ...list(triage?.dropped, 'triage.dropped').map(item => ({ ...item, by: 'triage' })),
    ...list(verifier?.dropped, 'verifier.dropped').map(item => ({ ...item, by: 'verifier' })),
  ];
  // Every finding a reviewer proposed ends up kept or dropped on the record: an omission in
  // meta.json would otherwise remove a finding (a high or security one included) without a
  // decision and without a trace. A drop also carries the severity and category it had.
  // A kept finding covers the proposals it is identical to (place, passage and category, so
  // genuine duplicates count once), but not a more severe one from another proposal: that one
  // has to be dropped with a reason. One that is identical to none was reclassified or
  // requoted on the way: it covers a single proposal of its reviewer under the same title
  // and place, the one with its passage when there is one. A drop names only reviewer and
  // title, so it covers a single proposal too. Anything left was omitted.
  const place = item => `${item.location?.path}\n${item.location?.section ?? ''}`;
  const passage = item => `${place(item)}\n${normalizeQuote(item.quote ?? '')}`;
  const identity = item => `${passage(item)}\n${item.category}`;
  const proposals = [...new Map(proposing.flatMap(id => raw.get(id).findings.map(item => [
    `${id}\n${item.title}\n${identity(item)}`, { reviewer: id, item, kept: false },
  ]))).values()];
  for (const proposal of proposals) {
    const { reviewer, item } = proposal;
    // A pre-existing finding does not cover a proposal that says the change introduced it.
    proposal.kept = findings.some(finding => identity(finding) === identity(item)
      && ((!moreSevere(item, finding) && !(finding.preExisting && !item.preExisting)) || (finding.reviewer === reviewer && finding.title === item.title)));
  }
  const proposedIdentities = new Set(proposals.map(({ item }) => identity(item)));
  for (const finding of findings.filter(item => !proposedIdentities.has(identity(item)))) {
    const candidates = proposals.filter(({ reviewer, item, kept: covered }) => !covered && reviewer === finding.reviewer && item.title === finding.title && place(item) === place(finding));
    const match = candidates.find(({ item }) => passage(item) === passage(finding)) ?? candidates[0];
    if (match) match.kept = true;
  }
  const drops = new Map();
  for (const item of dropped) {
    const key = `${item.reviewer}\n${item.title}`;
    drops.set(key, [...(drops.get(key) ?? []), item]);
  }
  const missing = [];
  // Proposals no kept finding covers take the drops first, whatever their order in raw/.
  for (const { reviewer, item, kept: covered } of proposals.sort((x, y) => x.kept - y.kept)) {
    const drop = drops.get(`${reviewer}\n${item.title}`)?.shift();
    if (drop) { drop.severity = item.severity; drop.category = item.category; } else if (!covered) missing.push(`${reviewer}: ${item.title}`);
  }
  if (missing.length) throw new Error(`meta.json: ${missing.length} achado(s) proposto(s) por revisores não estão em findings nem em dropped:\n- ${missing.join('\n- ')}`);
  if (meta.checks !== undefined && (meta.checks === null || typeof meta.checks !== 'object' || Array.isArray(meta.checks))) throw new Error('meta.json: checks deve ser objeto (nome: resultado).');
  const checks = { ...(meta.checks ?? {}), ...(manifest.incrementalNote ? { incremental: manifest.incrementalNote } : {}) };
  const verified = validateVerified({
    independence: meta.independence, checks, findings, dropped, verifications: list(verifier?.verifications, 'verifier.verifications'),
  });
  writeFileSync(path.join(run, 'verified.json'), `${JSON.stringify(verified, null, 2)}\n`);
  return { findings: findings.length, dropped: dropped.length };
}

// Compared by real path: a checkout reached through a symbolic link would otherwise run nothing and exit 0.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(() => {
    const { run, assembleOnly } = parseArguments(process.argv.slice(2));
    const { findings, dropped } = assemble(run);
    console.log(`raw/ e verified.json prontos: ${findings} achados confirmados, ${dropped} descartados.`);
    if (assembleOnly) return;
    const record = spawnSync(process.execPath, [fileURLToPath(new URL('./review-record.mjs', import.meta.url)), '--run', run], { stdio: 'inherit' });
    if (record.status !== 0) process.exitCode = record.status ?? 1;
  });
}
