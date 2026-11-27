import type { AttachmentView, Locale } from '@athena/web-core';

/**
 * Le fil de discussion d'un ticket et ses pièces jointes (onglet Discussion, lot L27), sans rendu : commentaires (`Core_comments`),
 * pièces jointes (`Attachment_list`), quotas et fonctions pures de lecture défensive. Tout ce que l'API donne est relu sans rien
 * supposer : une ligne illisible est ignorée, jamais une panne de l'écran.
 */

/** Un commentaire du fil (`Core_comments`) : le corps est du Markdown, les `@identifiant` sont des mentions, les clés de tickets des citations. */
export interface Comment {
  id: string;
  /** Identifiant du compte de l'auteur. */
  author: string;
  /** Nom affiché de l'auteur. */
  authorName: string;
  body: string;
  createdAt: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Lit la réponse de `Core_comments` sans rien supposer. */
export function parseComments(raw: unknown): Comment[] {
  if (!Array.isArray(raw)) return [];
  const rows: Comment[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const { id, author, body, createdAt } = item;
    if (typeof id !== 'string' || typeof body !== 'string') continue;
    rows.push({
      id,
      author: typeof author === 'string' ? author : '',
      authorName:
        typeof item['authorName'] === 'string' && item['authorName'] !== ''
          ? (item['authorName'] as string)
          : typeof author === 'string' && author !== ''
            ? author
            : '',
      body,
      createdAt: typeof createdAt === 'string' ? createdAt : '',
    });
  }
  return rows;
}

/** Une pièce jointe (`Attachment_list` = `AttachmentView` de `@athena/web-core`). */
export type Attachment = AttachmentView;

/** Lit la réponse d'`Attachment_list` sans rien supposer. */
export function parseAttachments(raw: unknown): Attachment[] {
  if (!Array.isArray(raw)) return [];
  const rows: Attachment[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const { id, name, contentType, size, sha256, uploadedBy, createdAt } = item;
    if (typeof id !== 'string' || typeof name !== 'string') continue;
    rows.push({
      id,
      name,
      contentType: typeof contentType === 'string' ? contentType : 'application/octet-stream',
      size: typeof size === 'number' && Number.isFinite(size) ? size : 0,
      sha256: typeof sha256 === 'string' ? sha256 : '',
      uploadedBy: typeof uploadedBy === 'string' ? uploadedBy : '',
      createdAt: typeof createdAt === 'string' ? createdAt : '',
    });
  }
  return rows;
}

/**
 * Quotas du serveur (`attachment.service.ts`), lus ici pour contrôler avant l'envoi et les afficher : un fichier ne dépasse pas
 * 25 Mo, un ticket ne porte pas plus de 50 pièces jointes (le stockage de l'organisation a aussi son quota, dit par le serveur au refus).
 */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_PER_TICKET = 50;

/** Le quota de pièces jointes d'un ticket : atteint ou non, et combien en portent. */
export function quotaOf(attachments: readonly Attachment[]): { count: number; full: boolean } {
  return { count: attachments.length, full: attachments.length >= MAX_PER_TICKET };
}

/**
 * Taille d'un fichier, « 800 o », « 1,17 ko », « 25 Mo » : unités binaires (1 ko = 1024 o), comme le message du serveur
 * (« maximum 25 Mo » pour 25 × 1024 × 1024 octets), libellées dans la langue de l'interface.
 */
export function formatBytes(bytes: number, locale: Locale): string {
  const fr = locale === 'fr';
  if (!Number.isFinite(bytes) || bytes < 0) return fr ? '0 o' : '0 B';
  const units: readonly (readonly [string, number])[] = fr
    ? [
        ['Go', 1024 ** 3],
        ['Mo', 1024 ** 2],
        ['ko', 1024],
        ['o', 1],
      ]
    : [
        ['GB', 1024 ** 3],
        ['MB', 1024 ** 2],
        ['KB', 1024],
        ['B', 1],
      ];
  const [unit, size] = units.find(([, s]) => bytes >= s) ?? (fr ? ['o', 1] : ['B', 1]);
  const value = bytes / size;
  const digits = size === 1 || value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${new Intl.NumberFormat(fr ? 'fr-FR' : 'en-GB', { maximumFractionDigits: digits }).format(value)} ${unit}`;
}

/** Types dont l'aperçu se lit dans la fiche, rendu en Markdown (« aperçu marqué »). */
const PREVIEW_TYPES = new Set([
  'application/json',
  'application/markdown',
  'application/x-yaml',
  'application/yaml',
  'application/xml',
  'application/csv',
  'application/javascript',
  'application/typescript',
]);

/**
 * Une pièce jointe a un aperçu dans la fiche quand son contenu est du texte : type `text/*`, type connu ci-dessus, ou extension
 * usuelle d'un fichier texte. Les autres ne se téléchargent que (le navigateur ne les interprète jamais : l'API les sert toujours
 * en téléchargement).
 */
export function previewableOf(att: Pick<Attachment, 'contentType' | 'name'>): boolean {
  const type = att.contentType.toLowerCase();
  if (type.startsWith('text/')) return true;
  if (PREVIEW_TYPES.has(type)) return true;
  return /\.(md|markdown|mdown|mkd|txt|csv|json|ya?ml|xml|log|js|ts|py|sh|ini|toml)$/i.test(
    att.name,
  );
}

/** L'adresse de téléchargement d'une pièce jointe (toujours servie en téléchargement, jamais interprétée). */
export const downloadOf = (project: string, ticketKey: string, id: string): string =>
  `/v1/projects/${encodeURIComponent(project)}/artifacts/${encodeURIComponent(ticketKey)}/attachments/${encodeURIComponent(id)}`;
