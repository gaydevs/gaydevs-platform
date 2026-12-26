import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  api,
  config,
  currentSddBranch,
  git,
  localSpecDirectory,
  originRequirement,
  localSpecExists,
  root,
  main,
  publishedBranch,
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
  if (!publishedBranch(branch)) throw new Error(`A branch ${branch} ainda não está publicada em origin.`);

  let base = config.baseBranch;
  if (hasSpec) {
    const directory = localSpecDirectory(issueNumber);
    const file = path.join(directory, 'spec.md');
    const relative = path.relative(root, file).split(path.sep).join('/');
    try { git('fetch', 'origin', `refs/heads/${config.baseBranch}:refs/remotes/origin/${config.baseBranch}`); }
    catch { throw new Error(`Não foi possível atualizar origin/${config.baseBranch} para decidir se a spec é nova.`); }
    let isNew = false;
    try { git('cat-file', '-e', `origin/${config.baseBranch}:${relative}`); } catch { isNew = true; }
    base = originRequirement(readFileSync(file, 'utf8'), { required: isNew }) || base;
    if (base !== config.baseBranch && !publishedBranch(base)) {
      throw new Error(`A origem ${base} não está publicada em origin (talvez já tenha entrado na ${config.baseBranch} e sido apagada). Corrija a linha Origem: da spec antes de abrir o PR.`);
    }
  }

  const pull = api(`repos/${config.repository}/pulls`, {
    method: 'POST',
    body: {
      title: options['--title'] || context.issue.title,
      head: branch,
      base,
      body,
    },
  });
  if (!pull?.number || !pull.html_url) throw new Error('GitHub não retornou os dados esperados para o PR criado.');
  console.log(`PR #${pull.number} criado: ${pull.html_url}`);
});
