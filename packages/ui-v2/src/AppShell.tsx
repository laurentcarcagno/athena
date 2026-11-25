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
 * Le tiroir recouvre la zone de la page (sous `breakpoint.rail-overlay`, il n'est plus à côté d'elle) : tant qu'il est là, la zone est
 * inerte, le focus et les lecteurs d'écran ne passent pas dessous. Au-dessus du seuil la zone reste utilisable.
 */
function useCovered(present: boolean): boolean {
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    if (!present || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      setCovered(false);
      return undefined;
    }
    const query = overlayQuery();
    if (!query) return undefined;
    const media = window.matchMedia(query);
    const update = () => setCovered(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [present]);
  return covered;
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
  const covered = useCovered(Boolean(drawer));
  const main = useRef<HTMLElement>(null);
  // `inert` n'est pas encore une propriété de React 18 : l'attribut est posé à la main.
  useEffect(() => {
    if (covered) main.current?.setAttribute('inert', '');
    else main.current?.removeAttribute('inert');
  }, [covered]);
  useCloseWhenWide(open, () => setOpen(false));
  const onOverlayClick = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as Element).closest('a[href]')) close();
  };
  return (
    <div className={cx('ath-shell')} data-rail={railCollapsed ? 'collapsed' : 'expanded'}>
      <a className="ath-skip-link" href="#content">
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
          <main ref={main} className="ath-shell__main" id="content" tabIndex={-1}>
            {children}
          </main>
          {drawer ? (
            <aside className="ath-shell__drawer" aria-label={drawerLabel} data-slot="drawer">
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
