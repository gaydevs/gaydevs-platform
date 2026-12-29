import {
  api, assertUnblocked, closeNotPlanned, config, currentSddBranch, currentStatus, findStatus, git, identity, main, project,
  readIssue, reentryMarker, sddIdentity, setStatus, terminalStatuses,
} from './core.mjs';

// Only new changes justify another PR: merges of the base branch, empty commits and delivered content do not count.
function assertNewWork(number) {
  const { branch, issueNumber } = currentSddBranch();
  if (issueNumber !== number) throw new Error(`A branch atual pertence à Issue #${issueNumber}, não à #${number}.`);
  git('fetch', 'origin', config.baseBranch);
  const base = `origin/${config.baseBranch}`;
  const changed = git('diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`).split('\0').filter(Boolean);
  // The base may have received the same content through another branch.
  if (!changed.length || !git('diff', '--name-only', '--no-renames', base, 'HEAD', '--', ...changed.map(file => `:(literal)${file}`))) {
    throw new Error(`A branch ${branch} não tem mudanças fora da ${config.baseBranch}: faça o commit das novas mudanças antes de retomar a Issue #${number}.`);
  }
}
main(() => {
  const [number, status] = process.argv.slice(2);
  const context = readIssue(number);
  const activeStatuses = ['Backlog', 'Specifying', 'Ready', 'In Progress'];
  const notPlannedStatuses = ['Rejected', 'Canceled'];
  if (![...activeStatuses, ...notPlannedStatuses].includes(status)) throw new Error('Esta fase opera apenas Backlog, Specifying, Ready, In Progress, Rejected e Canceled.');
  if (notPlannedStatuses.includes(status)) {
    sddIdentity(context.issue, { requireOpen: false });
    if (context.issue.state === 'closed' && context.issue.state_reason !== 'not_planned') throw new Error('Issue já encerrada com motivo diferente de Not planned.');
    const board = project();
    const current = currentStatus(context.issue, board);
    const allowed = {
      Rejected: ['Backlog', 'Specifying'],
      Canceled: ['Ready', 'In Progress', 'Review', 'Ready for Release'],
    };
    if (!allowed[status].includes(current)) throw new Error(`Transição inválida: ${current} não pode virar ${status}.`);
    setStatus(context.issue, status, board);
    closeNotPlanned(context.issue);
    console.log(`Issue #${number}: ${status} (Issue encerrada como Not planned)`);
    return;
  } else {
    identity(context.issue);
  }
  if (['Ready', 'In Progress'].includes(status)) {
    assertUnblocked(context);
    if (!process.argv.includes('--human-approved')) throw new Error('Confirme os gates humanos com --human-approved; o agente não pode conceder aprovação.');
  }
  const board = project();
  const current = findStatus(context.issue, board);
  if (terminalStatuses.includes(current)) throw new Error(`Transição inválida: ${current} não pode virar ${status}.`);
  if (current === 'Ready for Release') {
    if (status !== 'In Progress') throw new Error('Uma Issue em Ready for Release só pode voltar para In Progress.');
    assertNewWork(context.issue.number);
    // Written before the Status, so resumed work is never left without the record; it does not claim the change happened.
    if (!context.comments.some(comment => comment.body?.includes(reentryMarker))) {
      api(`repos/${config.repository}/issues/${context.issue.number}/comments`, { method: 'POST', body: { body: `${reentryMarker}\nRetomada pedida depois do merge em ${config.baseBranch}, para um novo PR. O Status atual está no Project.` } });
    }
  }
  setStatus(context.issue, status, board);
  console.log(`Issue #${number}: ${status}`);
});
