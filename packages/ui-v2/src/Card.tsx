import { useId, type CSSProperties, type ReactNode } from 'react';
import { Link as AriaLink } from 'react-aria-components';
import { Counter } from './Counter';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import type { SemanticState } from './Pill';

/**
 * Largeurs d'une carte, en colonnes d'une grille de 12 (jeton `grid.columns`) : un quart, un tiers, une moitié, deux tiers, la
 * rangée. Les planches n'en emploient pas d'autres (Main : 3, 4 et 8 ; MonTravail : 4, 6 et 8).
 */
export const CARD_WIDTHS = [3, 4, 6, 8, 12] as const;
export type CardWidth = (typeof CARD_WIDTHS)[number];

/** Refuse une géométrie hors de la grille : la feuille lit ces nombres dans des propriétés locales (`--card-span`, `--card-rows`). */
function checkGeometry(width: number, rows: number): void {
  if (!(CARD_WIDTHS as readonly number[]).includes(width))
    throw new RangeError(`Largeur de carte invalide : ${width}`);
  if (rows !== 1 && rows !== 2) throw new RangeError(`Hauteur de carte invalide : ${rows}`);
}

/**
 * Le lien vers la recherche source est obligatoire (prompt § 3.3 et § 11) : le typage le dit, ce garde le dit à l'appelant en
 * JavaScript, où `source` absent donnerait un « Cannot read properties of undefined » sans nom de carte.
 */
function checkSource(card: string, title: string, href: string | undefined): void {
  if (!href)
    throw new Error(
      `${card} « ${title} » : le lien vers la recherche source est obligatoire (prompt § 3.3 et § 11).`,
    );
}

export interface DashboardGridProps {
  children: ReactNode;
  className?: string;
}

/**
 * Grille d'un tableau de bord : 12 colonnes, un intervalle de `page.grid-gap`. Sous `breakpoint.narrow` (820 px), les cartes
 * passent en une colonne, dans l'ordre du document : l'ordre de lecture et l'ordre de tabulation sont donc ceux de l'écran.
 */
export function DashboardGrid({ children, className }: DashboardGridProps) {
  return <div className={cx('ath-dashboard', className)}>{children}</div>;
}

export interface CardSource {
  /** Adresse de la recherche, du tracker ou de la vue qui produit le contenu de la carte. */
  href: string;
  /** Texte visible : « Tout voir ». Le nom accessible y ajoute le titre de la carte, pour distinguer les liens d'une même page. */
  label: string;
  /** `header` (défaut) : à droite du titre. `footer` : en pied de carte (« Tout le flux d'activité », planche Main). */
  placement?: 'header' | 'footer';
}

export interface DashboardCardProps {
  /** Titre de la carte : un intertitre, lu comme le nom de son groupe. */
  title: string;
  /** Niveau d'intertitre : 2 par défaut (la page porte le niveau 1), 3 ou 4 dans une page où les cartes sont sous une section. */
  headingLevel?: 2 | 3 | 4;
  /** Nombre d'éléments, écrit à la suite du titre (« Mes tickets 9 ») et lu avec lui. */
  count?: number | string;
  /**
   * `text` (défaut) : le nombre à la suite du titre. `pill` : une pastille (`Counter`), pour un nombre qui demande une action (« À
   * approuver 3 », planche MonTravail) ; le nombre doit alors être un entier.
   */
  countStyle?: 'text' | 'pill';
  /** Précision sous le titre (« Semaine du 16 nov. · journée de 7 h 48 »), lue avec lui. */
  subtitle?: string;
  /** Une action de la carte, à droite de l'en-tête, avant le lien source (« Soumettre », « Tout voir »). */
  action?: ReactNode;
  /**
   * Lien vers la recherche source, obligatoire (prompt § 3.3 et § 11) : le contenu de la carte est un extrait, la liste complète
   * est là. Il reste rendu pendant le chargement et dans tous les états de la carte.
   */
  source: CardSource;
  /** Colonnes occupées sur 12. 12 par défaut (la rangée entière). */
  width?: CardWidth;
  /** Rangées occupées : 2 pour une carte haute à côté de deux cartes basses (Activité récente). */
  rows?: 1 | 2;
  /** Le contenu se charge : le groupe est marqué occupé pour les technologies d'assistance. */
  busy?: boolean;
  /** Contenu : une liste, un graphique, ou l'un des états de `StateView` quand il n'y a rien à montrer. */
  children?: ReactNode;
  className?: string;
}

/**
 * Carte de tableau de bord : un groupe nommé par son titre (pas un repère de page : douze cartes feraient douze repères), un lien vers la recherche source, un contenu. Elle occupe une
 * largeur de la grille de `DashboardGrid`. Elle ne décide pas de ses états : un chargement, un vide ou une erreur se passent en
 * contenu (`Skeleton`, `EmptyState`, `ErrorState`…), la carte garde son titre et son lien.
 */
export function DashboardCard({
  title,
  headingLevel = 2,
  count,
  countStyle = 'text',
  subtitle,
  action,
  source,
  width = 12,
  rows,
  busy,
  children,
  className,
}: DashboardCardProps) {
  const ids = useId();
  const titleId = `${ids}-title`;
  const textId = `${ids}-text`;
  const linkId = `${ids}-link`;
  const subtitleId = `${ids}-subtitle`;
  const footer = (source as CardSource | undefined)?.placement === 'footer';
  const Heading = `h${headingLevel}` as 'h2' | 'h3' | 'h4';
  checkSource('DashboardCard', title, (source as CardSource | undefined)?.href);
  checkGeometry(width, rows ?? 1);
  const sourceLink = (
    <AriaLink
      className="ath-card__link"
      href={source.href}
      id={linkId}
      aria-labelledby={`${linkId} ${textId}`}
    >
      {source.label}
      <Icon name="arrow-right" size="sm" />
    </AriaLink>
  );
  return (
    <div
      role="group"
      className={cx('ath-card', className)}
      style={{ '--card-span': width, '--card-rows': rows ?? 1 } as CSSProperties}
      aria-labelledby={titleId}
      {...(subtitle ? { 'aria-describedby': subtitleId } : {})}
      aria-busy={busy ? true : undefined}
    >
      <div className="ath-card__header">
        <Heading className="ath-card__title" id={titleId}>
          <span id={textId}>{title}</span>
          {count !== undefined ? (
            <>
              {' '}
              {countStyle === 'pill' && typeof count === 'number' ? (
                <Counter className="ath-card__pill" value={count} tone="strong" />
              ) : (
                <span className="ath-card__count">{count}</span>
              )}
            </>
          ) : null}
        </Heading>
        {action ? <div className="ath-card__action">{action}</div> : null}
        {footer ? null : sourceLink}
        {subtitle ? (
          <p className="ath-card__subtitle" id={subtitleId}>
            {subtitle}
          </p>
        ) : null}
      </div>
      <div className="ath-card__body">{children}</div>
      {footer ? <div className="ath-card__footer">{sourceLink}</div> : null}
    </div>
  );
}

export interface KpiCardProps {
  /** Ce que mesure le chiffre : « Tickets bloqués ». */
  label: string;
  /** La valeur, écrite telle qu'on la lit : « 87 % », « CDR · J-18 ». */
  value: string;
  /** Une précision sous la valeur : « Dont 2 anomalies critiques ». */
  hint?: string;
  /** Teinte de la valeur. Elle renforce le libellé et ne le remplace pas : « Tickets bloqués » reste écrit. */
  tone?: SemanticState;
  /** Adresse de la recherche source, obligatoire (prompt § 3.3 et § 11) : la carte entière est ce lien. */
  href: string;
  /** Colonnes occupées sur 12. 3 par défaut (quatre cartes par rangée). */
  width?: CardWidth;
  /** Une mesure sous la valeur (`Gauge`). */
  children?: ReactNode;
  className?: string;
}

/**
 * Carte de chiffre clé : un libellé, une grande valeur, une mesure éventuelle et une précision. Toute la carte est le
 * lien vers la recherche source (`href` est obligatoire) ; son nom accessible est son contenu (libellé, valeur, précision).
 */
export function KpiCard({
  label,
  value,
  hint,
  tone,
  href,
  width = 3,
  children,
  className,
}: KpiCardProps) {
  const classes = cx(
    'ath-card',
    'ath-card--kpi',
    'ath-card--link',
    tone && `ath-card--tone-${tone}`,
    className,
  );
  checkSource('KpiCard', label, href as string | undefined);
  checkGeometry(width, 1);
  const content = (
    <>
      <span className="ath-card__kpi-label">{label}</span>
      <span className="ath-card__kpi-value">{value}</span>
      {children}
      {hint ? <span className="ath-card__kpi-hint">{hint}</span> : null}
    </>
  );
  return (
    <AriaLink className={classes} style={{ '--card-span': width } as CSSProperties} href={href}>
      {content}
    </AriaLink>
  );
}
