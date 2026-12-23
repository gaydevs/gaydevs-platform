// Which other work branch a branch or PR was built on (REQ-049). The first round of
// --branch and --pr must not review what the branch imported from it, only what it added.
// This module is pure: the adapters (git for --branch, the API for --pr) measure the
// candidates and this decides. When in doubt the answer is a reason, and the caller
// reviews everything.

// More candidates than this and the round reviews everything: the list is never cut or
// sorted, because a cut list could drop the real origin.
export const maxCandidates = 20;

const workBranchName = /^[A-Za-z][A-Za-z0-9-]*\/(\d{5,})-[A-Za-z0-9._-]*$/;

// The spec ID in a work branch name (`feat/00031-...`), or null for any other branch.
export function branchSpec(name) {
  return typeof name === 'string' ? workBranchName.exec(name)?.[1] ?? null : null;
}

// The work branches of other specs, from a list of branch names. A name that carries the
// ID of this spec, or none, is not a candidate (the pattern is the only thing that ties a
// branch to a spec, so an origin outside it is not recognised).
export function originCandidates(names, spec, head = null) {
  const found = [...new Set(names)].filter(name => name !== head && (branchSpec(name) ?? spec) !== spec);
  if (found.length > maxCandidates) return { reason: `há ${found.length} branches de trabalho de outras specs, mais que o limite de ${maxCandidates}` };
  return { names: found };
}

// candidates: { name, files, lines, contains, date? } measured as the three-dot diff
// `candidate...head`. `contains` is true when the candidate tip already holds the head
// (a branch built on top of this one), which would show an empty diff and hide everything.
// ownFiles: how many files the branch changes against develop. date(candidate) is only
// read to break a tie in files and lines (the newest tip wins).
export function chooseOrigin({ candidates, ownFiles, date = candidate => candidate.date }) {
  const usable = candidates.filter(candidate => !candidate.contains && candidate.files > 0);
  if (!usable.length) return { reason: 'nenhuma outra branch de trabalho serve de origem' };
  usable.sort((a, b) => a.files - b.files || a.lines - b.lines);
  const tied = usable.filter(candidate => candidate.files === usable[0].files && candidate.lines === usable[0].lines);
  // The date is read once per tied candidate, not inside the comparator (each read is an API or git call).
  const best = tied.length === 1 ? tied[0]
    : tied.map(candidate => ({ candidate, when: String(date(candidate) ?? '') }))
      .sort((a, b) => b.when.localeCompare(a.when) || a.candidate.name.localeCompare(b.candidate.name))[0].candidate;
  if (!(best.files < ownFiles)) return { reason: `a branch de trabalho mais próxima (${best.name}) não reduz o diff: ${best.files} arquivos contra ${ownFiles}` };
  return { origin: best };
}
