import {
  forwardRef,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { mergeProps, useMove } from 'react-aria';
import { IconButton } from './Button';
import { Layer } from './Layer';

export interface DrawerProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Nom du tiroir (« Détail de SAT1-REQ-0042 ») : il n'a pas de titre imposé, le contenu écrit le sien. */
  label: string;
  /** Nom du bouton qui ferme (« Fermer »). */
  closeLabel: string;
  /** Nom de la poignée de redimensionnement (« Largeur du tiroir »). */
  resizeLabel: string;
  /** Touche qui ferme, écrite dans l'info-bulle du bouton Fermer (« Échap »). */
  closeShortcut?: string;
  /** Valeur de `aria-keyshortcuts` du bouton Fermer, au format standard (`Escape`) : elle ne se traduit pas, le texte de `closeShortcut` si. */
  closeKeyShortcuts?: string;
  /** À gauche de l'en-tête : la clé et la version du ticket. */
  header?: ReactNode;
  /** À droite de l'en-tête, avant le bouton Fermer : précédent, suivant, ouvrir en pleine page. */
  actions?: ReactNode;
  /**
   * Largeur en pixels, entre `drawer.width` (480) et `drawer.width-max` (720) ; plus étroit, l'écran la borne. Sans elle le tiroir
   * garde sa largeur par défaut. Le tiroir tient sa largeur tant qu'il est monté : l'appelant la conserve (`onWidthChange`) pour la
   * retrouver d'une ouverture à l'autre, ou d'une session à l'autre.
   */
  width?: number;
  defaultWidth?: number;
  onWidthChange?: (width: number) => void;
  /** L'appui sur le voile ferme le tiroir. Par défaut oui. */
  isDismissable?: boolean;
  children: ReactNode | ((close: () => void) => ReactNode);
}

interface Bounds {
  min: number;
  max: number;
  step: number;
}

/** Valeur en pixels d'un jeton de dimension, lue sur l'élément : la largeur du tiroir suit le thème, jamais un nombre écrit ici. */
function tokenPx(element: Element, name: string): number {
  return Number.parseFloat(getComputedStyle(element).getPropertyValue(name));
}

/**
 * Bornes du redimensionnement : `drawer.width` à `drawer.width-max`, sans dépasser l'écran. Hors d'un navigateur qui a les jetons
 * (ou si l'écran est plus étroit que le minimum), il n'y en a pas : le tiroir n'est pas redimensionnable.
 */
function useBounds(panel: HTMLElement | null): Bounds | null {
  const [bounds, setBounds] = useState<Bounds | null>(null);
  useLayoutEffect(() => {
    if (!panel) return undefined;
    const measure = () => {
      const min = tokenPx(panel, '--ath-drawer-width');
      const cap = tokenPx(panel, '--ath-drawer-width-max');
      const step = tokenPx(panel, '--ath-drawer-resize-step');
      const max = Math.min(cap, window.innerWidth);
      const next = [min, max, step].every(Number.isFinite) && max > min ? { min, max, step } : null;
      setBounds((prev) =>
        prev?.min === next?.min && prev?.max === next?.max && prev?.step === next?.step
          ? prev
          : next,
      );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [panel]);
  return bounds;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface ContentProps
  extends Pick<
    DrawerProps,
    'header' | 'actions' | 'closeLabel' | 'resizeLabel' | 'closeShortcut' | 'closeKeyShortcuts'
  > {
  panel: HTMLDivElement | null;
  width: number | undefined;
  onWidth: (width: number) => void;
  close: () => void;
  children: ReactNode;
}

function DrawerContent({
  panel,
  header,
  actions,
  closeLabel,
  closeShortcut,
  closeKeyShortcuts,
  resizeLabel,
  width,
  onWidth,
  close,
  children,
}: ContentProps) {
  const bounds = useBounds(panel);
  const current = bounds ? clamp(width ?? bounds.min, bounds.min, bounds.max) : undefined;
  // La largeur courante est une propriété personnalisée du panneau : la feuille de style la borne et la lit (`drawer.css`).
  useLayoutEffect(() => {
    if (!panel) return;
    if (current === undefined || width === undefined)
      panel.style.removeProperty('--drawer-live-width');
    else panel.style.setProperty('--drawer-live-width', `${current}px`);
  }, [panel, current, width]);

  // Largeur de départ et distance parcourue : la largeur suit le pointeur depuis l'appui, même au-delà d'une borne.
  const latest = useRef({ current, bounds });
  latest.current = { current, bounds };
  const origin = useRef(0);
  const travelled = useRef(0);
  const { moveProps } = useMove({
    onMoveStart() {
      origin.current = latest.current.current ?? 0;
      travelled.current = 0;
    },
    onMove(event) {
      const { bounds: b } = latest.current;
      if (!b) return;
      // Glisser vers la gauche élargit le tiroir. Au clavier, une pression de flèche vaut un pas.
      travelled.current += event.deltaX * (event.pointerType === 'keyboard' ? b.step : 1);
      onWidth(clamp(origin.current - travelled.current, b.min, b.max));
    },
  });
  const onKeyDown = (event: KeyboardEvent) => {
    const { bounds: b } = latest.current;
    if (!b) return;
    if (event.key === 'Home') onWidth(b.min);
    else if (event.key === 'End') onWidth(b.max);
    else return;
    event.preventDefault();
  };

  return (
    <>
      <div className="ath-drawer__header">
        <div className="ath-drawer__header-start">{header}</div>
        <div className="ath-drawer__actions">
          {actions}
          <IconButton
            icon="close"
            label={closeLabel}
            onPress={close}
            {...(closeShortcut ? { shortcut: closeShortcut } : {})}
            {...(closeKeyShortcuts ? { keyShortcuts: closeKeyShortcuts } : {})}
          />
        </div>
      </div>
      <div className="ath-drawer__body">{children}</div>
      {bounds && current !== undefined ? (
        <div
          {...mergeProps(moveProps, { onKeyDown })}
          role="separator"
          aria-orientation="vertical"
          aria-label={resizeLabel}
          aria-valuemin={bounds.min}
          aria-valuemax={bounds.max}
          aria-valuenow={Math.round(current)}
          tabIndex={0}
          className="ath-drawer__handle"
        >
          <span className="ath-drawer__grip" aria-hidden="true" />
        </div>
      ) : null}
    </>
  );
}

/**
 * Tiroir de détail : un panneau qui glisse depuis le bord droit, sur un voile, sans quitter la page. Il est modal : le focus entre
 * dans le tiroir et y reste, `Échap` le ferme, l'appui sur le voile aussi, et le focus revient à l'élément qui l'avait (la ligne de la
 * liste, par exemple). Comme la modale, il n'est pas fait de `Modal` de React Aria Components (CSP, voir `Layer.tsx`).
 *
 * Il fait 480 px, redimensionnable jusqu'à 720 : la poignée du bord gauche se saisit au pointeur ou au clavier (`←` élargit, `→`
 * rétrécit, d'un pas de `drawer.resize-step`, `Début` et `Fin` vont aux bornes). Sur un écran plus étroit que le minimum, le tiroir
 * prend toute la largeur et la poignée disparaît. Le tiroir « fixé » à côté de la liste (la planche Tracker) est une composition
 * d'écran, non modale : il n'est pas ce composant.
 */
export function Drawer({
  isOpen,
  onOpenChange,
  label,
  closeLabel,
  resizeLabel,
  header,
  actions,
  closeShortcut,
  closeKeyShortcuts,
  width: controlled,
  defaultWidth,
  onWidthChange,
  isDismissable = true,
  children,
}: DrawerProps) {
  const [own, setOwn] = useState(defaultWidth);
  const width = controlled ?? own;
  const close = () => onOpenChange(false);
  return (
    <Layer
      variant="drawer"
      isOpen={isOpen}
      onClose={close}
      isDismissable={isDismissable}
      aria-label={label}
      panelClassName="ath-drawer"
    >
      {({ panel }) => (
        <DrawerContent
          panel={panel}
          header={header}
          actions={actions}
          closeLabel={closeLabel}
          {...(closeShortcut ? { closeShortcut } : {})}
          {...(closeKeyShortcuts ? { closeKeyShortcuts } : {})}
          {...(closeKeyShortcuts ? { closeKeyShortcuts } : {})}
          resizeLabel={resizeLabel}
          width={width}
          onWidth={(next) => {
            setOwn(next);
            onWidthChange?.(next);
          }}
          close={close}
        >
          {typeof children === 'function' ? children(close) : children}
        </DrawerContent>
      )}
    </Layer>
  );
}

export interface DockedDrawerProps
  extends Pick<
    DrawerProps,
    | 'closeLabel'
    | 'closeShortcut'
    | 'closeKeyShortcuts'
    | 'resizeLabel'
    | 'header'
    | 'actions'
    | 'width'
    | 'defaultWidth'
    | 'onWidthChange'
  > {
  /** Le bouton Fermer. `Échap` n'est pas écouté ici : la coque l'écoute pour tout l'écran. */
  onClose: () => void;
  children: ReactNode;
}

/**
 * Tiroir fixé : le même panneau que `Drawer` (en-tête, actions, corps qui défile, poignée de largeur), mais posé dans l'emplacement du
 * tiroir de la coque, à côté de la zone de la page (`AppShell`, `drawer`), sans voile ni piège de focus. La liste reste utilisable : c'est
 * la composition de la planche Tracker (D-34). Il prend le focus à la demande (`ref`), pas de lui-même ; la personne le quitte comme
 * n'importe quelle région. Le nom accessible est celui de l'emplacement (`drawerLabel`).
 */
export const DockedDrawer = forwardRef<HTMLDivElement, DockedDrawerProps>(function DockedDrawer(
  {
    header,
    actions,
    closeLabel,
    closeShortcut,
    closeKeyShortcuts,
    resizeLabel,
    width: controlled,
    defaultWidth,
    onWidthChange,
    onClose,
    children,
  },
  forwardedRef,
) {
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const [own, setOwn] = useState(defaultWidth);
  const width = controlled ?? own;
  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      setPanel(node);
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    },
    [forwardedRef],
  );
  return (
    <div ref={setRef} tabIndex={-1} className="ath-drawer ath-drawer--docked">
      <DrawerContent
        panel={panel}
        header={header}
        actions={actions}
        closeLabel={closeLabel}
        {...(closeShortcut ? { closeShortcut } : {})}
        {...(closeKeyShortcuts ? { closeKeyShortcuts } : {})}
        resizeLabel={resizeLabel}
        width={width}
        onWidth={(next) => {
          setOwn(next);
          onWidthChange?.(next);
        }}
        close={onClose}
      >
        {children}
      </DrawerContent>
    </div>
  );
});
