import { useState } from 'react';
import { Icon, ToggleButton } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from './toasts';
import { usePinsApi } from './pins';
import type { PinEntry } from './pins-model';
import './favorite.css';

/**
 * L'étoile « Favori » d'un projet, d'un tracker, d'un filtre enregistré ou d'un ticket (L81) : un bouton à bascule (`aria-pressed`)
 * dont le nom accessible commence par le texte visible et nomme la cible (« Favori : ticket SAT1-REQ-0042 »). Enfoncé, il change de
 * fond et de contour (la couleur ne porte pas seule l'état). Un toast dit le résultat ; le rail se met à jour aussitôt.
 * Rien n'est rendu hors de la coque, sans droit d'écriture (directeur, B-05) ou tant que la cible n'est pas connue.
 */
export function FavoriteToggle({
  entry,
  subject,
  className,
}: {
  entry: PinEntry | null;
  /** La cible dans une phrase : « projet SAT1 », « filtre Ouverts ». */
  subject: string;
  className?: string;
}) {
  const t = useT();
  const F = t.pins;
  const pins = usePinsApi();
  const [pending, setPending] = useState(false);
  if (!pins || !pins.canWrite || !entry) return null;
  const on = pins.isFavorite(entry);
  return (
    <ToggleButton
      size="sm"
      isSelected={on}
      isDisabled={pending}
      aria-label={F.label(subject)}
      {...(className ? { className } : {})}
      onChange={(next) => {
        setPending(true);
        void pins.setFavorite(entry, next).then((ok) => {
          setPending(false);
          notify({
            message: ok
              ? next
                ? F.added(entry.label)
                : F.removed(entry.label)
              : F.failed(entry.label),
          });
        });
      }}
    >
      <Icon name="star" size="sm" className="ath-favorite__star" aria-hidden="true" />
      {F.text}
    </ToggleButton>
  );
}
