import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { OfflineBanner } from '@athena/ui-v2';
import { sharedEventStream, useStreamStatus, type EventStream } from '@athena/web-core';
import { useLocale, useT } from '../i18n';

/**
 * Détection du réseau (états globaux, plan L21). Deux signaux, deux causes :
 *
 *  - `offline` : le navigateur dit qu'il n'a pas de réseau (`navigator.onLine`, événements `offline` et `online`). Immédiat ;
 *  - `lost` : le navigateur croit être en ligne, mais le flux en direct (`GET /v1/me/events`), qui s'était ouvert, est coupé depuis
 *    plus de `LOST_AFTER_MS` et se reconnecte (le serveur ne répond plus, ou une coupure que le navigateur ne voit pas). Un flux qui ne
 *    s'est jamais ouvert (refus, quota de flux ouverts) n'en est pas un signe : il ne dit rien du réseau ; un compte qui ne s'abonne
 *    pas (`finance` seul, B-04) n'a pas ce second signal.
 *
 * Le retour à `online` n'est pas un bandeau : c'est un toast poli (voir `Shell`).
 */
export const LOST_AFTER_MS = 15_000;

export type Connection =
  | { kind: 'online' }
  /** `since` : l'heure où la coupure a été vue ; `null` quand la page s'est chargée hors ligne (on ne la connaît pas). */
  | { kind: 'offline' | 'lost'; since: Date | null };

const ONLINE: Connection = { kind: 'online' };

function subscribe(notify: () => void): () => void {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
}

/** `navigator.onLine` : vrai tant que le navigateur ne dit pas le contraire (sans navigateur, ou sans la propriété : en ligne). */
const browserOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

export function useConnection(source: EventStream = sharedEventStream()): Connection {
  const online = useSyncExternalStore(subscribe, browserOnline, () => true);
  const stream = useStreamStatus(source);
  const [lost, setLost] = useState(false);
  const opened = useRef(false);
  useEffect(() => {
    if (stream === 'open') {
      opened.current = true;
      setLost(false);
      return undefined;
    }
    if (stream === 'retrying' && opened.current) {
      const timer = setTimeout(() => setLost(true), LOST_AFTER_MS);
      return () => clearTimeout(timer);
    }
    // Plus de flux (dernier abonné parti) ou première connexion : rien à dire du réseau.
    setLost(false);
    return undefined;
  }, [stream]);

  const kind: Connection['kind'] = !online ? 'offline' : lost ? 'lost' : 'online';
  // L'heure de la coupure : posée dans le rendu où l'on passe de « en ligne » à autre chose (le bandeau naît avec son heure, sans
  // second rendu qui ferait relire le texte), remise à zéro au retour. Une page chargée hors ligne n'a pas d'heure.
  const seenOnline = useRef(kind === 'online');
  const startedAt = useRef<Date | null>(null);
  if (kind === 'online') {
    seenOnline.current = true;
    startedAt.current = null;
  } else if (seenOnline.current && startedAt.current === null) {
    startedAt.current = new Date();
  }
  return kind === 'online' ? ONLINE : { kind, since: startedAt.current };
}

/** Le bandeau : rien tant que le réseau est là. Annoncé poliment à son apparition. */
export function ConnectionBanner({ connection }: { connection: Connection }) {
  const t = useT().shell.network;
  const locale = useLocale();
  if (connection.kind === 'online') return null;
  if (connection.kind === 'lost') return <OfflineBanner title={t.lost} message={t.lostHint} />;
  const time = connection.since
    ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
        connection.since,
      )
    : null;
  return <OfflineBanner title={time ? t.offlineSince(time) : t.offline} message={t.offlineHint} />;
}
