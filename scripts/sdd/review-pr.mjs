// Publishes a recorded /sdd-review --pr round to the pull request: a COMMENT review with
// the new findings, replies that close the threads of fixed or dismissed low and medium
// findings, and the single summary comment. It never approves, requests changes, merges
// or closes, and it writes nothing to a PR that is no longer open.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { main } from './core.mjs';
import { blocksAsHuman, deriveFindings, isBlocking, isUnregistered, loadRecords, supersedes, validateRecord } from './review-core.mjs';
import {
  patchHash, dataMarker, editComment, findingMarker, place, postComment, postFileComment, postReview, prFiles, readMarked, readPr, replyToThread,
  reportedMarker, resolveThread, summaryMarker,
} from './review-github.mjs';
import { remoteRecords } from './review-remote.mjs';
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
// Text a model wrote from untrusted material is published with the gdev's credential:
// mentions are broken (no notification), and images and links lose their target.
function withoutLinks(text) {
  let out = '';
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf('[', at);
    if (open < 0) break;
    const close = text.indexOf('](', open);
    if (close < 0) break; // no link starts after this point
    const end = text.indexOf(')', close);
    if (end < 0) break; // and none can close
    const label = text.slice(open + 1, close);
    if (label.includes(']') || label.includes('[')) { out += text.slice(at, open + 1); at = open + 1; continue; }
    out += text.slice(at, open).replace(/!$/, '') + label;
    at = end + 1;
  }
  return out + text.slice(at);
}
// Each step can rebuild what the other removed (`<!-[](x)-` becomes `<!--` once the link goes),
// so they alternate until neither changes the text.
function neutralize(text) {
  let current = String(text);
  for (let pass = 0; pass < 4; pass += 1) {
    const next = withoutLinks(stripMarkers(current));
    if (next === current) return current;
    current = next;
  }
  // Nesting this deep is not prose, and each pass peels one level: stop reparsing and make
  // whatever marker is left unreadable instead.
  return stripMarkers(current).replaceAll('sdd-review:', 'sdd-review\u200b:');
}
// Evidence has no length limit upstream: bound the work, since a PR comment cannot hold more anyway.
// HTML tags and link definitions are broken the same way as mentions: the text stays readable.
const safe = text => neutralize(String(text).slice(0, 8000))
  .replace(/<(?=[A-Za-z/!?])/g, '<\u200b')
  .replaceAll(']:', ']\u200b:')
  .replace(/@(?=[A-Za-z0-9_-])/g, '@\u200b')
  .replace(/[ \t]+/g, ' ').trim();
const pad = sequence => String(sequence).padStart(3, '0');
const sentence = finding => `${finding.severity}/${finding.category} · ${finding.preExisting ? 'informativo (pré-existente)' : isBlocking(finding) ? 'bloqueante' : 'informativo'}`;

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
// Marks the reply of one finding in its thread, so a run that is repeated after a failure
// does not answer twice.
const replyMarker = (id, state) => `<!-- sdd-review:reply ${id} ${state} -->`;
const where = location => location.startLine ? `${safe(location.path)}:${location.startLine}${location.endLine && location.endLine !== location.startLine ? `-${location.endLine}` : ''}` : `${safe(location.path)}${location.section ? ` (${safe(location.section)})` : ''}`;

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
  const files = prFiles(number);
  // A push of the review records alone does not change what was reviewed: a publication cut
  // short can still be finished after it.
  if (pr.head.sha !== manifest.scope.headSha && patchHash(files, pr.head.sha, pr.base.sha) !== manifest.scope.patchHash) throw new Error(`O PR recebeu commits depois do contexto (${manifest.scope.headSha} → ${pr.head.sha}). Rode review-context e review-record de novo.`);

  const marked = readMarked(number);
  // The registry whose decisions this publication uses must be the one of the recorded round:
  // the checkout's own for a versioned round (and only if it is still that spec's), the PR
  // head's for a round recorded off the PR's branch.
  const target = manifest.record ? reviewTarget({ required: true }) : null;
  if (target && target.id !== manifest.spec) throw new Error(`A rodada é da spec ${manifest.spec}, mas a branch atual é da spec ${target.id}.`);
  const { records, errors } = target ? loadRecords(target.reviews) : remoteRecords(pr, files);
  if (errors.length) throw new Error(`Corrija os registros de revisão antes de publicar:\n- ${errors.join('\n- ')}`);
  const derived = deriveFindings(records).findings;

  // 1. New findings: a comment on the line, on the file, or an item of the summary.
  // A finding another member already commented (and the registry took over) is not posted again.
  const fresh = recorded.findings.filter(finding => !marked.found.has(finding.fingerprint) && !finding.prComment);
  const comments = [];
  const fileComments = [];
  const summaryItems = new Map();
  for (const [id, item] of marked.found) if ((item.kind === 'summary' || item.reportedAt) && item.finding) summaryItems.set(id, { ...item.finding, fingerprint: id, reportedAt: item.reportedAt });
  for (const finding of fresh) {
    const spot = place(finding, files);
    if (spot.kind === 'summary') { summaryItems.set(finding.fingerprint, finding); continue; }
    if (spot.kind === 'line') comments.push({ path: spot.path, line: spot.line, side: 'RIGHT', ...(spot.startLine && { start_line: spot.startLine, start_side: 'RIGHT' }), body: findingBody(finding) });
    else fileComments.push({ path: spot.path, body: findingBody(finding) });
  }
  // A finding the registry had settled and this round saw again goes to the summary even when
  // the PR has its old comment, whose thread may be resolved. Off the branch the registry cannot
  // record it, so the summary also says up to which record this round knew.
  const before = manifest.record ? deriveFindings(records.filter(record => record.sequence < recorded.sequence)).findings : derived;
  const lastSequence = records.at(-1)?.sequence;
  for (const finding of recorded.findings) {
    const entry = before.get(finding.fingerprint);
    if (entry && supersedes(entry, finding)) summaryItems.set(finding.fingerprint, { ...finding, reportedAt: manifest.record ? undefined : lastSequence });
  }
  if (comments.length) {
    postReview(number, { commitId: manifest.scope.headSha, body: `Revisão do \`/sdd-review\`: ${comments.length} ${comments.length === 1 ? 'comentário' : 'comentários'}.`, comments });
  }
  // A comment on a whole file is not accepted inside a review: it is posted on its own.
  for (const comment of fileComments) postFileComment(number, { commitId: manifest.scope.headSha, ...comment });

  // 2. Threads of low and medium findings the registry shows as fixed or dismissed by the
  // agent. A high or security finding is never resolved here: only a gdev does that.
  const decisions = records.filter(record => record.schema === 'sdd-review/decision@1');
  const resolved = [];
  // The threads of other members' findings count too, once the registry took them over.
  for (const [id, item] of [...marked.others, ...marked.found]) {
    const entry = derived.get(id);
    // Only a versioned round answers and resolves threads: the decision is the branch owner's.
    if (!manifest.record || !item.thread || item.resolved || !entry || blocksAsHuman(entry.finding)) continue;
    let reply;
    if (entry.state === 'fixed') {
      const round = records.filter(record => record.schema === 'sdd-review/round@1' && record.verifications.some(v => v.fingerprint === id && v.result === 'fixed')).at(-1);
      reply = `Corrigido: a rodada ${pad(round.sequence)} do \`/sdd-review\` confirmou que o problema não existe mais.`;
    } else if (entry.state === 'dismissed-by-agent') {
      const decision = decisions.filter(record => record.actor === 'agent' && record.outcome === 'dismissed' && record.fingerprints.includes(id)).at(-1);
      reply = `Recusado pelo agente (${pad(decision.sequence)}): ${safe(decision.reason)}`;
    } else continue;
    // Reply first, then resolve: if one of them fails, the next run finds the thread still open
    // and finishes it. The marker (from whoever wrote the finding) says the reply is already there.
    const marker = replyMarker(id, entry.state);
    const thread = marked.threads.find(candidate => candidate.id === item.thread);
    const author = thread?.comments.nodes[0]?.author?.login;
    const replied = Boolean(author) && thread.comments.nodes.some(comment => [author, marked.me].includes(comment.author?.login) && String(comment.body).includes(marker));
    if (!replied) replyToThread(item.thread, `${reply}\n\n${marker}`);
    resolveThread(item.thread);
    resolved.push(id);
  }

  // 3. This round's summary comment: a new one, or the one of the same round updated (REQ-051).
  // Open means open in the registry, plus what the PR carries or this round found that the
  // registry does not know yet.
  const openById = new Map();
  for (const entry of derived.values()) if (entry.state === 'open') openById.set(entry.finding.fingerprint, entry.finding);
  for (const item of marked.found.values()) if (item.finding && !item.resolved && !derived.has(item.fingerprint)) openById.set(item.fingerprint, { ...item.finding, fingerprint: item.fingerprint });
  for (const finding of fresh) if (!derived.has(finding.fingerprint)) openById.set(finding.fingerprint, finding);
  const unregistered = finding => isUnregistered(derived.get(finding.fingerprint), { finding, reportedAt: finding.reportedAt });
  for (const finding of summaryItems.values()) if (derived.has(finding.fingerprint) && unregistered(finding)) openById.set(finding.fingerprint, finding);
  const open = [...openById.values()];
  const kept = [...summaryItems.values()].filter(finding => derived.get(finding.fingerprint)?.state === 'open' || unregistered(finding));
  const gdev = records.filter(record => (record.schema === 'sdd-review/decision@1' && record.actor === 'gdev') || record.schema === 'sdd-review/waiver@1');
  // An unversioned round on the commit of a versioned one carries the sequence that round closed.
  const closed = marked.summary?.patchHash === manifest.scope.patchHash ? marked.summary.sequence : undefined;
  const body = [
    summaryMarker({ headSha: manifest.scope.headSha, patchHash: manifest.scope.patchHash, sequence: manifest.record ? recorded.sequence : closed }),
    '## Revisão do `/sdd-review`',
    '',
    `Último commit revisado: \`${manifest.scope.headSha}\` · patch \`${manifest.scope.patchHash.slice(0, 12)}\` · ${manifest.scope.incrementalFrom ? `incremental desde \`${manifest.scope.incrementalFrom}\`` : 'PR inteiro'}.`,
    `Risco ${manifest.risk} · independência ${recorded.independence}${manifest.record ? '' : ' · rodada não versionada (fora da branch do PR)'}.`,
    ...(manifest.bootstrap ? ['', '> **bootstrap:** os prompts dos revisores ainda não existem em `develop`; esta rodada usou os da branch.'] : []),
    ...(manifest.touchesReviewer ? ['', '> **touchesReviewer:** o PR altera o próprio `/sdd-review`. Os prompts usados vêm de `develop`; os scripts, da branch de quem rodou.'] : []),
    '',
    `### Achados abertos (${open.length})`,
    ...(open.length ? open.map(finding => `- \`${finding.fingerprint}\` **${sentence(finding)}** — ${safe(finding.title)} (${where(finding.location)})`) : ['Nenhum.']),
    '',
    ...(kept.length ? ['### Fora do diff do PR, ou problema que voltou (sem thread aberta)', ...kept.flatMap(finding => [`- \`${finding.fingerprint}\` **${sentence(finding)}** — ${safe(finding.title)} (${where(finding.location)})`, `  ${findingMarker(finding.fingerprint)} ${dataMarker(finding)}${finding.reportedAt ? ` ${reportedMarker(finding.reportedAt)}` : ''}`]), ''] : []),
    '### Decisões de gdev e dispensas',
    ...(gdev.length ? gdev.map(record => record.schema === 'sdd-review/waiver@1'
      ? `- ${pad(record.sequence)} dispensa de ${record.stage === 'all' ? '**todas as revisões**' : `\`${record.stage}\``} (${record.kind}) por ${safe(record.gdev)}: ${safe(record.reason)}`
      : `- ${pad(record.sequence)} \`${record.outcome}\` por ${safe(record.gdev)} em ${record.fingerprints.map(id => `\`${id}\``).join(', ')}: ${safe(record.reason)}`) : ['Nenhuma.']),
    '',
    '_Cada rodada publica um comentário novo; os anteriores ficam como histórico. O `/sdd-review` nunca aprova, pede mudanças, faz merge nem fecha o PR._',
  ].join('\n');
  let summary = 'resumo já estava atualizado';
  // Each round posts its own summary (REQ-051); only the one with this round's identity (commit,
  // patch hash and sequence, of this executor) is updated, so a repeat does not post a second.
  const sameRound = marked.ownSummaries.find(item => item.headSha === manifest.scope.headSha && item.patchHash === manifest.scope.patchHash && item.sequence === (manifest.record ? recorded.sequence : closed));
  if (!sameRound) { postComment(number, body); summary = 'resumo novo publicado'; }
  else if (sameRound.body !== body) { editComment(sameRound.id, body); summary = 'resumo da rodada atualizado'; }

  console.log([
    `PR #${number}: ${comments.length + fileComments.length} ${comments.length + fileComments.length === 1 ? 'comentário publicado' : 'comentários publicados'} (${comments.length} em linha, ${fileComments.length} em arquivo), ${fresh.length - comments.length - fileComments.length} no resumo, ${resolved.length} ${resolved.length === 1 ? 'thread resolvida' : 'threads resolvidas'}; ${summary}.`,
    // A comment does not trigger the check, which would stay green until the next push.
    ...(!manifest.record && kept.some(finding => isBlocking(finding) && !finding.preExisting) ? ['Há achado bloqueante só no resumo: rode de novo o check sdd-pr-check do PR para ele bloquear o merge.'] : []),
  ].join('\n'));
});
