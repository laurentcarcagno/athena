import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { OfflineBanner } from '@athena/ui-v2';
import { sharedEventStream, useStreamStatus, type EventStream } from '@athena/web-core';
import { useLocale, useT } from '../i18n';

/**
 * Détection du réseau (états globaux, plan L21). Deux signaux, deux causes :
 *
 *  - `offline` : le navigateur dit qu'il n'a pas de réseau (`navigator.onLine`, événements `offline` et `online`). Immédiat ;
 *  - `lost` : le navigateur croit être en ligne, mais le flux en direct (`GET /v1/me/events`), que le serveur avait **confirmé**
 *    (premier message réel, battement compris : `EventStream.confirmed`), est coupé depuis plus de `LOST_AFTER_MS`. L'événement `open`
 *    ne prouve rien : le serveur envoie les en-têtes puis refuse dans le flux au-delà de 3 flux par personne, un quatrième onglet
 *    verrait sinon « connexion perdue » alors que le réseau va bien. Un flux jamais confirmé ne dit rien du réseau ; un compte qui ne
 *    s'abonne pas (`finance` seul, B-04) n'a pas ce second signal.
 *
 * Un refus que le serveur écrit dans le flux (`EventStream.refused`, quota de 3 flux) n'est pas une coupure, même pour un onglet dont
 * le flux avait parlé : le serveur répond, le réseau va. Le délai ne court pas, et un bandeau « perdue » déjà posé s'efface. Un
 * abandon sans données (502 de nginx, API tombée) n'est pas un refus : il compte comme une coupure.
 *
 * Le retour du réseau (`online`) efface le bandeau « perdue », relance le flux tout de suite (`EventStream.retryNow`, sans attendre
 * l'attente exponentielle, jusqu'à 30 s) et repart d'un délai de 15 s : un bandeau « perdue » ne traîne pas après le retour. Pendant
 * la coupure du navigateur, le bandeau « hors ligne » parle seul.
 *
 * Le retour à `online` n'est pas un bandeau : c'est un toast poli (voir `Shell`).
 */
export const LOST_AFTER_MS = 15_000;

export type Connection =
  | { kind: 'online' }
  /** `since` : l'heure où la coupure a été vue ; `null` quand la page s'est chargée hors ligne (on ne la connaît pas). */
  | { kind: 'offline' | 'lost'; since: Date | null };

const ONLINE: Connection = { kind: 'online' };

/** `navigator.onLine` : vrai tant que le navigateur ne dit pas le contraire (sans navigateur, ou sans la propriété : en ligne). */
const browserOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

interface Net {
  online: boolean;
  /** L'heure à laquelle le navigateur a dit « hors ligne » ; `null` en ligne, ou si la page s'est chargée hors ligne. */
  since: Date | null;
}

/**
 * Le réseau tel qu'un rendu sans navigateur (serveur) le suppose : en ligne. Une constante, pas un objet neuf à chaque appel :
 * `useSyncExternalStore` compare les instantanés par identité, un objet recréé ferait recommencer le rendu sans fin.
 */
const SERVER_NET: Net = { online: true, since: null };
const SERVER_FLAG = (): boolean => false;

/**
 * Le réseau selon le navigateur, comme un magasin externe (`useSyncExternalStore`) : l'heure de la coupure est prise **dans
 * l'événement** `offline`, pas dans un rendu, et chaque coupure a la sienne (recalculée à chaque passage à « hors ligne », que l'on
 * vienne de « en ligne » ou de « perdue »).
 */
function createNetStore() {
  let snapshot: Net = { online: browserOnline(), since: null };
  const listeners = new Set<() => void>();
  const update = () => {
    const online = browserOnline();
    if (online === snapshot.online) return;
    snapshot = { online, since: online ? null : new Date() };
    for (const listener of [...listeners]) listener();
  };
  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      if (listeners.size === 1) {
        window.addEventListener('online', update);
        window.addEventListener('offline', update);
      }
      update();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          window.removeEventListener('online', update);
          window.removeEventListener('offline', update);
        }
      };
    },
    getSnapshot: () => snapshot,
  };
}

/**
 * L'état de la connexion pour la coque.
 *
 * `source` est une **instance stable** : le flux partagé de la fenêtre (le défaut), ou, en test, une instance créée une fois. La
 * mémoire de ce hook (« le serveur a déjà parlé », l'heure de la perte) se rapporte à elle : en changer en cours de vie ne remet rien à
 * zéro. Le hook s'abonne par `source.watch`, sans ouvrir le flux : c'est la cloche qui l'ouvre.
 */
export function useConnection(source: EventStream = sharedEventStream()): Connection {
  const [net] = useState(createNetStore);
  const { online, since: offlineSince } = useSyncExternalStore(
    net.subscribe,
    net.getSnapshot,
    () => SERVER_NET,
  );
  const status = useStreamStatus(source);
  // Le serveur a-t-il parlé, ou refusé, sur le flux courant ? Les observateurs de l'état du flux sont prévenus à chaque changement.
  const watch = useCallback((notify: () => void) => source.watch(() => notify()), [source]);
  const confirmed = useSyncExternalStore(watch, () => source.confirmed, SERVER_FLAG);
  const refused = useSyncExternalStore(watch, () => source.refused, SERVER_FLAG);
  const idle = status === 'idle';
  /** L'heure à laquelle la connexion est dite perdue ; `null` tant qu'elle ne l'est pas. */
  const [lostAt, setLostAt] = useState<Date | null>(null);
  const spoke = useRef(false);
  useEffect(() => {
    if (idle) {
      // Plus d'abonné : plus de flux, rien à dire du réseau.
      spoke.current = false;
      setLostAt(null);
      return undefined;
    }
    if (confirmed) {
      spoke.current = true;
      setLostAt(null);
      return undefined;
    }
    // Hors ligne, le navigateur parle seul ; refusé, le serveur a répondu : ni l'un ni l'autre n'est une perte du flux.
    if (!online || refused) {
      setLostAt(null);
      return undefined;
    }
    // Le flux n'est plus confirmé (coupure, reconnexion) : seul un flux que le serveur avait confirmé peut dire « perdue », et le délai
    // part de la première perte, il n'est pas remis à zéro par les changements d'état de la reconnexion.
    if (!spoke.current) return undefined;
    const timer = setTimeout(() => setLostAt(new Date()), LOST_AFTER_MS);
    return () => clearTimeout(timer);
  }, [confirmed, refused, idle, online]);

  // Le réseau revient : le flux se rouvre tout de suite, il n'attend pas la fin de son attente.
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) source.retryNow();
    wasOnline.current = online;
  }, [online, source]);

  if (!online) return { kind: 'offline', since: offlineSince };
  if (lostAt) return { kind: 'lost', since: lostAt };
  return ONLINE;
}

/**
 * Le bandeau. Le conteneur `role="status"` est **toujours dans la page**, vide tant que le réseau est là : une région vive insérée
 * déjà remplie n'est souvent pas lue, un texte qui arrive dans une région présente l'est. Le bandeau visible est le texte qu'il reçoit.
 */
export function ConnectionBanner({ connection }: { connection: Connection }) {
  const t = useT().shell.network;
  const locale = useLocale();
  let banner = null;
  if (connection.kind === 'lost') {
    banner = <OfflineBanner title={t.lost} message={t.lostHint} announce={false} />;
  } else if (connection.kind === 'offline') {
    const time = connection.since
      ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
          connection.since,
        )
      : null;
    banner = (
      <OfflineBanner
        title={time ? t.offlineSince(time) : t.offline}
        message={t.offlineHint}
        announce={false}
      />
    );
  }
  return (
    <div role="status" className="ath-shell__live">
      {banner}
    </div>
  );
}
