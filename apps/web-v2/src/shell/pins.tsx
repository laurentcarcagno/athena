import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '@athena/web-core';
import { readPins } from './data';
import type { Pin } from './rail-model';
import { pinKeyOf, samePin, withFavorite, type PinEntry, type PinLists } from './pins-model';

/**
 * Les favoris et récents de la personne, partagés par la coque (L81) : le rail les lit, les écrans les écrivent. `GET /v1/me/pins`
 * au montage, puis après chaque écriture ; l'étoile « Favori » (`PUT …/favorite`) met la liste à jour aussitôt et la relit ; une
 * visite (`POST …/visit`) est silencieuse, son échec ne dérange personne, et la relecture fait vivre les « Récents » du rail.
 */
export interface PinsApi {
  favorites: Pin[];
  recents: Pin[];
  /** Vrai si la personne écrit ses favoris (`PIN_WRITE_ROLES`) : sinon, ni étoile ni visite. */
  canWrite: boolean;
  isFavorite: (entry: Pick<PinEntry, 'kind' | 'project' | 'ref'>) => boolean;
  /** Met ou retire la cible des favoris ; `false` si l'API refuse (la liste revient alors à son état). */
  setFavorite: (entry: PinEntry, favorite: boolean) => Promise<boolean>;
  visit: (entry: PinEntry) => void;
}

const NO_PINS: PinLists = { favorites: [], recents: [] };

export const PinsContext = createContext<PinsApi | null>(null);

/** Les favoris de la coque, ou `null` hors de la coque (écran rendu seul dans un test, galerie) : alors ni étoile ni visite. */
export const usePinsApi = (): PinsApi | null => useContext(PinsContext);

/**
 * Le magasin des favoris de la coque. `read: false` (compte `finance` seul, B-04) : aucun appel, aucun favori. Un refus (403) ou une
 * réponse illisible vaut « aucun favori » : le rail n'est pas bloqué par ces listes.
 */
export function usePinStore(read: boolean, write: boolean): PinsApi {
  const [lists, setLists] = useState<PinLists>(NO_PINS);
  const current = useRef(lists);
  current.current = lists;
  const live = useRef(true);
  // Relecture après une écriture : une panne garde les listes telles quelles.
  const reload = useCallback(() => {
    if (!read) return;
    api<unknown>('GET', '/v1/me/pins').then(
      (raw) => {
        if (live.current) setLists(readPins(raw));
      },
      () => undefined,
    );
  }, [read]);

  useEffect(() => {
    live.current = true;
    if (!read) {
      setLists(NO_PINS);
      return undefined;
    }
    api<unknown>('GET', '/v1/me/pins').then(
      (raw) => {
        if (live.current) setLists(readPins(raw));
      },
      () => {
        if (live.current) setLists(NO_PINS);
      },
    );
    return () => {
      live.current = false;
    };
  }, [read]);

  const canWrite = read && write;
  const setFavorite = useCallback(
    async (entry: PinEntry, favorite: boolean): Promise<boolean> => {
      if (!canWrite) return false;
      const before = current.current;
      setLists(withFavorite(before, entry, favorite));
      try {
        await api('PUT', '/v1/me/pins/favorite', { ...entry, favorite });
        reload();
        return true;
      } catch {
        if (live.current) setLists(before);
        return false;
      }
    },
    [canWrite, reload],
  );
  const visit = useCallback(
    (entry: PinEntry) => {
      if (!canWrite) return;
      api('POST', '/v1/me/pins/visit', entry).then(reload, () => undefined);
    },
    [canWrite, reload],
  );

  return useMemo(
    () => ({
      favorites: lists.favorites,
      recents: lists.recents,
      canWrite,
      isFavorite: (entry) => lists.favorites.some((p) => samePin(p, entry)),
      setFavorite,
      visit,
    }),
    [lists, canWrite, setFavorite, visit],
  );
}

/**
 * Enregistre la visite d'une cible (projet ouvert, ticket ouvert) une fois par cible : un nouveau libellé (titre modifié) ne compte
 * pas une seconde visite. `entry` nul (données en chargement) : rien.
 */
export function useVisit(entry: PinEntry | null): void {
  const pins = usePinsApi();
  const latest = useRef(entry);
  latest.current = entry;
  const key = entry ? pinKeyOf(entry) : null;
  const visit = pins?.visit;
  useEffect(() => {
    if (key === null || !visit || !latest.current) return;
    visit(latest.current);
  }, [key, visit]);
}
