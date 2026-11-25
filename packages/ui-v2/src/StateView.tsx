import { useId, type ReactNode } from 'react';
import { Button, ButtonLink, type ButtonVariant } from './Button';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/paths';

/**
 * Famille d'états d'une vue (plan, règle 6) : chargement (`Skeleton`), vide (`EmptyState`), erreur (`ErrorState`), interdit
 * (`ForbiddenState`), hors ligne (`OfflineState`) et partiel (`PartialNotice`). L'état « prêt » est le contenu lui-même.
 *
 * Règles communes : chaque état a un pictogramme de forme propre et un texte (la couleur ne porte jamais seule le sens), un titre
 * qui dit ce qui se passe, un message qui dit quoi faire, et une action nommée par un verbe et son objet (« Créer un ticket »,
 * « Réessayer le chargement »). Les textes viennent de l'appelant : ce paquet n'en contient aucun.
 */

/** Action proposée par un état : un bouton qui agit, ou un lien qui mène ailleurs. Son libellé est un verbe et son objet. */
export type StateAction = { label: string; variant?: ButtonVariant } & (
  | { onPress: () => void; href?: undefined }
  | { href: string; onPress?: undefined }
);

function ActionButton({ action, compact }: { action: StateAction; compact: boolean | undefined }) {
  const size = compact ? 'sm' : 'md';
  const variant = action.variant ?? 'secondary';
  return action.href !== undefined ? (
    <ButtonLink href={action.href} variant={variant} size={size}>
      {action.label}
    </ButtonLink>
  ) : (
    <Button onPress={action.onPress} variant={variant} size={size}>
      {action.label}
    </Button>
  );
}

interface StateBase {
  /** Ce qui se passe, en une phrase courte : « Aucun ticket ne correspond », « Chargement impossible ». */
  title: string;
  /** Pourquoi, et quoi faire. */
  message?: string;
  /** Dans une carte ou un panneau : aligné à gauche, marge réduite, boutons à la taille discrète. */
  compact?: boolean | undefined;
  /** Fait du titre un intertitre de ce niveau ; sans lui, c'est un paragraphe (la carte ou la page porte déjà son intertitre). */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  className?: string;
}

interface StateShellProps extends StateBase {
  kind: 'empty' | 'error' | 'forbidden' | 'offline';
  icon: IconName;
  role?: 'alert' | 'status';
  children?: ReactNode;
  actions?: ReactNode;
}

function StateShell({
  kind,
  icon,
  role,
  title,
  message,
  compact,
  headingLevel,
  className,
  children,
  actions,
}: StateShellProps) {
  const Title = headingLevel ? (`h${headingLevel}` as 'h2') : 'p';
  return (
    <div
      className={cx('ath-state', `ath-state--${kind}`, compact && 'ath-state--compact', className)}
      role={role}
    >
      <Icon name={icon} size="lg" className="ath-state__icon" />
      <div className="ath-state__body">
        <Title className="ath-state__title">{title}</Title>
        {message ? <p className="ath-state__message">{message}</p> : null}
        {children}
        {actions ? <div className="ath-state__actions">{actions}</div> : null}
      </div>
    </div>
  );
}

export interface EmptyStateProps extends StateBase {
  /** L'action qui remplit la vue. Obligatoire : un vide sans suite est une impasse. Un filtre sans résultat propose de l'effacer. */
  action: StateAction;
  /** `inbox` par défaut. */
  icon?: IconName;
}

/** Vue sans contenu : dit pourquoi elle est vide, et propose l'action nommée qui la remplit. */
export function EmptyState({ action, icon = 'inbox', compact, ...props }: EmptyStateProps) {
  return (
    <StateShell
      {...props}
      compact={compact}
      kind="empty"
      icon={icon}
      actions={<ActionButton action={action} compact={compact} />}
    />
  );
}

export interface ErrorStateProps extends StateBase {
  /** Relance le chargement. Sans elle, le message dit quoi faire (recharger la page, prévenir un administrateur). */
  retry?: StateAction;
  /** Identifiant à donner au support, en police à chasse fixe : « Référence » et `7f3a-91c2`. */
  reference?: { label: string; value: string };
}

/**
 * Le chargement a échoué. Le message dit ce qui s'est passé et comment s'en sortir, sans s'excuser. Annoncé à son apparition
 * (`role="alert"`) : à utiliser quand l'erreur survient pendant la session, pas pour douze cartes d'un coup au premier affichage.
 */
export function ErrorState({ retry, reference, compact, ...props }: ErrorStateProps) {
  return (
    <StateShell
      {...props}
      compact={compact}
      kind="error"
      icon="alert-circle"
      role="alert"
      actions={retry ? <ActionButton action={retry} compact={compact} /> : null}
    >
      {reference ? (
        <p className="ath-state__reference">
          {reference.label} <code>{reference.value}</code>
        </p>
      ) : null}
    </StateShell>
  );
}

export interface ForbiddenStateProps extends StateBase {
  /** Intitulé de la liste : « Qui peut agir ». */
  whoLabel: string;
  /** Les rôles ou les personnes qui peuvent débloquer la situation : au moins un. « Chef de projet », « Alice Martin ». */
  whoCanAct: readonly [string, ...string[]];
  /** Demander l'accès, quand l'application sait le faire. */
  request?: StateAction;
}

function WhoCanAct({ label, items }: { label: string; items: readonly string[] }) {
  const id = `${useId()}-who`;
  return (
    <div className="ath-state__who">
      <p className="ath-state__who-label" id={id}>
        {label}
      </p>
      <ul className="ath-state__who-list" aria-labelledby={id}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * La personne n'a pas le droit. L'état ne dit pas seulement « interdit » : il nomme qui peut agir, pour que le refus ait une
 * suite. Une entrée de navigation qui mène ici ne devrait pas exister (plan, règle 7) ; l'état couvre l'adresse saisie à la main.
 */
export function ForbiddenState({
  whoLabel,
  whoCanAct,
  request,
  compact,
  ...props
}: ForbiddenStateProps) {
  return (
    <StateShell
      {...props}
      compact={compact}
      kind="forbidden"
      icon="lock"
      actions={request ? <ActionButton action={request} compact={compact} /> : null}
    >
      <WhoCanAct label={whoLabel} items={whoCanAct} />
    </StateShell>
  );
}

export interface OfflineStateProps extends StateBase {
  /** Moment de la dernière donnée reçue, déjà mis en forme : « Données du 24 nov. à 09:12 ». */
  lastSync?: string;
  retry?: StateAction;
}

/** Pas de réseau : les données affichées, s'il y en a, sont celles du dernier chargement. Annoncé poliment (`role="status"`). */
export function OfflineState({ lastSync, retry, compact, ...props }: OfflineStateProps) {
  return (
    <StateShell
      {...props}
      compact={compact}
      kind="offline"
      icon="wifi-off"
      role="status"
      actions={retry ? <ActionButton action={retry} compact={compact} /> : null}
    >
      {lastSync ? <p className="ath-state__reference">{lastSync}</p> : null}
    </StateShell>
  );
}

export interface OfflineBannerProps {
  /** Ce qui se passe : « Vous êtes hors ligne. » */
  title: string;
  /** Ce qui reste vrai et quoi faire : « Les données affichées datent de 09:12. Elles se mettront à jour au retour du réseau. » */
  message?: string;
  /** Réessaie la connexion, quand l'application sait le faire. */
  retry?: StateAction;
  /**
   * `true` (défaut) : le bandeau est lui-même la région `status`. `false` : l'appelant le pose dans une région vive qu'il garde
   * toujours dans la page (une région insérée déjà remplie n'est souvent pas lue ; un texte qui arrive dans une région présente l'est).
   */
  announce?: boolean;
  className?: string;
}

/**
 * Bandeau « hors ligne » : une bande sur toute la largeur de la page, sous la barre haute, tant que le réseau manque. Il ne remplace
 * pas le contenu (les données déjà lues restent affichées) : il dit seulement qu'elles peuvent être périmées. Neutre, comme l'état
 * hors ligne : ce n'est pas un jugement sur les données. Annoncé poliment (`role="status"`) à son apparition et à sa disparition
 * (le texte change), jamais en alerte.
 */
export function OfflineBanner({
  title,
  message,
  retry,
  announce = true,
  className,
}: OfflineBannerProps) {
  return (
    <div className={cx('ath-banner', className)} {...(announce ? { role: 'status' } : {})}>
      <div className="ath-banner__body">
        <Icon name="wifi-off" />
        <p className="ath-banner__text">
          <span className="ath-banner__title">{title}</span>
          {message ? ` ${message}` : null}
        </p>
      </div>
      {retry ? <ActionButton action={retry} compact /> : null}
    </div>
  );
}

export interface PartialNoticeProps {
  /** Ce qui manque et ce qui reste lisible : « 3 cartes sur 4 chargées. Les jalons n'ont pas répondu. » */
  message: string;
  /** Recharge uniquement ce qui manque. */
  retry?: StateAction;
  className?: string;
}

/**
 * Avis « partiel » : le contenu est affiché mais incomplet. Il se pose au-dessus de ce qui a été chargé, ne le remplace pas, et
 * propose de recharger le reste. Le pictogramme (triangle) et le texte portent le sens, la teinte ambre le renforce.
 */
export function PartialNotice({ message, retry, className }: PartialNoticeProps) {
  return (
    <div className={cx('ath-notice', className)} role="status">
      {/* Le pictogramme et le texte restent sur la même ligne : à court de place, c'est l'action qui passe dessous. */}
      <div className="ath-notice__line">
        <Icon name="alert-triangle" />
        <span className="ath-notice__text">{message}</span>
      </div>
      {retry ? <ActionButton action={retry} compact /> : null}
    </div>
  );
}

export interface SkeletonProps {
  /** Ce qui se charge, lu par les technologies d'assistance : « Chargement des tickets ». Les formes, elles, sont masquées. */
  label: string;
  /** `lines` : des lignes de texte (3 par défaut). `block` : une zone pleine (graphique). `circle` : un avatar. */
  shape?: 'lines' | 'block' | 'circle';
  /** Nombre de lignes, de 1 à 12 ; la dernière est plus courte. */
  lines?: number;
  className?: string;
}

const MAX_LINES = 12;
const DEFAULT_LINES = 3;

/**
 * Squelette de chargement : des formes grises à la taille de ce qui va s'afficher, qui respirent doucement tant que le mouvement
 * est permis. Un lecteur d'écran lit `label` ; la carte qui le contient se marque `busy`.
 */
export function Skeleton({
  label,
  shape = 'lines',
  lines = DEFAULT_LINES,
  className,
}: SkeletonProps) {
  const count = Math.min(
    MAX_LINES,
    Math.max(1, Math.round(Number.isFinite(lines) ? lines : DEFAULT_LINES)),
  );
  return (
    <div className={cx('ath-skeleton', className)} role="status">
      <span className="ath-visually-hidden">{label}</span>
      {shape === 'lines' ? (
        Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            className="ath-skeleton__shape ath-skeleton__shape--line"
            aria-hidden="true"
          />
        ))
      ) : (
        <span className={`ath-skeleton__shape ath-skeleton__shape--${shape}`} aria-hidden="true" />
      )}
    </div>
  );
}
