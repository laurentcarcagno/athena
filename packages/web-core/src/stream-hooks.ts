import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  sharedEventStream,
  type EventStream,
  type StreamStatus,
  type StreamTopic,
  type StreamTopics,
} from './event-stream';

/**
 * S'abonne à un type d'événement du flux partagé tant que le composant est monté. Le dernier `handler` est toujours celui appelé :
 * l'abonnement ne se refait pas à chaque rendu.
 */
export function useStreamEvent<T extends StreamTopic>(
  topic: T,
  handler: (payload: StreamTopics[T]) => void,
  stream: EventStream = sharedEventStream(),
): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => stream.on(topic, (payload) => latest.current(payload)), [stream, topic]);
}

/** État du flux partagé (`open`, `retrying`…), pour montrer « hors ligne » ; n'ouvre pas le flux. */
export function useStreamStatus(stream: EventStream = sharedEventStream()): StreamStatus {
  return useSyncExternalStore(
    (notify) => stream.watch(() => notify()),
    () => stream.status,
    () => 'idle',
  );
}
