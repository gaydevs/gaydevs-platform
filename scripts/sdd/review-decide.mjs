// Records decisions on /sdd-review findings and gdev waivers of reviews.
// The agent may dismiss low and medium findings outside security. High or security
// findings, accepted risk and waivers are gdev decisions, recorded only with
// --gdev LOGIN --human-approved given on explicit human instruction.
import path from 'node:path';
import { main } from './core.mjs';
import { currentPullRequestScope } from './review-github.mjs';
import { blocksAsHuman, deriveFindings, loadRecords, riskReduced, writeRecord } from './review-core.mjs';
import { assertCommitted, currentScopes, headCommit, initialRisk, repoPath, reviewTarget } from './review-scope.mjs';

const valued = ['--fingerprint', '--outcome', '--reason', '--gdev', '--waive', '--kind', '--pr'];
function parseArguments(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    if (flag === '--human-approved') { options.humanApproved = true; continue; }
    if (!valued.includes(flag)) throw new Error(`Opção desconhecida: ${flag}`);
    if (Object.hasOwn(options, flag)) throw new Error(`Opção repetida: ${flag}`);
    const value = args[++i];
    if (!value || value.startsWith('--')) throw new Error(`Informe um valor para ${flag}.`);
    options[flag] = value;
  }
  if (Boolean(options['--fingerprint']) === Boolean(options['--waive'])) throw new Error('Use --fingerprint FP[,FP] --outcome ... ou --waive ETAPA --kind ....');
  if (!options['--reason']?.trim()) throw new Error('A justificativa (--reason) é obrigatória.');
  if (options.humanApproved && !options['--gdev']) throw new Error('--human-approved exige --gdev LOGIN.');
  if (options['--gdev'] && !options.humanApproved) throw new Error('Decisão de gdev exige --human-approved, dado só por instrução humana explícita.');
  return options;
}

const scopeHash = scope => scope.contentHash ?? scope.diffHash ?? scope.patchHash;

function decide(options, target, records) {
  const outcome = options['--outcome'];
  if (!['dismissed', 'accepted-risk', 'reopen'].includes(outcome)) throw new Error('--outcome deve ser dismissed, accepted-risk ou reopen.');
  const gdev = options['--gdev'];
  const { findings } = deriveFindings(records);
  const ids = [...new Set(options['--fingerprint'].split(',').map(item => item.trim()).filter(Boolean))];
  for (const id of ids) {
    const entry = findings.get(id);
    if (!entry) throw new Error(`Impressão digital desconhecida: ${id}.`);
    if (outcome === 'reopen' && entry.state === 'open') throw new Error(`${id} já está aberto.`);
    if (outcome !== 'reopen' && entry.state !== 'open') throw new Error(`${id} não está aberto (${entry.state}).`);
    if (!gdev && outcome === 'accepted-risk') throw new Error('Aceitar o risco é decisão de gdev: use --gdev LOGIN --human-approved.');
    if (!gdev && outcome === 'dismissed' && blocksAsHuman(entry.finding)) {
      throw new Error(`${id} é ${entry.finding.severity}/${entry.finding.category}: só um gdev decide (--gdev LOGIN --human-approved).`);
    }
  }
  return {
    schema: 'sdd-review/decision@1', createdAt: new Date().toISOString(), fingerprints: ids, outcome,
    actor: gdev ? 'gdev' : 'agent', ...(gdev && { gdev, humanApproved: true }), reason: options['--reason'].trim(),
  };
}

function waive(options, target, records) {
  if (!options['--gdev']) throw new Error('Dispensa de revisão é decisão de gdev: use --gdev LOGIN --human-approved.');
  const stage = options['--waive'];
  const kind = options['--kind'];
  let coversScope;
  if (stage === 'risk') {
    if (kind !== 'risk-reduction') throw new Error('A etapa risk só aceita --kind risk-reduction.');
    const initial = initialRisk(target);
    if (!riskReduced(initial, target.risk)) throw new Error(`O risco não foi reduzido na branch (inicial ${initial}, atual ${target.risk}).`);
    coversScope = `${initial}->${target.risk}`;
  } else {
    if (!['spec', 'plan', 'tasks', 'branch', 'pr'].includes(stage)) throw new Error(`Dispensa disponível para spec, plan, tasks, branch, pr e risk, não para ${stage}.`);
    if (stage === 'pr' && !options['--pr']) throw new Error('A dispensa de pr precisa do número do PR: --pr N.');
    if (stage !== 'pr' && options['--pr']) throw new Error('--pr só vale com --waive pr.');
    if (!['missing', 'stale'].includes(kind)) throw new Error('--kind deve ser missing ou stale (risk-reduction é só para --waive risk).');
    // The branch scope is a diff of commits: the waiver records the commit it was given at (headCommit),
    // and the PR check refuses it if code changed after that commit.
    if (stage === 'branch') assertCommitted();
    // The PR scope is the patch hash the PR check computes from the API, not a local hash.
    coversScope = stage === 'pr' ? currentPullRequestScope(Number(options['--pr'])).patchHash : currentScopes(target)[stage];
    if (!coversScope) throw new Error(`${stage}.md não existe: não há o que dispensar.`);
    const latest = records.filter(record => record.schema === 'sdd-review/round@1' && record.stage === stage).at(-1);
    if (kind === 'missing' && latest) throw new Error(`Já existe revisão de ${stage}; use --kind stale se ela venceu.`);
    if (kind === 'stale' && !latest) throw new Error(`Não há revisão de ${stage} para dispensar como vencida; use --kind missing.`);
    if (kind === 'stale' && scopeHash(latest.scope) === coversScope) throw new Error(`A revisão de ${stage} está atual: não há o que dispensar.`);
  }
  return {
    schema: 'sdd-review/waiver@1', createdAt: new Date().toISOString(), stage, kind, coversScope,
    ...(stage === 'branch' && { headCommit: headCommit() }),
    gdev: options['--gdev'], humanApproved: true, reason: options['--reason'].trim(),
  };
}

main(() => {
  const options = parseArguments(process.argv.slice(2));
  const target = reviewTarget();
  const { records } = loadRecords(target.reviews);
  const body = options['--waive'] ? waive(options, target, records) : decide(options, target, records);
  const { name } = writeRecord(target.reviews, ({ sequence }) => ({ ...body, sequence }));
  console.log(`Registro gravado: ${repoPath(path.join(target.reviews, name))}`);
});
