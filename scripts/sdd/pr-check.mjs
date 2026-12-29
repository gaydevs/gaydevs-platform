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

main(() => {
  const [number] = process.argv.slice(2);
  const pr = readPullRequest(number);
  const files = listPullRequestFiles(number);
  // The files endpoint stops at 3000 entries; a foreign spec past that limit would go unseen.
  if (files.length < pr.changed_files) throw new Error(`Lista de arquivos do PR incompleta (${files.length} de ${pr.changed_files}): não dá para verificar empilhamento. Divida o PR.`);
  const { context, requiresSpec, specId } = validatePrContract(pr, { files });
  const foreign = foreignSpecFolders(files.filter(file => file.status !== 'removed').map(file => file.filename), context.issue.number);
  if (foreign.length) {
    const entries = api(`repos/${config.repository}/contents/specs?ref=${config.baseBranch}`);
    assertNotStacked(foreign, entries.filter(entry => entry.type === 'dir').map(entry => entry.name));
  }
  const spec = requiresSpec ? ` Spec: ${specId}.` : '';
  console.log(`PR #${number}: contrato SDD válido para Issue #${context.issue.number}.${spec}`);
});
