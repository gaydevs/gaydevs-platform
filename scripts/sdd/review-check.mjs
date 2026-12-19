// Deterministic check, without AI, of which /sdd-review reviews the current spec
// needs before a point of the flow. Exit code 2 means something blocks.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { config, currentSddBranch, git, localSpecDirectory, main, root, specIdForIssue, specMarker, specRisk } from './core.mjs';
import { branchDiffHash, checkpoints, documentHash, evaluateStages, loadRecords, riskReduced } from './review-core.mjs';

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

// The risk recorded when the marked spec first appeared on the branch history.
function initialRisk(relativeSpec, fallback) {
  const commits = git('log', '--reverse', '--format=%H', '--', relativeSpec).split('\n').filter(Boolean);
  for (const commit of commits) {
    const text = git('cat-file', '-p', `${commit}:${relativeSpec}`);
    if (specMarker(text)) return specRisk(text);
  }
  return fallback;
}

function report(result, options) {
  if (options.json) return console.log(JSON.stringify(result, null, 2));
  if (result.exempt) return console.log(`Spec ${result.spec} sem a marcação SDD review: v1: isenta das regras do /sdd-review.`);
  const lines = [`Spec ${result.spec} · Risk: ${result.risk} · antes de: ${result.stage}`];
  for (const [stage, status] of Object.entries(result.stages)) lines.push(`${stage}: ${status}`);
  if (result.warnings.length) lines.push('Avisos:', ...result.warnings.map(item => `- ${item}`));
  if (result.blocking.length) lines.push('Bloqueios (rode /sdd-review na etapa ou peça a dispensa de um gdev):', ...result.blocking.map(item => `- ${item}`));
  else lines.push('Nenhum bloqueio.');
  console.log(lines.join('\n'));
}

main(() => {
  const options = parseArguments(process.argv.slice(2));
  const { issueNumber } = currentSddBranch();
  const id = specIdForIssue(issueNumber);
  const directory = localSpecDirectory(issueNumber);
  if (!directory) throw new Error(`Spec ${id} não encontrada.`);
  const specText = readFileSync(path.join(directory, 'spec.md'), 'utf8');
  if (!specMarker(specText)) return report({ exempt: true, spec: id }, options);

  const risk = specRisk(specText);
  const relativeSpec = path.relative(root, path.join(directory, 'spec.md')).replaceAll('\\', '/');
  const startRisk = initialRisk(relativeSpec, risk);
  const current = {};
  for (const artifact of ['spec', 'plan', 'tasks']) {
    const file = path.join(directory, `${artifact}.md`);
    if (existsSync(file)) current[artifact] = documentHash(readFileSync(file, 'utf8'));
  }
  current.branch = branchDiffHash(git, `origin/${config.baseBranch}`);

  const { records, errors } = loadRecords(path.join(directory, 'reviews'));
  const result = evaluateStages({ records, risk, current, until: options.stage, errors });
  if (riskReduced(startRisk, risk)) {
    const scope = `${startRisk}->${risk}`;
    const waived = records.some(record => record.schema === 'sdd-review/waiver@1' && record.stage === 'risk' && record.kind === 'risk-reduction' && record.coversScope === scope);
    if (!waived) result.blocking.push(`risk: redução de ${startRisk} para ${risk} sem decisão de gdev`);
  }
  report({ exempt: false, spec: id, risk, initialRisk: startRisk, stage: options.stage, current, ...result }, options);
  if (result.blocking.length) process.exitCode = 2;
});
