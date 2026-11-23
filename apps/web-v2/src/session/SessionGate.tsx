import { useEffect, type ReactNode } from 'react';
import { loginUrl } from '@athena/web-core';
import { Button } from '@athena/ui-v2';
import { useT } from '../i18n';
import { returnToOf } from '../router';
import { leaveTo } from './navigate';
import { useSession } from './session';

/**
 * Ne montre ses enfants qu'à une personne connectée. Sans session, renvoie vers l'identification et revient à la même adresse
 * (préfixe compris). Les quatre états rendus ici sont ceux d'une coque qui n'est pas encore là : chargement, connexion, panne.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const { state, reload } = useSession();
  const t = useT();
  const anonymous = state.status === 'anonymous';

  useEffect(() => {
    if (anonymous) leaveTo(loginUrl(returnToOf(window.location)));
  }, [anonymous]);

  if (state.status === 'ready') return <>{children}</>;

  if (state.status === 'unavailable') {
    return (
      <main className="ath-notice" id="content">
        <h1 className="ath-notice__title">{t.session.unavailable}</h1>
        <p role="alert" className="ath-notice__body">
          {state.retryAfter !== undefined
            ? t.session.rateLimited(state.retryAfter)
            : t.session.unavailableHint}
        </p>
        <Button variant="primary" onPress={reload}>
          {t.session.retry}
        </Button>
      </main>
    );
  }

  return (
    <main className="ath-notice" id="content">
      <p role="status" className="ath-notice__body">
        {anonymous ? t.session.redirecting : t.session.loading}
      </p>
    </main>
  );
}
