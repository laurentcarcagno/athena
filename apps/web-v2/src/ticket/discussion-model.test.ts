import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_BYTES,
  MAX_PER_TICKET,
  downloadOf,
  formatBytes,
  parseAttachments,
  parseComments,
  previewableOf,
  quotaOf,
} from './discussion-model';

describe('parseComments', () => {
  it('lit les commentaires valides, ignore les lignes illisibles, sans supposer la réponse', () => {
    const rows = parseComments([
      {
        id: 'c1',
        author: 'u1',
        authorName: 'Ada',
        body: '**Vu** @ada',
        createdAt: '2026-11-26T10:00:00.000Z',
      },
      { id: 'c2', author: 'u2', body: 'sans nom', createdAt: '2026-11-26T11:00:00.000Z' },
      { body: 'sans id' },
      { id: 'c3', body: 42 },
      'non',
      null,
    ]);
    expect(rows).toEqual([
      {
        id: 'c1',
        author: 'u1',
        authorName: 'Ada',
        body: '**Vu** @ada',
        createdAt: '2026-11-26T10:00:00.000Z',
      },
      {
        id: 'c2',
        author: 'u2',
        authorName: 'u2',
        body: 'sans nom',
        createdAt: '2026-11-26T11:00:00.000Z',
      },
    ]);
  });

  it('une réponse qui n’est pas une liste ne fait pas une panne : liste vide', () => {
    expect(parseComments(null)).toEqual([]);
    expect(parseComments({ error: 'boom' })).toEqual([]);
    expect(parseComments('x')).toEqual([]);
  });
});

describe('parseAttachments', () => {
  it('lit les pièces jointes, avec les valeurs par défaut d’une ligne incomplète', () => {
    const rows = parseAttachments([
      {
        id: 'a1',
        name: 'rapport.pdf',
        contentType: 'application/pdf',
        size: 2048,
        sha256: 'ab',
        uploadedBy: 'u1',
        createdAt: '2026-11-26T10:00:00.000Z',
      },
      { id: 'a2', name: 'notes.md' },
      { name: 'sans id' },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      id: 'a1',
      name: 'rapport.pdf',
      contentType: 'application/pdf',
      size: 2048,
      sha256: 'ab',
      uploadedBy: 'u1',
      createdAt: '2026-11-26T10:00:00.000Z',
    });
    expect(rows[1]).toMatchObject({ id: 'a2', contentType: 'application/octet-stream', size: 0 });
  });

  it('une réponse qui n’est pas une liste ne fait pas une panne : liste vide', () => {
    expect(parseAttachments(undefined)).toEqual([]);
  });
});

describe('quotaOf', () => {
  it('compte les pièces jointes et dit quand le quota par ticket est atteint', () => {
    const one = {
      id: 'a',
      name: 'n',
      contentType: 'text/plain',
      size: 1,
      sha256: '',
      uploadedBy: '',
      createdAt: '',
    };
    expect(quotaOf([one])).toEqual({ count: 1, full: false });
    const full = Array.from({ length: MAX_PER_TICKET }, (_, i) => ({ ...one, id: `a${i}` }));
    expect(quotaOf(full)).toEqual({ count: MAX_PER_TICKET, full: true });
  });
});

describe('formatBytes', () => {
  it('écrit les tailles en unités binaires (1 ko = 1024 o, comme le serveur), dans la langue de l’interface', () => {
    expect(formatBytes(0, 'fr')).toBe('0 o');
    expect(formatBytes(800, 'fr')).toBe('800 o');
    expect(formatBytes(1200, 'fr')).toBe('1,17 ko');
    expect(formatBytes(25 * 1024 ** 2, 'fr')).toBe('25 Mo');
    expect(formatBytes(2 * 1024 ** 3, 'en')).toBe('2 GB');
    expect(formatBytes(-5, 'fr')).toBe('0 o');
    expect(formatBytes(Number.NaN, 'fr')).toBe('0 o');
  });

  it('le maximum d’envoi se lit 25 Mo', () => {
    expect(formatBytes(MAX_FILE_BYTES, 'fr')).toBe('25 Mo');
  });
});

describe('previewableOf', () => {
  it('un fichier texte a un aperçu (type text/*, type connu, ou extension usuelle)', () => {
    expect(previewableOf({ contentType: 'text/markdown', name: 'x.bin' })).toBe(true);
    expect(previewableOf({ contentType: 'application/json', name: 'x' })).toBe(true);
    expect(previewableOf({ contentType: 'application/octet-stream', name: 'notes.md' })).toBe(true);
    expect(previewableOf({ contentType: 'application/octet-stream', name: 'rapport.pdf' })).toBe(
      false,
    );
    expect(previewableOf({ contentType: 'image/png', name: 'capture.png' })).toBe(false);
  });
});

describe('downloadOf', () => {
  it('donne l’adresse de téléchargement, toujours servie en téléchargement par l’API', () => {
    expect(downloadOf('SAT1', 'SAT1-REQ-0042', 'a b/1')).toBe(
      '/v1/projects/SAT1/artifacts/SAT1-REQ-0042/attachments/a%20b%2F1',
    );
  });
});
