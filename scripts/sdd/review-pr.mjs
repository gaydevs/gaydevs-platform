// Publishes a recorded /sdd-review --pr round to the pull request: a COMMENT review with
// the new findings, replies that close the threads of fixed or dismissed low and medium
// findings, and the single summary comment. It never approves, requests changes, merges
// or closes, and it writes nothing to a PR that is no longer open.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { main } from './core.mjs';
import { blocksAsHuman, deriveFindings, isBlocking, loadRecords, validateRecord } from './review-core.mjs';
import {
  dataMarker, editComment, findingMarker, place, postComment, postReview, prFiles, readMarked, readPr, replyToThread,
  resolveThread, summaryMarker,
} from './review-github.mjs';
import { reviewTarget } from './review-scope.mjs';

function parseArguments(args) {
  if (args.length !== 2 || args[0] !== '--run' || !args[1]) throw new Error('Use: review-pr.mjs --run DIR');
  return { run: path.resolve(args[1]) };
}
function readJson(file, label) {
  if (!existsSync(file)) throw new Error(`${label} não encontrado: ${file}`);
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (error) { throw new Error(`${label} não é JSON válido: ${error.message}`); }
}

// Model output and records are data: they must not be able to write a marker or break
// out of the comment.
function stripMarkers(text) {
  let previous;
  let current = String(text);
  do { previous = current; current = current.replace(/<!--|-->/g, ''); } while (current !== previous);
  return current;
}
const safe = text => stripMarkers(text).replace(/[ \t]+/g, ' ').trim();
const pad = sequence => String(sequence).padStart(3, '0');
const sentence = finding => `${finding.severity}/${finding.category} · ${isBlocking(finding) ? 'bloqueante' : 'informativo'}`;

function findingBody(finding) {
  return [
    `**${sentence(finding)}** — ${safe(finding.title)}`,
    '',
    safe(finding.evidence),
    ...(finding.suggestion ? ['', `**Sugestão:** ${safe(finding.suggestion)}`] : []),
    '',
    '_Gerado pelo `/sdd-review`. Não aprova nem pede mudanças._',
    findingMarker(finding.fingerprint),
    dataMarker(finding),
  ].join('\n');
}
const where = location => location.startLine ? `${safe(location.path)}:${location.startLine}${location.endLine !== location.startLine ? `-${location.endLine}` : ''}` : `${safe(location.path)}${location.section ? ` (${safe(location.section)})` : ''}`;

main(() => {
  const { run } = parseArguments(process.argv.slice(2));
  const manifest = readJson(path.join(run, 'manifest.json'), 'manifest.json');
  if (manifest.version !== 1 || manifest.mode !== 'pr') throw new Error('A rodada não é de --pr.');
  const recorded = readJson(path.join(run, 'record.json'), 'record.json (rode review-record antes)');
  validateRecord({ ...recorded, sequence: recorded.sequence ?? 1 }, 'record.json');
  const number = manifest.scope.number;

  const pr = readPr(number);
  if (pr.state !== 'open' || pr.merged) {
    console.log(`O PR #${number} está fechado ou mergeado: nada foi publicado.`);
    return;
  }
  if (pr.head.sha !== manifest.scope.headSha) throw new Error(`O PR recebeu commits depois do contexto (${manifest.scope.headSha} → ${pr.head.sha}). Rode review-context e review-record de novo.`);

  const files = prFiles(number);
  const marked = readMarked(number);
  const target = manifest.record ? reviewTarget({ required: true }) : null;
  const { records } = target ? loadRecords(target.reviews) : { records: [] };
  const derived = deriveFindings(records).findings;

  // 1. New findings: a comment on the line, on the file, or an item of the summary.
  const fresh = recorded.findings.filter(finding => !marked.found.has(finding.fingerprint));
  const comments = [];
  const summaryItems = new Map();
  for (const [id, item] of marked.found) if (item.kind === 'summary' && item.finding) summaryItems.set(id, { ...item.finding, fingerprint: id });
  for (const finding of fresh) {
    const spot = place(finding, files);
    if (spot.kind === 'summary') { summaryItems.set(finding.fingerprint, finding); continue; }
    comments.push(spot.kind === 'line'
      ? { path: spot.path, line: spot.line, side: 'RIGHT', ...(spot.startLine && { start_line: spot.startLine, start_side: 'RIGHT' }), body: findingBody(finding) }
      : { path: spot.path, subject_type: 'file', body: findingBody(finding) });
  }
  if (comments.length) {
    postReview(number, { commitId: manifest.scope.headSha, body: `Revisão do \`/sdd-review\`: ${comments.length} ${comments.length === 1 ? 'comentário' : 'comentários'}.`, comments });
  }

  // 2. Threads of low and medium findings the registry shows as fixed or dismissed by the
  // agent. A high or security finding is never resolved here: only a gdev does that.
  const decisions = records.filter(record => record.schema === 'sdd-review/decision@1');
  const resolved = [];
  for (const [id, item] of marked.found) {
    const entry = derived.get(id);
    if (!item.thread || item.resolved || !entry || blocksAsHuman(entry.finding)) continue;
    let reply;
    if (entry.state === 'fixed') {
      const round = records.filter(record => record.schema === 'sdd-review/round@1' && record.verifications.some(v => v.fingerprint === id && v.result === 'fixed')).at(-1);
      reply = `Corrigido: a rodada ${pad(round.sequence)} do \`/sdd-review\` confirmou que o problema não existe mais.`;
    } else if (entry.state === 'dismissed-by-agent') {
      const decision = decisions.filter(record => record.actor === 'agent' && record.outcome === 'dismissed' && record.fingerprints.includes(id)).at(-1);
      reply = `Recusado pelo agente (${pad(decision.sequence)}): ${safe(decision.reason)}`;
    } else continue;
    // Resolve first: if the reply then fails, the next run does not answer twice.
    resolveThread(item.thread);
    replyToThread(item.thread, reply);
    resolved.push(id);
  }

  // 3. The single summary comment, created or edited in place.
  const open = target
    ? [...derived.values()].filter(entry => entry.state === 'open').map(entry => entry.finding)
    : [...marked.found.values()].filter(item => item.finding && !item.resolved).map(item => ({ ...item.finding, fingerprint: item.fingerprint }))
      .concat(fresh.filter(finding => !marked.found.has(finding.fingerprint)));
  const kept = [...summaryItems.values()].filter(finding => !target || derived.get(finding.fingerprint)?.state === 'open' || !derived.has(finding.fingerprint));
  const gdev = records.filter(record => (record.schema === 'sdd-review/decision@1' && record.actor === 'gdev') || record.schema === 'sdd-review/waiver@1');
  const body = [
    summaryMarker({ headSha: manifest.scope.headSha, patchHash: manifest.scope.patchHash }),
    '## Revisão do `/sdd-review`',
    '',
    `Último commit revisado: \`${manifest.scope.headSha}\` · patch \`${manifest.scope.patchHash.slice(0, 12)}\` · ${manifest.scope.incrementalFrom ? `incremental desde \`${manifest.scope.incrementalFrom}\`` : 'PR inteiro'}.`,
    `Risco ${manifest.risk} · independência ${recorded.independence}${manifest.record ? '' : ' · rodada não versionada (fora da branch do PR)'}.`,
    ...(manifest.bootstrap ? ['', '> **bootstrap:** os prompts dos revisores ainda não existem em `develop`; esta rodada usou os da branch.'] : []),
    ...(manifest.touchesReviewer ? ['', '> **touchesReviewer:** o PR altera o próprio `/sdd-review`. Os prompts usados vêm de `develop`.'] : []),
    '',
    `### Achados abertos (${open.length})`,
    ...(open.length ? open.map(finding => `- \`${finding.fingerprint}\` **${sentence(finding)}** — ${safe(finding.title)} (${where(finding.location)})`) : ['Nenhum.']),
    '',
    ...(kept.length ? ['### Fora do diff do PR (sem thread)', ...kept.flatMap(finding => [`- \`${finding.fingerprint}\` **${sentence(finding)}** — ${safe(finding.title)} (${where(finding.location)})`, `  ${findingMarker(finding.fingerprint)} ${dataMarker(finding)}`]), ''] : []),
    '### Decisões de gdev e dispensas',
    ...(gdev.length ? gdev.map(record => record.schema === 'sdd-review/waiver@1'
      ? `- ${pad(record.sequence)} dispensa de \`${record.stage}\` (${record.kind}) por ${safe(record.gdev)}: ${safe(record.reason)}`
      : `- ${pad(record.sequence)} \`${record.outcome}\` por ${safe(record.gdev)} em ${record.fingerprints.map(id => `\`${id}\``).join(', ')}: ${safe(record.reason)}`) : ['Nenhuma.']),
    '',
    '_Este comentário é editado a cada rodada. O `/sdd-review` nunca aprova, pede mudanças, faz merge nem fecha o PR._',
  ].join('\n');
  let summary = 'resumo já estava atualizado';
  if (!marked.summary) { postComment(number, body); summary = 'resumo criado'; }
  else if (marked.summary.body !== body) { editComment(marked.summary.id, body); summary = 'resumo editado'; }

  console.log([
    `PR #${number}: ${comments.length} ${comments.length === 1 ? 'comentário publicado' : 'comentários publicados'} (${comments.filter(item => item.subject_type !== 'file').length} em linha, ${comments.filter(item => item.subject_type === 'file').length} em arquivo), ${fresh.length - comments.length} no resumo, ${resolved.length} ${resolved.length === 1 ? 'thread resolvida' : 'threads resolvidas'}; ${summary}.`,
  ].join('\n'));
});
