import { appendFileSync } from 'node:fs';
import {
  api,
  assertNotStacked,
  config,
  foreignSpecFolders,
  listPullRequestFiles,
  main,
  readPullRequest,
  validatePrContract,
} from './core.mjs';
import { otherSpecIds, remoteReviewCheck } from './review-remote.mjs';

// Text from the PR stays on its own line: a line that starts with "::" is a command to Actions.
const line = text => String(text).replace(/[\r\n]+/g, ' ');
// Whoever approves the PR reads the checks, not their logs: the bypass goes to an annotation
// and to the summary of the job.
function announceBypass(review) {
  const text = line(`/sdd-review dispensado por ${review.bypass.gdev} neste PR (registro ${String(review.bypass.sequence).padStart(3, '0')}): ${review.bypass.reason}`);
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::warning title=/sdd-review dispensado::${text.replaceAll('%', '%25')}`);
  else console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const plain = value => line(value).replace(/[<>&[\]`*_@|\\]/g, char => `&#${char.charCodeAt(0)};`);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`## ⚠️ ${plain(text)}`, '', 'O que foi dispensado:', ...review.warnings.filter(item => item.startsWith('dispensado: ')).map(item => `- ${plain(item.slice(12))}`), ''].join('\n'));
  }
}

main(() => {
  const [number] = process.argv.slice(2);
  const pr = readPullRequest(number);
  const files = listPullRequestFiles(number);
  // The files endpoint stops at 3000 entries; a foreign spec past that limit would go unseen.
  if (files.length < pr.changed_files) throw new Error(`Lista de arquivos do PR incompleta (${files.length} de ${pr.changed_files}): não dá para verificar empilhamento. Divida o PR.`);
  const { context, requiresSpec, specId } = validatePrContract(pr, { files });
  const foreign = foreignSpecFolders(files.filter(file => file.status !== 'removed').map(file => file.filename), context.issue.number);
  if (foreign.length) {
    // The base commit of the PR, as the review reads it: both see the same specs, and a mother
    // spec merged after it counts once the PR is updated with develop.
    const entries = api(`repos/${config.repository}/contents/specs?ref=${encodeURIComponent(pr.base.sha)}`);
    assertNotStacked(foreign, entries.filter(entry => entry.type === 'dir').map(entry => entry.name));
  }
  const spec = requiresSpec ? ` Spec: ${specId}.` : '';
  console.log(`PR #${number}: contrato SDD válido para Issue #${context.issue.number}.${spec}`);
  // A marked spec the PR carries by its branch or its files is checked too, whatever Issue
  // the body cites.
  const others = otherSpecIds(pr, files, requiresSpec ? specId : undefined);
  // A merged spec the PR only edits needs no new review, but its marker, Risk and records
  // must stay as they are.
  for (const id of others.merged) {
    const merged = remoteReviewCheck(pr, number, id, { integrityOnly: true });
    if (merged.exempt) continue;
    // The gdev's bypass of the whole PR (--waive all, recorded in the PR's own spec before
    // the PR) also releases these blocks; it is announced like any bypass.
    if (merged.blocking.length && !merged.bypass && requiresSpec) {
      const own = remoteReviewCheck(pr, number, specId);
      if (own.bypass) {
        announceBypass({ ...own, warnings: merged.blocking.map(item => `dispensado: ${item}`) });
        continue;
      }
    }
    if (merged.blocking.length) {
      throw new Error(`O PR altera a spec ${id}, já mergeada e com SDD review, de um jeito que só o trabalho dela pode fazer:\n${merged.blocking.map(item => `- ${line(item)}`).join('\n')}\nDesfaça essas mudanças ou peça a dispensa de um gdev.`);
    }
    if (merged.bypass) announceBypass(merged);
  }
  for (const id of others) {
    const other = remoteReviewCheck(pr, number, id);
    if (other.exempt) continue;
    if (other.blocking.length) {
      throw new Error(`O PR também traz a spec ${id}, que tem SDD review (pela branch ou pelos arquivos), e o /sdd-review dela bloqueia (Risk: ${other.risk}):\n${other.blocking.map(item => `- ${line(item)}`).join('\n')}\nCite a Issue dessa spec no PR, rode /sdd-review nela ou peça a dispensa de um gdev.`);
    }
    if (other.bypass) announceBypass(other);
  }
  if (!requiresSpec) return;
  // Marked specs also need their /sdd-review reviews, read from the PR head.
  const review = remoteReviewCheck(pr, number, specId);
  if (review.exempt) return console.log(`Spec ${specId} sem a marcação SDD review: v1: isenta das regras do /sdd-review.`);
  for (const warning of review.warnings) console.log(`Aviso: ${line(warning)}`);
  if (review.blocking.length) {
    throw new Error(`O /sdd-review bloqueia o PR (Risk: ${review.risk}):\n${review.blocking.map(item => `- ${line(item)}`).join('\n')}\nRode /sdd-review nas etapas indicadas ou peça a dispensa de um gdev (review-decide --waive ETAPA, ou --waive all para todas).`);
  }
  if (review.bypass) return announceBypass(review);
  console.log(`/sdd-review em dia (Risk: ${review.risk}).`);
});
