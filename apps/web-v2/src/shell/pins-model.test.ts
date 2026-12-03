import { describe, expect, it } from 'vitest';
import { pinEntryOf, pinKeyOf, samePin, withFavorite, type PinLists } from './pins-model';
import type { Pin } from './rail-model';

const pin = (over: Partial<Pin>): Pin => ({
  id: 'p1',
  kind: 'project',
  project: 'SAT1',
  ref: 'SAT1',
  label: 'Logiciel de vol',
  favorite: false,
  ...over,
});

describe('favoris et visites (L81)', () => {
  it('compose l’entrée comme l’API l’accepte, ou null', () => {
    expect(pinEntryOf('item', 'SAT1', 'SAT1-REQ-0042', '  Titre\n sur deux lignes ')).toEqual({
      kind: 'item',
      project: 'SAT1',
      ref: 'SAT1-REQ-0042',
      label: 'Titre sur deux lignes',
    });
    expect(pinEntryOf('project', 'SAT1', 'SAT1', '')?.label).toBe('SAT1');
    expect(pinEntryOf('project', 'sat1', 'sat1', 'x')).toBeNull();
    expect(pinEntryOf('view', 'SAT1', '', 'x')).toBeNull();
    expect(pinEntryOf('view', 'SAT1', 'R'.repeat(121), 'x')).toBeNull();
    const long = pinEntryOf('item', 'SAT1', 'SAT1-1', 'a'.repeat(200))!;
    expect(long.label).toHaveLength(160);
    expect(long.label.endsWith('…')).toBe(true);
  });

  it('reconnaît une même cible et en donne une clé stable', () => {
    expect(samePin(pin({}), { kind: 'project', project: 'SAT1', ref: 'SAT1' })).toBe(true);
    expect(samePin(pin({}), { kind: 'tracker', project: 'SAT1', ref: 'SAT1' })).toBe(false);
    expect(pinKeyOf({ kind: 'view', project: 'SAT1', ref: 'REQ:abc' })).toBe('view|SAT1|REQ:abc');
  });

  it('met en favori : à la fin des favoris, retiré des récents ; retire : quitte les favoris', () => {
    const lists: PinLists = {
      favorites: [
        pin({ id: 'f1', kind: 'tracker', ref: 'REQ', label: 'Exigences', favorite: true }),
      ],
      recents: [pin({ id: 'r1', kind: 'item', ref: 'SAT1-REQ-0042', label: 'Titre' })],
    };
    const entry = pinEntryOf('item', 'SAT1', 'SAT1-REQ-0042', 'Titre')!;
    const added = withFavorite(lists, entry, true);
    expect(added.favorites.map((p) => [p.id, p.ref, p.favorite])).toEqual([
      ['f1', 'REQ', true],
      ['r1', 'SAT1-REQ-0042', true],
    ]);
    expect(added.recents).toEqual([]);
    const removed = withFavorite(added, entry, false);
    expect(removed.favorites.map((p) => p.id)).toEqual(['f1']);
    const fresh = withFavorite(lists, pinEntryOf('project', 'ARI', 'ARI', 'Ariane')!, true);
    expect(fresh.favorites.at(-1)?.id).toBe('local:project|ARI|ARI');
  });
});
