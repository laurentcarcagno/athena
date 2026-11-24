import { useId, type ReactNode } from 'react';
import { Link } from 'react-aria-components';
import { IconButton } from './Button';
import { Counter } from './Counter';
import { cx } from './cx';
import { Icon, type IconName } from './icons/Icon';
import { Logo } from './Logo';
import { Tooltip } from './Tooltip';

/** Une entrée du rail : un lien vers un écran livré. Une entrée sans écran n'est jamais passée par l'appelant (règle 7 du plan). */
export interface RailLinkEntry {
  kind: 'link';
  id: string;
  label: string;
  href: string;
  /** Chaque entrée a son pictogramme : le rail replié ne montre que lui. */
  icon: IconName;
  /**
   * Clé d'un projet ou d'un ticket (`SAT1`, `SAT1-REQ-0042`), écrite en police à chasse fixe devant le libellé (planche MonTravail).
   * Si elle est le libellé même, elle l'est seule. Replié, elle se masque avec le libellé et reste lue.
   */
  identifier?: string;
  /** Nombre à droite du libellé (non lus). Texte, jamais la seule marque de l'entrée. */
  count?: number;
  /** `strong` : pastille pleine (non lus) ; `quiet` : nombre seul. */
  countTone?: 'strong' | 'quiet';
  /** Texte lu à la place du nombre (« 5 non lus »). */
  countLabel?: string;
  /** Page courante : `aria-current="page"`, un fond et une graisse. */
  current?: boolean;
  /** Retrait d'un tracker sous le titre de son groupe. */
  nested?: boolean;
}

/** Titre d'un groupe de trackers (« Ingénierie ») : du texte dans la liste, pas un lien. */
export interface RailHeadingEntry {
  kind: 'heading';
  id: string;
  label: string;
}

export type RailEntry = RailLinkEntry | RailHeadingEntry;

export interface RailSectionSpec {
  id: string;
  /** Titre du groupe (« Favoris », « Projet SAT1 »). Il nomme la liste ; replié, il n'est plus visible mais reste lu. */
  label?: string;
  /** Clé écrite dans le titre (« SAT1 » de « Projet SAT1 ») : elle s'écrit en police à chasse fixe, comme devant une entrée. */
  identifier?: string;
  entries: readonly RailEntry[];
}

export interface RailBrand {
  name: string;
  /** Précision sous le nom : la personne connectée et son rôle (« Laurent · Chef de projet », planche MonTravail). */
  tagline?: string;
  /** Adresse de l'accueil : le logo et le nom y mènent. */
  href?: string;
  /** Nom accessible du lien, qui annonce sa destination (« Athena : Mon travail ») ; sans lui, le contenu du lien. */
  label?: string;
}

export interface RailProps {
  /** Nom du repère de navigation (« Navigation principale »). */
  label: string;
  brand: RailBrand;
  sections: readonly RailSectionSpec[];
  /** Groupes collés en bas du rail, après l'emplacement des plugins (Administration). */
  footerSections?: readonly RailSectionSpec[];
  /** Contenu de l'emplacement `menuItem` des plugins (B-02) : vide aujourd'hui, mais l'emplacement existe toujours. */
  pluginSlot?: ReactNode;
  /** Après les groupes : chargement du rail ou panne de lecture des modules. */
  status?: ReactNode;
  /** Replié en icônes. */
  collapsed?: boolean;
  /** Sans lui, le rail n'a pas de bouton de repli (le rail en superposition). */
  onCollapsedChange?: (collapsed: boolean) => void;
  collapseLabel?: string;
  expandLabel?: string;
  className?: string;
}

function Entry({ entry, collapsed }: { entry: RailEntry; collapsed: boolean }) {
  if (entry.kind === 'heading')
    return (
      <li className="ath-rail__subhead">
        <span>{entry.label}</span>
      </li>
    );
  const link = (
    <Link
      href={entry.href}
      className={cx('ath-rail__link', entry.nested && 'ath-rail__link--nested')}
      {...(entry.current ? { 'aria-current': 'page' as const } : {})}
    >
      <Icon name={entry.icon} />
      {entry.identifier ? <span className="ath-rail__key">{entry.identifier}</span> : null}
      {entry.identifier !== entry.label ? (
        <span className="ath-rail__label">{entry.label}</span>
      ) : null}
      {entry.count !== undefined ? (
        <Counter
          className="ath-rail__count"
          value={entry.count}
          tone={entry.countTone ?? 'quiet'}
          {...(entry.countLabel ? { label: entry.countLabel } : {})}
        />
      ) : null}
    </Link>
  );
  return (
    <li>
      {collapsed ? (
        <Tooltip label={entry.label} placement="end">
          {link}
        </Tooltip>
      ) : (
        link
      )}
    </li>
  );
}

/** Le titre d'un groupe, avec sa clé en police à chasse fixe quand il en porte une. */
function titleOf(section: RailSectionSpec): ReactNode {
  const { label = '', identifier } = section;
  const at = identifier ? label.lastIndexOf(identifier) : -1;
  if (!identifier || at < 0) return label;
  return (
    <>
      {label.slice(0, at)}
      <span className="ath-rail__title-key" translate="no">
        {identifier}
      </span>
      {label.slice(at + identifier.length)}
    </>
  );
}

function Section({ section, collapsed }: { section: RailSectionSpec; collapsed: boolean }) {
  const titleId = useId();
  return (
    <div className="ath-rail__section">
      {section.label ? (
        <p className="ath-rail__title" id={titleId}>
          {titleOf(section)}
        </p>
      ) : null}
      <ul className="ath-rail__list" {...(section.label ? { 'aria-labelledby': titleId } : {})}>
        {section.entries.map((entry) => (
          <Entry key={entry.id} entry={entry} collapsed={collapsed} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Rail de navigation : le même partout (plan § 2). Le logo et le nom de l'instance en tête, les groupes d'entrées, l'emplacement des
 * plugins, puis les groupes du bas. Déplié (`rail.width`, 232 px) il montre le libellé de chaque entrée ; replié (`rail.width-collapsed`,
 * 56 px) il ne montre que les pictogrammes, avec une info-bulle, et chaque lien garde son nom accessible. La page courante est dite
 * par `aria-current`, un fond ET une graisse : la teinte ne la porte pas seule.
 *
 * Le rail ne décide de rien : il montre ce qu'on lui passe. Filtrer par rôle, par module et par droit, et ne pas montrer ce qui n'est
 * pas livré, est le travail de l'application (`apps/web-v2/src/shell/rail-model.ts`).
 */
export function Rail({
  label,
  brand,
  sections,
  footerSections = [],
  pluginSlot,
  status,
  collapsed = false,
  onCollapsedChange,
  collapseLabel,
  expandLabel,
  className,
}: RailProps) {
  const brandContent = (
    <>
      <Logo />
      <span className="ath-rail__brand-text">
        <span className="ath-rail__brand-name">{brand.name}</span>
        {brand.tagline ? <span className="ath-rail__brand-tagline">{brand.tagline}</span> : null}
      </span>
    </>
  );
  return (
    <nav
      aria-label={label}
      className={cx('ath-rail', collapsed && 'ath-rail--collapsed', className)}
      data-collapsed={collapsed ? '' : undefined}
    >
      {brand.href ? (
        <Link
          href={brand.href}
          className="ath-rail__brand"
          {...(brand.label ? { 'aria-label': brand.label } : {})}
        >
          {brandContent}
        </Link>
      ) : (
        <div className="ath-rail__brand">{brandContent}</div>
      )}
      <div className="ath-rail__body">
        {sections.map((section) => (
          <Section key={section.id} section={section} collapsed={collapsed} />
        ))}
        {status}
        <div className="ath-rail__slot" data-slot="menuItem">
          {pluginSlot}
        </div>
      </div>
      <div className="ath-rail__foot">
        {footerSections.map((section) => (
          <Section key={section.id} section={section} collapsed={collapsed} />
        ))}
        {onCollapsedChange && collapseLabel && expandLabel ? (
          <IconButton
            className="ath-rail__toggle"
            icon={collapsed ? 'panel-left-open' : 'panel-left-close'}
            label={collapsed ? expandLabel : collapseLabel}
            onPress={() => onCollapsedChange(!collapsed)}
          />
        ) : null}
      </div>
    </nav>
  );
}
