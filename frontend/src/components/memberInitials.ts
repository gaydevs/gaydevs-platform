/** Iniciais do primeiro e do último nome ("Ana Maria Souza" → "AS"). */
export function memberInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return [words[0], words.length > 1 ? words.at(-1) : undefined].filter(Boolean).map(word => Array.from(word as string)[0]).join('').toLocaleUpperCase('pt-BR')
}
