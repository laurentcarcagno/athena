import { cx } from './cx';

/** Les 12 noms de teinte de statut de l'API (`apps/api/src/core/hues.ts`), dans l'ordre des jetons `color.hue.*`. */
export const STATUS_TONES = [
  'gray',
  'slate',
  'blue',
  'sky',
  'teal',
  'green',
  'lime',
  'yellow',
  'orange',
  'red',
  'pink',
  'purple',
] as const;
export type StatusTone = (typeof STATUS_TONES)[number];

/** Les cinq états sémantiques des jetons `color.state.*`. « À risque » n'est pas une teinte de statut (plan, § 2). */
export const SEMANTIC_STATES = [
  'validated',
  'in-progress',
  'at-risk',
  'blocking',
  'suspect',
] as const;
export type SemanticState = (typeof SEMANTIC_STATES)[number];

interface PillBase {
  /**
   * Libellé du statut ou de l'état. Il est obligatoire : la couleur ne porte jamais seule l'information (WCAG 1.4.1), le texte
   * dit ce que la teinte suggère.
   */
  label: string;
  /** Nombre affiché après le libellé (tickets dans ce statut), en chiffres tabulaires. */
  count?: number;
  /**
   * Ce que le nombre compte, pour un lecteur d'écran (« 12 tickets »). Sans lui le nombre est lu tel quel après le libellé, ce qui
   * ne dit pas ce qu'il compte quand la pastille est seule dans un lien ou un bouton.
   */
  countLabel?: string;
  /** `filled` : aplat de la teinte (défaut). `dot` : point de la teinte, puis le libellé sur le fond de la page. */
  appearance?: 'filled' | 'dot';
  className?: string;
}

export interface StatusPillProps extends PillBase {
  /** Teinte choisie par le tracker pour ce statut. */
  tone: StatusTone;
}

export interface StatePillProps extends PillBase {
  /** État sémantique : validé, en cours, à risque, bloquant, lien suspect. */
  state: SemanticState;
}

function Pill({
  tone,
  label,
  count,
  countLabel,
  appearance = 'filled',
  className,
}: PillBase & { tone: StatusTone | SemanticState }) {
  return (
    <span
      className={cx(
        'ath-pill',
        `ath-pill--${tone}`,
        appearance === 'dot' && 'ath-pill--dot',
        className,
      )}
    >
      {appearance === 'dot' ? <span className="ath-pill__dot" aria-hidden="true" /> : null}
      <span className="ath-pill__label">{label}</span>
      {count !== undefined ? (
        countLabel ? (
          <span className="ath-pill__count">
            <span aria-hidden="true">{count}</span>
            <span className="ath-visually-hidden">{countLabel}</span>
          </span>
        ) : (
          <span className="ath-pill__count">{count}</span>
        )
      ) : null}
    </span>
  );
}

/**
 * Pastille de statut d'un ticket, dans l'une des 12 teintes que le tracker attribue à ses statuts. Le libellé est toujours écrit :
 * deux statuts peuvent partager une teinte. Elle n'est pas interactive.
 */
export function StatusPill({ tone, ...rest }: StatusPillProps) {
  return <Pill tone={tone} {...rest} />;
}

/** Pastille d'état sémantique (validé, en cours, à risque, bloquant, lien suspect) : mêmes règles que `StatusPill`. */
export function StatePill({ state, ...rest }: StatePillProps) {
  return <Pill tone={state} {...rest} />;
}
