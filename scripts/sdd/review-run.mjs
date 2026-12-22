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
import { normalizeQuote, validateReviewerOutput, validateVerified } from './review-core.mjs';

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
    const file = path.join(run, 'raw', `${id}.json`);
    const written = proposing.includes(id) ? readJson(file, `raw/${id}.json`) : { findings: [] };
    const output = { reviewer: id, ...Object.fromEntries(timingKeys.filter(key => timing[key] !== undefined).map(key => [key, timing[key]])), findings: written.findings };
    validateReviewerOutput(output, id);
    writeFileSync(file, `${JSON.stringify(output, null, 2)}\n`);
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
  // One passage can carry findings of different categories: a kept one accounts only for a
  // proposal of its own category (genuine duplicates share it; a reclassified one keeps its
  // title, which the fallback below matches), never for a distinct omitted proposal.
  const keptAt = new Map();
  for (const item of findings) {
    const key = `${item.location?.path}\n${item.location?.section ?? ''}\n${normalizeQuote(item.quote ?? '')}`;
    keptAt.set(key, [...(keptAt.get(key) ?? []), item]);
  }
  const accounted = item => (keptAt.get(`${item.location.path}\n${item.location.section ?? ''}\n${normalizeQuote(item.quote)}`) ?? [])
    .some(kept => kept.category === item.category);
  const keptTitles = new Set(findings.map(item => `${item.reviewer}\n${item.title}\n${item.location?.path}\n${item.location?.section ?? ''}`));
  // A drop names only reviewer and title, so it accounts for one proposal: two distinct
  // proposals under one title need two drops, or a kept finding for one of them.
  const drops = new Map();
  for (const item of dropped) {
    const key = `${item.reviewer}\n${item.title}`;
    drops.set(key, [...(drops.get(key) ?? []), item]);
  }
  const missing = [];
  for (const id of proposing) {
    const isKept = item => accounted(item) || keptTitles.has(`${id}\n${item.title}\n${item.location.path}\n${item.location.section ?? ''}`);
    // The same proposal written twice (same title, place, category and passage) is one.
    const proposals = new Map(raw.get(id).findings.map(item => [
      JSON.stringify([item.title, item.location.path, item.location.section ?? '', item.category, normalizeQuote(item.quote)]), { item, kept: isKept(item) },
    ]));
    // Those no kept finding covers take the drops first, whatever their order in raw/.
    for (const { item, kept: covered } of [...proposals.values()].sort((x, y) => x.kept - y.kept)) {
      const drop = drops.get(`${id}\n${item.title}`)?.shift();
      if (drop) { drop.severity = item.severity; drop.category = item.category; } else if (!covered) missing.push(`${id}: ${item.title}`);
    }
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
