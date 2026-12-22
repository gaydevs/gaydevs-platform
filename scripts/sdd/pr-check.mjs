import { listPullRequestFiles, main, readPullRequest, validatePrContract } from './core.mjs';
import { remoteReviewCheck } from './review-remote.mjs';

main(() => {
  const [number] = process.argv.slice(2);
  const pr = readPullRequest(number);
  const files = listPullRequestFiles(number);
  const { context, requiresSpec, specId } = validatePrContract(pr, { files });
  const spec = requiresSpec ? ` Spec: ${specId}.` : '';
  console.log(`PR #${number}: contrato SDD válido para Issue #${context.issue.number}.${spec}`);
  if (!requiresSpec) return;
  // Marked specs also need their /sdd-review reviews, read from the PR head.
  const review = remoteReviewCheck(pr, number, specId);
  if (review.exempt) return console.log(`Spec ${specId} sem a marcação SDD review: v1: isenta das regras do /sdd-review.`);
  for (const warning of review.warnings) console.log(`Aviso: ${warning}`);
  if (review.blocking.length) {
    throw new Error(`O /sdd-review bloqueia o PR (Risk: ${review.risk}):\n${review.blocking.map(item => `- ${item}`).join('\n')}\nRode /sdd-review nas etapas indicadas ou peça a dispensa de um gdev (review-decide --waive ETAPA, ou --waive all para todas).`);
  }
  if (review.bypass) return console.log(`/sdd-review dispensado por ${review.bypass.gdev} neste PR.`);
  console.log(`/sdd-review em dia (Risk: ${review.risk}).`);
});
