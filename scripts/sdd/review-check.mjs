// Deterministic check, without AI, of which /sdd-review reviews the current spec
// needs before a point of the flow. Exit code 2 means something blocks.
import { main } from './core.mjs';
import { checkpoints, evaluateStages, loadRecords, riskReduced, unmarkedNewSpec, withBypass } from './review-core.mjs';
import { branchBypass, currentScopes, highestRisk, markerRemoved, registryErrors, reviewTarget, specNewAtBase, uncoveredTaskChanges } from './review-scope.mjs';

function parseArguments(args) {
  const options = { stage: 'pr', json: false };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--json') options.json = true;
    else if (args[i] === '--stage') options.stage = args[++i];
    else throw new Error(`Opção desconhecida: ${args[i]}`);
  }
  if (!checkpoints.includes(options.stage) || options.stage === 'merge') {
    throw new Error(`Etapa desconhecida: ${options.stage}. Use plan, tasks, implement ou pr.`);
  }
  return options;
}

function report(result, options) {
  if (options.json) return console.log(JSON.stringify(result, null, 2));
  if (result.exempt) return console.log(`Spec ${result.spec} sem a marcação SDD review: v1: isenta das regras do /sdd-review.`);
  const lines = [`Spec ${result.spec} · Risk: ${result.risk} · antes de: ${result.stage}`];
  for (const [stage, status] of Object.entries(result.stages)) lines.push(`${stage}: ${status}`);
  if (result.warnings.length) lines.push('Avisos:', ...result.warnings.map(item => `- ${item}`));
  if (result.blocking.length) lines.push('Bloqueios (rode /sdd-review na etapa ou peça a dispensa de um gdev; --waive all dispensa tudo):', ...result.blocking.map(item => `- ${item}`));
  else lines.push('Nenhum bloqueio.');
  console.log(lines.join('\n'));
}

function evaluate(target, { records, errors }, options) {
  if (!target.marked) {
    if (!markerRemoved(target) && !specNewAtBase(target)) return { exempt: true, spec: target.id };
    if (!markerRemoved(target)) return { exempt: false, spec: target.id, risk: 'high', stage: options.stage, stages: {}, warnings: [], blocking: [unmarkedNewSpec] };
    return { exempt: false, spec: target.id, risk: 'high', stage: options.stage, stages: {}, warnings: [], blocking: ['spec: a marcação SDD review: v1 foi removida do spec.md'] };
  }

  const { risk } = target;
  const highest = highestRisk(target);
  const current = currentScopes(target);
  const result = evaluateStages({ records, risk, current, until: options.stage, errors: [...errors, ...registryErrors(target)] });
  // Task reviews only warn, and only for code the branch changed after the last one.
  if (risk !== 'low' && options.stage === 'pr' && uncoveredTaskChanges(records)) {
    result.warnings.push('task: alterações sem revisão de task desde a última revisão de task');
  }
  if (riskReduced(highest, risk)) {
    const scope = `${highest}->${risk}`;
    const waived = records.some(record => record.schema === 'sdd-review/waiver@1' && record.stage === 'risk' && record.kind === 'risk-reduction' && record.coversScope === scope);
    if (!waived) result.blocking.push(`risk: redução de ${highest} para ${risk} sem decisão de gdev`);
  }
  return { exempt: false, spec: target.id, risk, highestRisk: highest, stage: options.stage, current, ...result };
}

main(() => {
  const options = parseArguments(process.argv.slice(2));
  const target = reviewTarget();
  const registry = loadRecords(target.reviews);
  const result = withBypass(evaluate(target, registry, options), branchBypass(target, registry.records));
  report(result, options);
  if (result.blocking?.length) process.exitCode = 2;
});
