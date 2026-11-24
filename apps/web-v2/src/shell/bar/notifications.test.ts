import { describe, expect, it } from 'vitest';
import { fr } from '../../i18n/fr';
import { isPaletteKey } from './palette';
import { ago, readNotifications, rowsOf } from './notifications';

const labels = fr.shell.bar.bell;
const NOW = Date.parse('2026-11-24T12:00:00Z');
const at = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;

describe('readNotifications', () => {
  it('lit le nombre de non lues et les lignes', () => {
    const list = readNotifications({
      unread: 4,
      items: [
        {
          id: 'a',
          event: 'comment',
          project: 'P',
          key: 'P-1',
          actorName: 'Ada',
          read: false,
          createdAt: at(MIN),
        },
      ],
    });
    expect(list).toEqual({
      unread: 4,
      items: [
        {
          id: 'a',
          event: 'comment',
          project: 'P',
          key: 'P-1',
          actorName: 'Ada',
          read: false,
          createdAt: at(MIN),
        },
      ],
    });
  });

  it('une réponse qui n’a pas la forme attendue n’est pas une liste', () => {
    for (const bad of [null, 'x', {}, { items: 3 }, []]) expect(readNotifications(bad)).toBeNull();
  });

  it('écarte une ligne sans identifiant ni date, prend l’acteur à défaut du nom, compte les non lues si le total manque', () => {
    const list = readNotifications({
      items: [
        { id: 'a', actor: 'ada', read: false, createdAt: at(0) },
        { event: 'x' },
        { id: 'b', read: true, createdAt: at(0) },
        'texte',
      ],
    });
    expect(list?.items.map((i) => i.id)).toEqual(['a', 'b']);
    expect(list?.items[0]?.actorName).toBe('ada');
    expect(list?.unread).toBe(1);
  });

  it('un total négatif ou décimal est ramené à un entier d’au moins 0', () => {
    expect(readNotifications({ unread: -3, items: [] })?.unread).toBe(0);
    expect(readNotifications({ unread: 2.9, items: [] })?.unread).toBe(2);
  });
});

describe('ago', () => {
  it('dit le temps écoulé au plus grossier qui reste exact', () => {
    expect(ago(at(10_000), NOW, labels)).toBe('à l’instant');
    expect(ago(at(12 * MIN), NOW, labels)).toBe('il y a 12 min');
    expect(ago(at(3 * 60 * MIN), NOW, labels)).toBe('il y a 3 h');
    expect(ago(at(24 * 60 * MIN), NOW, labels)).toBe('hier');
    expect(ago(at(3 * 24 * 60 * MIN), NOW, labels)).toBe('il y a 3 jours');
  });

  it('une date illisible ou future vaut « à l’instant »', () => {
    expect(ago('pas une date', NOW, labels)).toBe('à l’instant');
    expect(ago(at(-5 * MIN), NOW, labels)).toBe('à l’instant');
  });
});

describe('rowsOf', () => {
  const item = (event: string, key = 'P-1') => ({
    id: event,
    event,
    project: 'P',
    key,
    actorName: 'Ada',
    read: false,
    createdAt: at(MIN),
  });
  const none = () => false;

  it('chaque événement a sa phrase ; un événement inconnu a la phrase générale', () => {
    const text = (event: string) => rowsOf([item(event)], labels, NOW, none)[0]!.text;
    expect(text('comment')).toBe('Ada a commenté P-1');
    expect(text('mention')).toBe('Ada vous a mentionné sur P-1');
    expect(text('suspect')).toBe('Un lien de P-1 est devenu suspect');
    expect(text('inconnu')).toBe('Nouvelle notification sur P-1');
    expect(text('constructor')).toBe('Nouvelle notification sur P-1');
  });

  it('sans nom d’acteur : « Quelqu’un » ; sans clé de ticket : la clé du projet', () => {
    const row = rowsOf([{ ...item('comment', ''), actorName: '' }], labels, NOW, none)[0]!;
    expect(row.text).toBe('Quelqu’un a commenté P');
  });

  it('mène au ticket, ou au projet pour une notification sans ticket, seulement si l’écran est livré (règle 7)', () => {
    expect(rowsOf([item('comment')], labels, NOW, none)[0]).not.toHaveProperty('href');
    expect(rowsOf([item('comment')], labels, NOW, (s) => s === 'ticket')[0]?.href).toBe(
      '/p/P/a/P-1',
    );
    expect(rowsOf([item('weather', '')], labels, NOW, (s) => s === 'overview')[0]?.href).toBe(
      '/p/P',
    );
    expect(rowsOf([item('weather', '')], labels, NOW, (s) => s === 'ticket')[0]).not.toHaveProperty(
      'href',
    );
  });

  it('reprend l’état lu et le complément de temps', () => {
    const row = rowsOf([{ ...item('comment'), read: true }], labels, NOW, none)[0]!;
    expect(row.unread).toBe(false);
    expect(row.meta).toBe('il y a 1 min');
  });
});

describe('isPaletteKey', () => {
  const key = (init: Partial<KeyboardEvent> & { key: string }) => ({
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...init,
  });
  it('Ctrl K et ⌘ K, pas la lettre seule ni une autre combinaison', () => {
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true }))).toBe(true);
    expect(isPaletteKey(key({ key: 'K', metaKey: true }))).toBe(true);
    expect(isPaletteKey(key({ key: 'k' }))).toBe(false);
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true, altKey: true }))).toBe(false);
    expect(isPaletteKey(key({ key: 'j', ctrlKey: true }))).toBe(false);
  });
});
