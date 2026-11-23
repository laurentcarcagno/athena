// Fichier conforme : seules des propriétés personnalisées dans style, des jetons pour le reste.
import type { CSSProperties } from 'react';

export function Good({ ratio, hue }: { ratio: number; hue: string }) {
  const el = document.body;
  el.style.setProperty('--ratio', String(ratio));
  return (
    <div
      className="card"
      style={{ '--ratio': ratio, [`--hue`]: hue } as CSSProperties}
      data-token={`var(--ath-color-hue-${hue}-bg)`}
    >
      <svg fill="currentColor" stroke="none" />
    </div>
  );
}
