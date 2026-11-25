import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

/**
 * L'ordre des tickets de la liste affichée : le tiroir en tire « ticket suivant » et « précédent » (`J`, `K`). Une liste (tableau,
 * board, recherche, backlog) déclare ses clés dans l'ordre où elle les montre, par `useTicketSequence` ; la dernière déclarée est celle
 * qui compte. Sans liste, ou si le ticket ouvert n'en fait pas partie, le tiroir n'a ni suivant ni précédent.
 */
interface SequenceApi {
  register: (keys: readonly string[]) => () => void;
  keys: readonly string[];
}

const NONE: readonly string[] = [];
const SequenceContext = createContext<SequenceApi>({ register: () => () => undefined, keys: NONE });

export function TicketSequenceProvider({ children }: { children: ReactNode }) {
  const stack = useRef<{ keys: readonly string[] }[]>([]);
  const [keys, setKeys] = useState<readonly string[]>(NONE);
  const register = useCallback((wanted: readonly string[]) => {
    const entry = { keys: wanted };
    stack.current.push(entry);
    setKeys(wanted);
    return () => {
      stack.current = stack.current.filter((e) => e !== entry);
      setKeys(stack.current[stack.current.length - 1]?.keys ?? NONE);
    };
  }, []);
  const value = useMemo(() => ({ register, keys }), [register, keys]);
  return <SequenceContext.Provider value={value}>{children}</SequenceContext.Provider>;
}

/** Déclare l'ordre des tickets de la liste montrée, tant que l'écran est monté. `null` : aucune liste. */
export function useTicketSequence(keys: readonly string[] | null): void {
  const { register } = useContext(SequenceContext);
  // Les clés comptent par leur valeur : un nouveau tableau du même contenu ne redéclare rien.
  const signature = keys === null ? null : keys.join('\n');
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    if (signature === null) return undefined;
    return register(latest.current ?? NONE);
  }, [register, signature]);
}

export interface Neighbors {
  previous: string | null;
  next: string | null;
}

/** Les voisins d'un ticket dans la liste déclarée. */
export function useNeighbors(key: string | null): Neighbors {
  const { keys } = useContext(SequenceContext);
  return useMemo(() => {
    const at = key === null ? -1 : keys.indexOf(key);
    if (at < 0) return { previous: null, next: null };
    return { previous: keys[at - 1] ?? null, next: keys[at + 1] ?? null };
  }, [keys, key]);
}
