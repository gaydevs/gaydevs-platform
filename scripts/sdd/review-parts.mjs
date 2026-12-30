// Splits a diff too large for one reviewer into parts, so that every changed file is
// handed to a reviewer. Pure: no git, no files, no network.
import { diffPath } from './review-core.mjs';

// About 100 thousand tokens: half of a 200 thousand window, leaving room to open other files.
export const partLimit = 300_000;
export const maxParts = 5;
// These read what the others wrote, or the PR threads, not the diff from end to end.
const undivided = ['triage', 'verifier', 'pr-threads'];
export const isDivided = id => !undivided.includes(id);
export const partName = (id, number) => `${id}.part${number}`;

// One entry per file of the diff. Content lines always carry a prefix, so a line that
// starts with "diff --git " is always a header.
function sections(diff) {
  const found = [];
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const match = /^diff --git (?:"a\/.*"|a\/.+) ("b\/.*"|b\/.+)$/.exec(line);
      if (!match) throw new Error(`Cabeçalho de diff não reconhecido: ${line}`);
      found.push({ file: diffPath(match[1]), names: [diffPath(match[1])], lines: [], header: true });
    }
    const section = found.at(-1);
    if (!section) continue;
    if (line.startsWith('@@ ')) section.header = false;
    // The old name of a renamed file is part of the change too: the file list has both ends.
    const from = section.header && /^rename from (.+)$/.exec(line)?.[1];
    if (from) section.names.push(diffPath(from.startsWith('"') ? `"b/${from.slice(1)}` : `b/${from}`));
    section.lines.push(line);
  }
  return found;
}
const sizeOf = lines => lines.reduce((total, line) => total + line.length + 1, 0);

// A file larger than a part is cut between lines; each piece repeats the file header and
// says where it resumes.
function pieces({ file, names, lines }, limit) {
  if (sizeOf(lines) <= limit) return [{ file, names, lines }];
  const first = lines.findIndex(line => line.startsWith('@@ '));
  const header = first === -1 ? [] : lines.slice(0, first);
  const result = [];
  let current = [...header];
  let size = sizeOf(header);
  let before = 0;
  let after = 0;
  for (const line of lines.slice(header.length)) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (size + line.length + 1 > limit && current.length > header.length) {
      result.push({ file, names, lines: current });
      current = [...header, ...(hunk ? [] : [`@@ -${before} +${after} @@ continuação`])];
      size = sizeOf(current);
    }
    current.push(line);
    size += line.length + 1;
    if (hunk) { before = Number(hunk[1]); after = Number(hunk[2]); } else {
      if (line.startsWith(' ') || line.startsWith('-')) before += 1;
      if (line.startsWith(' ') || line.startsWith('+')) after += 1;
    }
  }
  result.push({ file, names, lines: current });
  return result;
}

const tooLarge = reason => new Error(`A mudança é grande demais para uma revisão completa: ${reason}. Nada foi revisado. Divida a mudança ou leve a um gdev a decisão de dispensar a revisão.`);

// Files stay in the order of the diff (by path), so a folder is only broken at a boundary.
export function splitDiff(diff, { limit = partLimit, max = maxParts } = {}) {
  if (diff.length <= limit) return [];
  const parts = [];
  let size = 0;
  for (const piece of sections(diff).flatMap(section => pieces(section, limit))) {
    const length = sizeOf(piece.lines);
    // Only a single line longer than a part (a minified file) can still exceed the limit.
    if (length > limit) throw tooLarge(`${piece.file} tem uma linha maior que uma parte (${limit} caracteres)`);
    if (!parts.length || size + length > limit) { parts.push([]); size = 0; }
    parts.at(-1).push(piece);
    size += length;
  }
  if (parts.length > max) throw tooLarge(`precisaria de ${parts.length} partes de até ${limit} caracteres, e o máximo é ${max}`);
  return parts.map((items, index) => ({
    number: index + 1, files: [...new Set(items.flatMap(item => item.names))], patch: items.map(item => item.lines.join('\n')).join('\n'),
  }));
}
export function assertDocumentsFit(size, limit = partLimit) {
  if (size > limit) throw tooLarge(`os documentos somam ${size} caracteres, acima de ${limit}, e não se dividem`);
}

// Files whose change is not in the diff text (binary, or too large for GitHub to send).
export const withoutHunks = diff => sections(diff).filter(({ lines }) => !lines.some(line => line.startsWith('@@ '))).map(({ file }) => file);

// Every changed file must be in some part.
export function assertCovered(files, parts) {
  const covered = new Set(parts.flatMap(part => part.files));
  const missing = files.filter(file => !covered.has(file));
  if (missing.length) throw new Error(`Arquivos alterados fora de todas as partes da revisão: ${missing.join(', ')}.`);
}
