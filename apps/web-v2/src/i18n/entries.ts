/** Toutes les chaînes d'un dictionnaire, avec leur chemin ; une fonction est appelée avec des arguments d'essai. */
export function entries(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  if (typeof node === 'function')
    return [[path, (node as (...a: unknown[]) => string)(2, 'x', 'y')]];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
    entries(v, path ? `${path}.${k}` : k),
  );
}
