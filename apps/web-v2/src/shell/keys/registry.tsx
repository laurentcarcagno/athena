import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useT } from '../../i18n';
import { otherModalOpen } from '../bar/palette';
import { CheatSheet } from './CheatSheet';
import {
  ariaKeyOf,
  displayKey,
  GO_TIMEOUT_MS,
  isActionable,
  keyOf,
  typedKey,
  ownsKeystrokes,
  shortcutOf,
  type FixedKeyId,
  type ShortcutId,
  type ShortcutSettings,
} from './model';
import { saveSettings, useShortcutSettings } from './settings';

/**
 * Le registre des raccourcis de la coque : une seule écoute du clavier pour toute l'application. Chaque écran (ou la coque) déclare ce
 * que sait faire un raccourci par `useShortcut` ; ce qui n'est pas déclaré ne fait rien et ne bloque pas la frappe. Les touches
 * viennent des réglages de la personne (`model.ts`, `settings.ts`) : désactivées, aucune frappe d'un caractère n'est écoutée.
 *
 * Une frappe n'est jamais prise dans un champ de saisie, une liste ou un menu qui l'emploie, ni sous une fenêtre modale, ni quand un
 * autre écouteur l'a déjà traitée (`defaultPrevented`) : la grille de tableau garde ses `J` et `K` quand elle a le focus.
 */

type BindingId = ShortcutId | FixedKeyId;
type Run = () => void;

/** Une destination de « G puis une lettre » : la lettre, le nom que dit l'aide-mémoire, l'adresse. */
export interface GoTarget {
  letter: string;
  label: string;
  href: string;
}

export interface ShortcutsApi {
  settings: ShortcutSettings;
  /** Déclare ce que fait un raccourci tant que l'écran est monté ; renvoie de quoi le retirer. Le dernier déclaré l'emporte. */
  bind: (id: BindingId, run: Run) => () => void;
  /** L'aide-mémoire s'ouvre ou se ferme. */
  setHelpOpen: (open: boolean) => void;
}

const INERT: ShortcutsApi = {
  settings: { enabled: true, keys: {} },
  bind: () => () => undefined,
  setHelpOpen: () => undefined,
};

const ShortcutsContext = createContext<ShortcutsApi>(INERT);

/** Le registre, sous `ShortcutsProvider` ; hors de lui (galerie, test isolé) un registre inerte : rien ne s'écoute. */
export const useShortcuts = (): ShortcutsApi => useContext(ShortcutsContext);

/**
 * Ce que fait un raccourci sur cet écran, tant que `enabled`. `run` est relu à chaque frappe : il peut changer à chaque rendu sans
 * rien redéclarer.
 */
export function useShortcut(id: BindingId, run: Run, enabled = true): void {
  const { bind } = useShortcuts();
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => (enabled ? bind(id, () => latest.current()) : undefined), [bind, id, enabled]);
}

/**
 * Le raccourci à écrire dans une info-bulle ou un bouton : la touche courante du raccourci, ou `undefined` si les raccourcis sont
 * éteints (une touche qui n'agit pas ne s'affiche pas). Une touche fixe (`Échap`, `Entrée`) s'écrit toujours : `fixed` donne son nom.
 */
export function useShortcutLabel(id: ShortcutId): string | undefined {
  const { settings } = useShortcuts();
  return settings.enabled ? displayKey(keyOf(settings, id)) : undefined;
}

/** La valeur d'`aria-keyshortcuts` du même raccourci (`N`, `Shift+?`) : un nom standard, pas le texte affiché. */
export function useShortcutAria(id: ShortcutId): string | undefined {
  const { settings } = useShortcuts();
  return settings.enabled ? ariaKeyOf(keyOf(settings, id)) : undefined;
}

export interface ShortcutsProviderProps {
  /** Les destinations de « G puis une lettre » : celles du rail, filtrées par rôle et module. */
  goTargets: readonly GoTarget[];
  onGo: (href: string) => void;
  /** Ce que la frappe peut déclencher de partout (Créer) n'a pas besoin d'écran : la coque le déclare par `useShortcut`. */
  children: ReactNode;
}

export function ShortcutsProvider({ goTargets, onGo, children }: ShortcutsProviderProps) {
  const t = useT().shell.keys;
  const settings = useShortcutSettings();
  const bindings = useRef(new Map<BindingId, { run: Run }[]>());
  const [helpOpen, setHelpOpen] = useState(false);
  const [goPending, setGoPending] = useState(false);
  const [snapshot, setSnapshot] = useState<ReadonlySet<BindingId>>(new Set());

  const bind = useCallback((id: BindingId, run: Run) => {
    const entry = { run };
    bindings.current.set(id, [...(bindings.current.get(id) ?? []), entry]);
    return () => {
      const rest = (bindings.current.get(id) ?? []).filter((e) => e !== entry);
      if (rest.length > 0) bindings.current.set(id, rest);
      else bindings.current.delete(id);
    };
  }, []);

  const live = useRef({ settings, goTargets, onGo, helpOpen });
  live.current = { settings, goTargets, onGo, helpOpen };
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const stopPending = () => {
      if (pending.current !== null) clearTimeout(pending.current);
      pending.current = null;
      setGoPending(false);
    };
    const runBound = (id: BindingId, event: KeyboardEvent): boolean => {
      const list = bindings.current.get(id);
      const top = list?.[list.length - 1];
      if (!top) return false;
      event.preventDefault();
      top.run();
      return true;
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      const { settings: current, goTargets: targets, onGo: go } = live.current;

      // Les touches fixes : fermer, et ouvrir la page complète. Elles n'ont pas de réglage.
      if (event.key === 'Escape' && pending.current !== null) {
        stopPending();
        event.preventDefault();
        return;
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey && !otherModalOpen()) {
        if (event.key === 'Escape' && !ownsKeystrokes(event.target)) {
          if (runBound('close', event)) return;
        }
        if (event.key === 'Enter' && !event.shiftKey && !isActionable(event.target)) {
          if (runBound('open', event)) return;
        }
      }

      // La lettre qui suit `G`.
      if (pending.current !== null) {
        stopPending();
        const letter = typedKey(event);
        const target = letter === null ? undefined : targets.find((x) => x.letter === letter);
        if (
          target &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !ownsKeystrokes(event.target)
        ) {
          event.preventDefault();
          go(target.href);
          return;
        }
      }

      const id = shortcutOf(event, current);
      if (!id || ownsKeystrokes(event.target) || otherModalOpen()) return;
      // Une touche tenue enfoncée ne répète que J et K (parcourir une liste).
      if (event.repeat && id !== 'next' && id !== 'previous') return;
      if (id === 'help') {
        event.preventDefault();
        setSnapshot(new Set(bindings.current.keys()));
        setHelpOpen(true);
        return;
      }
      if (id === 'go') {
        if (targets.length === 0) return;
        event.preventDefault();
        setGoPending(true);
        pending.current = setTimeout(stopPending, GO_TIMEOUT_MS);
        return;
      }
      runBound(id, event);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (pending.current !== null) clearTimeout(pending.current);
    };
  }, []);

  const openHelp = useCallback((open: boolean) => {
    if (open) setSnapshot(new Set(bindings.current.keys()));
    setHelpOpen(open);
  }, []);

  const api = useMemo<ShortcutsApi>(
    () => ({ settings, bind, setHelpOpen: openHelp }),
    [settings, bind, openHelp],
  );

  return (
    <ShortcutsContext.Provider value={api}>
      {children}
      <span role="status" className="ath-visually-hidden">
        {goPending ? t.goPending : ''}
      </span>
      <CheatSheet
        isOpen={helpOpen}
        onOpenChange={openHelp}
        settings={settings}
        onChange={saveSettings}
        available={snapshot}
        goTargets={goTargets}
      />
    </ShortcutsContext.Provider>
  );
}
