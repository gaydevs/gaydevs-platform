import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  api,
  assertNotStacked,
  root,
  config,
  currentSddBranch,
  foreignSpecFolders,
  git,
  localSpecDirectory,
  localSpecExists,
  main,
  publishedBranchTip,
  readIssue,
  sddIdentity,
  specIdForIssue,
  parsePrContract,
} from './core.mjs';

function parseArguments(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    if (!['--title', '--body'].includes(flag)) throw new Error(`Opção desconhecida: ${flag}`);
    if (Object.hasOwn(options, flag)) throw new Error(`Opção repetida: ${flag}`);
    const value = args[++i];
    if (!value || value.startsWith('--')) throw new Error(`Informe um valor para ${flag}.`);
    options[flag] = value;
  }
  return options;
}

main(() => {
  const options = parseArguments(process.argv.slice(2));
  const { branch, prefix, issueNumber } = currentSddBranch();
  const context = readIssue(issueNumber);
  const identity = sddIdentity(context.issue);
  if (identity.branch.split('/')[0] !== prefix) {
    throw new Error(`Prefixo ${prefix} não corresponde ao tipo ${identity.type} da Issue #${issueNumber}.`);
  }

  const hasSpec = localSpecExists(issueNumber);
  if (identity.type === 'Feature' && !hasSpec) {
    throw new Error(`Feature #${issueNumber} exige uma spec specs/${specIdForIssue(issueNumber)}-*/spec.md.`);
  }
  const specId = hasSpec ? specIdForIssue(issueNumber) : undefined;
  const references = [specId && `Spec: ${specId}`, `Refs #${issueNumber}`].filter(Boolean).join('\n');
  const additionalBody = options['--body'];
  const body = additionalBody === undefined ? references : `${additionalBody}\n\n${references}`;
  const contract = parsePrContract(body);
  if (contract.issueNumber !== issueNumber || contract.specId !== specId) {
    throw new Error('O texto adicional conflita com as referências SDD obrigatórias.');
  }
  // Marked specs need their /sdd-review reviews before a PR exists; unmarked ones are exempt.
  if (hasSpec) {
    const check = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'review-check.mjs'), '--stage', 'pr'], { encoding: 'utf8' });
    if (check.error) throw check.error;
    if (check.status === 2) throw new Error(`PR não criado: o /sdd-review exige revisões antes do PR.\n${check.stdout.trim()}\nRode /sdd-review nas etapas indicadas ou peça a dispensa de um gdev (review-decide --waive ETAPA, ou --waive all para todas).`);
    if (check.status !== 0) throw new Error(`review-check falhou: ${(check.stderr || check.stdout).trim()}`);
    // Warnings (task without review, informative findings) do not block the PR, but they are shown.
    if (check.stdout.trim()) console.log(check.stdout.trim());
  }
  const tip = publishedBranchTip(branch);
  if (!tip) throw new Error(`A branch ${branch} ainda não está publicada em origin.`);
  // The check above read the working tree: the PR must carry what it read.
  if (hasSpec) {
    // git runs at the repository root, so the pathspec is relative to it, wherever this runs from.
    const pending = git('status', '--porcelain', '--', `:(literal)${path.relative(root, localSpecDirectory(issueNumber)).split(path.sep).join('/')}`);
    if (pending) throw new Error(`PR não criado: a spec tem alterações não commitadas (registros de revisão incluídos). Faça commit e push antes.\n${pending}`);
    if (git('rev-parse', 'HEAD') !== tip) throw new Error(`PR não criado: o HEAD local não é o commit publicado de ${branch}. Faça push (ou atualize a branch) antes, para o PR levar as revisões conferidas.`);
  }

  // The PR head is the published tip, which may differ from the local HEAD.
  git('fetch', 'origin', config.baseBranch, branch);
  const base = `origin/${config.baseBranch}`;
  const changed = git('diff', '--name-only', '--no-renames', '--diff-filter=d', '-z', `${base}...${tip}`).split('\0');
  const foreign = foreignSpecFolders(changed, issueNumber);
  if (foreign.length) {
    const baseFolders = git('ls-tree', '-d', '--name-only', '-z', base, 'specs/').split('\0').map(name => name.replace(/^specs\//, ''));
    assertNotStacked(foreign, baseFolders);
  }

  const pull = api(`repos/${config.repository}/pulls`, {
    method: 'POST',
    body: {
      title: options['--title'] || context.issue.title,
      head: branch,
      base: config.baseBranch,
      body,
    },
  });
  if (!pull?.number || !pull.html_url) throw new Error('GitHub não retornou os dados esperados para o PR criado.');
  console.log(`PR #${pull.number} criado: ${pull.html_url}`);
});
