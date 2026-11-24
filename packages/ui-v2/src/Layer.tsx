import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Overlay, UNSAFE_PortalProvider, mergeProps, useDialog, useOverlay } from 'react-aria';
import { ariaHideOutside } from 'react-aria/private/overlays/ariaHideOutside';
import { cx } from './cx';

/**
 * Couche modale de la modale et du tiroir : un voile plein écran, un panneau, le focus piégé puis restitué, `Échap` et l'appui sur
 * le voile qui ferment.
 *
 * On n'emploie ni `Modal` ni `ModalOverlay` de React Aria Components : ils appellent `usePreventScroll`, qui injecte sur iOS une
 * balise `<style>` refusée par la CSP de production (voir `csp.ts`, `csp.test.ts`). Les briques qui restent sont celles dont ils
 * sont faits, moins le blocage du défilement et le masquage du reste de la page :
 *
 * - `Overlay` : le portail dans `<body>` et un `FocusScope` qui restitue le focus à l'élément qui l'avait à l'ouverture ;
 * - `useDialog` : le rôle, le nom (le titre ou `aria-label`) et le focus de départ ; il demande à `Overlay` de piéger le focus ;
 * - `useOverlay` : `Échap` et l'appui à l'extérieur, pour la seule couche du dessus (un menu ouvert dans la modale se ferme d'abord) ;
 * - `ariaHideOutside` : tout le reste de la page reçoit `aria-hidden` tant que la couche est ouverte (et les éléments ajoutés
 *   ensuite hors de la couche aussi), ce que `aria-modal` seul ne garantit pas selon les lecteurs d'écran. Il n'ajoute aucune
 *   balise `<style>` et ne pose pas `inert` : le voile bloque déjà le pointeur et le focus est piégé. Les portails ouverts depuis
 *   le panneau (liste d'un `Select`, `MenuButton`, `Popover`, autre modale) se posent dans la couche (`UNSAFE_PortalProvider`) : sans
 *   cela ils atterriraient dans `<body>` et seraient masqués à leur tour.
 *
 * Le défilement de la page est bloqué par un attribut sur la racine, que la feuille de style lit (`data-ath-scroll-locked`). L'essai
 * avec VoiceOver iOS et NVDA reste à faire (voir D-22).
 */
export type LayerRole = 'dialog' | 'alertdialog';

type DialogAria = ReturnType<typeof useDialog>;

export interface LayerParts {
  /** À poser sur le titre visible du panneau : il en devient le nom accessible. */
  titleProps: DialogAria['titleProps'];
  /** À poser sur le texte d'une boîte d'alerte : il en devient la description. */
  contentProps: DialogAria['contentProps'];
  /**
   * Le panneau, ou `null` au premier rendu : un enfant est monté avant que le panneau soit attaché, il le reçoit au rendu suivant
   * (avant l'affichage). Le tiroir y lit ses mesures.
   */
  panel: HTMLDivElement | null;
}

export interface LayerProps {
  /** `rail` : le rail de navigation en superposition, au bord gauche (sous `breakpoint.rail-overlay`). */
  variant: 'modal' | 'drawer' | 'rail';
  isOpen: boolean;
  onClose: () => void;
  /** L'appui sur le voile ferme. */
  isDismissable: boolean;
  role?: LayerRole;
  /** Nom du panneau quand il n'a pas de titre visible. */
  'aria-label'?: string;
  'aria-describedby'?: string;
  /** Classes et attributs du panneau. */
  panelClassName: string;
  panelProps?: DialogAria['dialogProps'];
  /** Classe du voile, en plus de celle de la variante. */
  className?: string | undefined;
  children: (parts: LayerParts) => ReactNode;
}

/** Nombre de couches ouvertes : la page reste bloquée tant qu'il en reste une. */
let locks = 0;

/** Bloque le défilement de la page pendant que la couche est montée. Un attribut, que `base.css` lit : aucun style écrit ici. */
function useScrollLock(): void {
  useEffect(() => {
    const root = document.documentElement;
    locks += 1;
    root.setAttribute('data-ath-scroll-locked', '');
    return () => {
      locks -= 1;
      if (locks === 0) root.removeAttribute('data-ath-scroll-locked');
    };
  }, []);
}

const TOAST_REGION = '[data-react-aria-top-layer]';

/** Les couches ouvertes, la plus récente en dernier : celle du dessus seule reprend le focus au retour des toasts. */
const stack: object[] = [];

/**
 * `F6` mène du panneau à la région des toasts (`data-react-aria-top-layer`, qui reste visible aux lecteurs d'écran) : le piège de
 * focus ne laisse pas `Tab` l'atteindre, et un message avec une action (« Annuler ») doit rester utilisable. L'élément qui avait le
 * focus est retenu (`from`) : `F6` ou `Maj F6` depuis la région le lui rend (`useReturnFromToasts`).
 */
function goToToasts(
  event: KeyboardEvent<HTMLElement>,
  from: { current: HTMLElement | null },
): void {
  if (event.key !== 'F6') return;
  const target = document.querySelector<HTMLElement>(
    `${TOAST_REGION} [tabindex], ${TOAST_REGION} button`,
  );
  if (!target) return;
  event.preventDefault();
  from.current = event.target as HTMLElement;
  target.focus();
}

/**
 * Le retour de la région des toasts au panneau : `F6` et `Maj F6` y rendent le focus à ce qui l'avait (sinon au panneau). Sans lui,
 * le focus restait dans la région, que le gestionnaire de repères de React Aria ne quittait pas (un seul repère visible). L'écoute
 * est en capture et arrête l'événement, pour passer avant ce gestionnaire.
 */
function useReturnFromToasts(
  from: { current: HTMLElement | null },
  panel: { current: HTMLElement | null },
): void {
  useEffect(() => {
    const me = {};
    stack.push(me);
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'F6') return;
      if (!(event.target as Element | null)?.closest?.(TOAST_REGION)) return;
      // Un tiroir et une modale empilés écoutent tous deux : seule la couche du dessus rend le focus.
      if (stack[stack.length - 1] !== me) return;
      const back = from.current?.isConnected ? from.current : panel.current;
      if (!back) return;
      event.preventDefault();
      event.stopPropagation();
      back.focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      stack.splice(stack.indexOf(me), 1);
    };
  }, [from, panel]);
}

function LayerBody({
  variant,
  onClose,
  isDismissable,
  role,
  panelClassName,
  panelProps,
  className,
  children,
  ...labels
}: Omit<LayerProps, 'isOpen'>) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const attachPanel = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node;
    setPanel(node);
  }, []);
  const layerRef = useRef<HTMLDivElement>(null);
  const beforeToasts = useRef<HTMLElement | null>(null);
  useReturnFromToasts(beforeToasts, panelRef);
  const { overlayProps, underlayProps } = useOverlay(
    { isOpen: true, onClose, isDismissable },
    panelRef,
  );
  const { dialogProps, titleProps, contentProps } = useDialog(
    { ...(role ? { role } : {}), ...labels },
    panelRef,
  );
  useScrollLock();
  // Le reste de la page est masqué aux lecteurs d'écran ; la couche (voile, panneau et ce qui s'y ouvre) reste visible, et le masque
  // est levé à la fermeture.
  useLayoutEffect(() => {
    const layer = layerRef.current;
    return layer ? ariaHideOutside([layer]) : undefined;
  }, []);
  return (
    <div
      {...underlayProps}
      // Un appui sur le voile ne prend pas le focus : le panneau le garde, et `Échap` y reste entendu (Chromium blurrait sinon).
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) event.preventDefault();
      }}
      ref={layerRef}
      className={cx('ath-layer', `ath-layer--${variant}`, className)}
    >
      {/* Les listes, menus et autres modales ouverts depuis le panneau se posent dans la couche, non dans `<body>` : ils restent
          visibles aux lecteurs d'écran et leur appui n'est pas pris pour un appui à l'extérieur. */}
      <UNSAFE_PortalProvider getContainer={() => layerRef.current}>
        <div
          {...mergeProps(overlayProps, dialogProps, panelProps ?? {}, {
            onKeyDown: (event: KeyboardEvent<HTMLElement>) => goToToasts(event, beforeToasts),
          })}
          ref={attachPanel}
          aria-modal="true"
          className={panelClassName}
        >
          {children({ titleProps, contentProps, panel })}
        </div>
      </UNSAFE_PortalProvider>
    </div>
  );
}

/** La couche, montée à l'ouverture seulement : fermée, elle ne rend rien et ne bloque rien. */
export function Layer({ isOpen, ...props }: LayerProps) {
  if (!isOpen) return null;
  return (
    <Overlay>
      <LayerBody {...props} />
    </Overlay>
  );
}
