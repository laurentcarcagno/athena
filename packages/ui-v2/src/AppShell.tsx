import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { IconButton } from './Button';
import { cx } from './cx';
import { Layer } from './Layer';

export interface AppShellProps {
  /** Le bandeau de marquage (`MarkingBanner`), fixe en haut de la fenêtre. Absent : aucune instance marquée. */
  marking?: ReactNode;
  /**
   * Le rail, rendu deux fois au plus : en ligne (`overlay: false`, à gauche de la page) et, sous `breakpoint.rail-overlay`, dans une
   * couche ouverte par le bouton de menu (`overlay: true`, sans bouton de repli).
   */
  rail: (context: { overlay: boolean }) => ReactNode;
  /** Replié en icônes : la colonne du rail passe de `rail.width` à `rail.width-collapsed`. */
  railCollapsed?: boolean;
  /** Contenu de la barre haute (`TopBar`) : fil d'Ariane, recherche, créer, chronomètre, cloche, profil. */
  bar?: ReactNode;
  /** L'emplacement du tiroir de détail (L20), à droite de la zone, fixé à côté d'elle. Vide : il n'occupe aucune place. */
  drawer?: ReactNode;
  /** Nom du tiroir quand il est présent (« Détail »). */
  drawerLabel?: string;
  /** Région des toasts et autres éléments sans place propre (`ToastRegion`) : elle se pose hors de la grille. */
  overlays?: ReactNode;
  labels: {
    /** Lien d'évitement (« Aller au contenu »). */
    skip: string;
    /** Bouton de la barre qui ouvre le rail en superposition (« Ouvrir le menu »). */
    openMenu: string;
    /** Nom de la couche du rail en superposition (« Menu » : le repère du rail lui-même s'appelle « Navigation principale »). */
    menu: string;
  };
  /** La zone de la page : le contenu de l'écran. Elle porte `id="content"`, cible du lien d'évitement. */
  children: ReactNode;
}

/** `(max-width: 1024px)` : la valeur du jeton `breakpoint.rail-overlay`, lue sur la racine (une variable CSS ne s'emploie pas dans un média). */
function overlayQuery(): string | null {
  if (typeof document === 'undefined') return null;
  const width = getComputedStyle(document.documentElement)
    .getPropertyValue('--ath-breakpoint-rail-overlay')
    .trim();
  return width ? `(max-width: ${width})` : null;
}

/** Ferme le rail en superposition quand la fenêtre redevient assez large pour le rail en ligne. */
function useCloseWhenWide(open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open || typeof window === 'undefined' || typeof window.matchMedia !== 'function')
      return undefined;
    const query = overlayQuery();
    if (!query) return undefined;
    const media = window.matchMedia(query);
    const onChange = () => {
      if (!media.matches) close();
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [open, close]);
}

/**
 * La fenêtre est plus étroite que `breakpoint.rail-overlay` : le tiroir recouvre la zone de la page au lieu d'être à côté d'elle. Lu à
 * la construction (pas après un premier rendu) : la zone est inerte dès le rendu où le tiroir est là, et cesse de l'être dans le rendu
 * où il s'en va, avant que le tiroir rende le focus à la page.
 */
function useNarrow(): boolean {
  const query = overlayQuery();
  const media = () =>
    query && typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query)
      : null;
  const [narrow, setNarrow] = useState(() => media()?.matches ?? false);
  useEffect(() => {
    const list = media();
    if (!list) return undefined;
    const update = () => setNarrow(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
    // La requête est celle du jeton, lue une fois : elle ne change pas pendant la vie de la coque.
  }, [query]);
  return narrow;
}

/**
 * Coque de l'application : la mise en page, rien d'autre. Le bandeau de marquage en haut de la fenêtre (en haut seulement : décision
 * de l'utilisateur, validation de L16), puis le rail à gauche, la barre haute, la zone de la page et l'emplacement du tiroir à droite.
 * Seule la zone défile : le rail, la barre et le bandeau restent en place.
 *
 * Sous `breakpoint.rail-overlay` (1024 px) le rail en ligne disparaît et la barre montre un bouton de menu : le rail s'ouvre alors en
 * superposition, sur un voile (focus piégé, `Échap`, appui sur le voile, retour du focus au bouton). Un clic sur un lien du rail le
 * referme. La zone de la page porte `id="content"` : le lien d'évitement y mène.
 */
export function AppShell({
  marking,
  rail,
  railCollapsed = false,
  bar,
  drawer,
  drawerLabel,
  overlays,
  labels,
  children,
}: AppShellProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // Tant que le tiroir recouvre la page (fenêtre étroite), la zone est inerte : le focus et les lecteurs d'écran ne passent pas dessous.
  // `inert` n'est pas encore une propriété de React 18 : l'attribut est écrit par le rendu même, pas après lui.
  const narrow = useNarrow();
  const covered = narrow && Boolean(drawer);
  const main = useRef<HTMLElement>(null);
  const aside = useRef<HTMLElement>(null);
  // La fenêtre se rétrécit avec le focus dans la zone : il passe dans le tiroir (il ne reste pas sur un élément devenu inerte).
  useEffect(() => {
    if (!covered || !main.current?.contains(document.activeElement)) return;
    const target = aside.current?.querySelector<HTMLElement>('[tabindex="-1"]') ?? aside.current;
    target?.focus({ preventScroll: true });
  }, [covered]);
  useCloseWhenWide(open, () => setOpen(false));
  const onOverlayClick = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as Element).closest('a[href]')) close();
  };
  return (
    <div className={cx('ath-shell')} data-rail={railCollapsed ? 'collapsed' : 'expanded'}>
      <a className="ath-skip-link" href={covered ? '#detail' : '#content'}>
        {labels.skip}
      </a>
      {marking ? <div className="ath-shell__marking">{marking}</div> : null}
      <div className="ath-shell__rail">{rail({ overlay: false })}</div>
      <div className="ath-shell__column">
        <header className="ath-shell__bar">
          <IconButton
            className="ath-shell__menu"
            icon="menu"
            label={labels.openMenu}
            onPress={() => setOpen(true)}
          />
          {bar}
        </header>
        <div className="ath-shell__body">
          <main
            ref={main}
            className="ath-shell__main"
            id="content"
            tabIndex={-1}
            {...(covered ? ({ inert: '' } as Record<string, string>) : {})}
          >
            {children}
          </main>
          {drawer ? (
            <aside
              ref={aside}
              id="detail"
              tabIndex={-1}
              className="ath-shell__drawer"
              aria-label={drawerLabel}
              data-slot="drawer"
            >
              {drawer}
            </aside>
          ) : null}
        </div>
      </div>
      <Layer
        variant="rail"
        isOpen={open}
        onClose={close}
        isDismissable
        aria-label={labels.menu}
        panelClassName="ath-shell__overlay"
      >
        {() => (
          // Le clic remonte du lien au conteneur, qui n'est pas un contrôle : le lien reste le seul élément actionnable.
          <div className="ath-shell__overlay-body" onClickCapture={onOverlayClick}>
            {rail({ overlay: true })}
          </div>
        )}
      </Layer>
      {overlays}
    </div>
  );
}
