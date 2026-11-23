import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * En-têtes de sécurité de production : `deploy/docker/headers.inc`, le fichier que nginx inclut dans chaque réponse (CSP comprise).
 * `vite preview` les envoie à l'identique, pour que les tests e2e de la v2 tournent sous la même politique qu'en production.
 *
 * Le fichier n'est pas dans le contexte de construction de l'image (`deploy/` n'est pas copié) : s'il est absent, la liste est vide.
 * Le smoke e2e vérifie que la CSP attendue est bien présente dans la réponse, une liste vide l'y ferait échouer.
 */
export const HEADERS_FILE = fileURLToPath(
  new URL('../../deploy/docker/headers.inc', import.meta.url),
);

/** Lit les lignes `add_header Nom "valeur" always;` ; une ligne qui n'a pas cette forme est une erreur, jamais ignorée. */
export function parseHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const match = /^add_header\s+(\S+)\s+"([^"]*)"(?:\s+always)?\s*;$/.exec(line);
    if (!match) throw new Error(`headers.inc, ligne ${index + 1} : forme inconnue (${line}).`);
    headers[match[1] as string] = match[2] as string;
  }
  return headers;
}

export function productionHeaders(file: string = HEADERS_FILE): Record<string, string> {
  return existsSync(file) ? parseHeaders(readFileSync(file, 'utf8')) : {};
}
