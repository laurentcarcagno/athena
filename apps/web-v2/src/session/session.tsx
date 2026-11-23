import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { RateLimitedError, loadSession, type Session } from '@athena/web-core';

/**
 * Session de la personne (`/auth/session`, cookie du BFF). Un seul chargement pour toute l'application ; les écrans lisent l'état
 * par `useSession()`. Les écrans qui n'exigent pas de session (la galerie) se rendent quel que soit l'état.
 */
export type SessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'ready'; session: Session }
  /** Le serveur ne répond pas ou répond autre chose qu'une session ; `retryAfter` (secondes) vient d'un refus 429. */
  | { status: 'unavailable'; retryAfter?: number };

interface SessionValue {
  state: SessionState;
  /** Relance le chargement (bouton « Réessayer »). */
  reload: () => void;
}

const SessionContext = createContext<SessionValue>({
  state: { status: 'loading' },
  reload: () => undefined,
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    loadSession().then(
      (session) => {
        if (live)
          setState(session.authenticated ? { status: 'ready', session } : { status: 'anonymous' });
      },
      (error: unknown) => {
        if (live)
          setState(
            error instanceof RateLimitedError
              ? { status: 'unavailable', retryAfter: error.retryAfter }
              : { status: 'unavailable' },
          );
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const value = useMemo(() => ({ state, reload }), [state, reload]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export const useSession = (): SessionValue => useContext(SessionContext);
