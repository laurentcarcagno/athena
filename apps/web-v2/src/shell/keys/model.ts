/**
 * Les raccourcis à une touche d'Athena : ce qui est déclaré, la touche de chacun, ce qu'une personne peut en changer, et quand une
 * frappe leur est destinée. Sans React : le registre qui les écoute est dans `registry.tsx`.
 *
 * WCAG 2.1.4 (raccourcis à un caractère) : ils se désactivent en bloc, chacun se remappe, et aucun n'agit quand le focus est dans un
 * champ de saisie ou dans une liste qui a sa propre frappe (menu, liste de choix : recherche par lettre). `Ctrl K`, `Entrée` et
 * `Échap` ne sont pas des raccourcis à un caractère : ils restent fixes.
 */

export const SHORTCUT_IDS = [
  'create',
  'edit',
  'comment',
  'link',
  'transition',
  'assign',
  'assignMe',
  'logTime',
  'select',
  'next',
  'previous',
  'filter',
  'go',
  'help',
] as const;
export type ShortcutId = (typeof SHORTCUT_IDS)[number];

/** Où un raccourci a un sens : partout, dans une liste (ou le tiroir qui la suit), sur un ticket ouvert. */
export type ShortcutScope = 'global' | 'list' | 'ticket';

export interface ShortcutSpec {
  id: ShortcutId;
  /** La touche d'origine : un caractère, en minuscule. */
  key: string;
  scope: ShortcutScope;
}

/**
 * La liste du prompt (§ 8.2) : `N` `E` `C` `L` `T` `A` `M`, `J` `K`, `X`, `G` puis une lettre, `/`, `?`, et `H` (D-08). L'ordre est
 * celui de l'aide-mémoire dans chaque groupe.
 */
export const SHORTCUTS: readonly ShortcutSpec[] = [
  { id: 'create', key: 'n', scope: 'global' },
  { id: 'go', key: 'g', scope: 'global' },
  { id: 'help', key: '?', scope: 'global' },
  { id: 'next', key: 'j', scope: 'list' },
  { id: 'previous', key: 'k', scope: 'list' },
  { id: 'select', key: 'x', scope: 'list' },
  { id: 'filter', key: '/', scope: 'list' },
  { id: 'edit', key: 'e', scope: 'ticket' },
  { id: 'comment', key: 'c', scope: 'ticket' },
  { id: 'link', key: 'l', scope: 'ticket' },
  { id: 'transition', key: 't', scope: 'ticket' },
  { id: 'assign', key: 'a', scope: 'ticket' },
  { id: 'assignMe', key: 'm', scope: 'ticket' },
  { id: 'logTime', key: 'h', scope: 'ticket' },
];

export const SCOPES: readonly ShortcutScope[] = ['global', 'list', 'ticket'];

const SPEC = new Map(SHORTCUTS.map((s) => [s.id, s] as const));
export const specOf = (id: ShortcutId): ShortcutSpec => SPEC.get(id) as ShortcutSpec;

/** Les touches qui ne changent pas : la palette, ouvrir la page complète, fermer. Elles sont dites dans l'aide-mémoire. */
export const FIXED_KEYS = ['palette', 'open', 'close'] as const;
export type FixedKeyId = (typeof FIXED_KEYS)[number];

/** Les lettres de « G puis une lettre », par entrée du rail (global, puis projet). Elles ne se remappent pas. */
export const GO_LETTERS: Readonly<Record<string, string>> = {
  work: 'm',
  inbox: 'b',
  search: 'r',
  projects: 'p',
  portfolios: 'o',
  load: 'c',
  capacity: 'a',
  finances: 'f',
  admin: 'd',
  overview: 'v',
  backlog: 'l',
  board: 't',
  planning: 'g',
  trackers: 'k',
  documents: 'u',
  reports: 'i',
  settings: 's',
};

/** Attente de la lettre qui suit `G` : passé ce délai, la frappe d'après est une frappe ordinaire. */
export const GO_TIMEOUT_MS = 1500;

// ---------------------------------------------------------------------------------------------------------------------------------
// Réglages

/** Ce que la personne a changé : tout éteindre, ou donner une autre touche à un raccourci. */
export interface ShortcutSettings {
  enabled: boolean;
  keys: Readonly<Partial<Record<ShortcutId, string>>>;
}

export const DEFAULT_SETTINGS: ShortcutSettings = { enabled: true, keys: {} };

/** La touche d'un raccourci : celle que la personne a choisie, sinon celle d'origine. */
export const keyOf = (settings: ShortcutSettings, id: ShortcutId): string =>
  settings.keys[id] ?? specOf(id).key;

/** Une touche à l'écran : une lettre en capitale (`N`), un signe tel quel (`/`, `?`). */
export const displayKey = (key: string): string => key.toUpperCase();

/**
 * La touche au format de `aria-keyshortcuts` : le nom standard de la touche, avec `Shift+` quand le clavier la produit ainsi (`?` est
 * Maj + `/` sur un clavier américain ; le lecteur d'écran l'annonce par ses touches).
 */
export const ariaKeyOf = (key: string): string => (key === '?' ? 'Shift+?' : displayKey(key));

/** Un caractère seul, qui s'écrit : ni espace ni commande. Une capitale vaut sa minuscule. */
export function normalizeKey(raw: string): string | null {
  const chars = [...raw];
  if (chars.length !== 1) return null;
  const key = chars[0]!.toLowerCase();
  return /^[\p{L}\p{N}\p{P}\p{S}]$/u.test(key) ? key : null;
}

export type KeyCheck =
  | { ok: true; key: string }
  | { ok: false; reason: 'invalid' }
  | { ok: false; reason: 'taken'; by: ShortcutId };

/** La touche proposée à ce raccourci est-elle permise : un caractère, et pas déjà celle d'un autre. */
export function checkKey(settings: ShortcutSettings, id: ShortcutId, raw: string): KeyCheck {
  const key = normalizeKey(raw);
  if (key === null) return { ok: false, reason: 'invalid' };
  const other = SHORTCUTS.find((s) => s.id !== id && keyOf(settings, s.id) === key);
  return other ? { ok: false, reason: 'taken', by: other.id } : { ok: true, key };
}

/** Réglages avec cette touche pour ce raccourci ; la touche d'origine n'est pas écrite (le jour où l'origine change, elle suit). */
export function withKey(settings: ShortcutSettings, id: ShortcutId, key: string): ShortcutSettings {
  const { [id]: _removed, ...rest } = settings.keys;
  return { ...settings, keys: key === specOf(id).key ? rest : { ...rest, [id]: key } };
}

/** Une valeur lue du stockage : seules les entrées valides, sans doublon, sont gardées. */
export function readSettings(raw: unknown): ShortcutSettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const value = raw as { enabled?: unknown; keys?: unknown };
  const enabled = value.enabled !== false;
  let settings: ShortcutSettings = { enabled, keys: {} };
  if (value.keys && typeof value.keys === 'object')
    for (const id of SHORTCUT_IDS) {
      const wanted = (value.keys as Record<string, unknown>)[id];
      if (typeof wanted !== 'string') continue;
      const check = checkKey(settings, id, wanted);
      if (check.ok) settings = withKey(settings, id, check.key);
    }
  return settings;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Frappes

export interface KeyLike {
  key: string;
  shiftKey?: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  defaultPrevented: boolean;
}

/**
 * La touche d'une frappe, pour un raccourci à une touche : `Maj` + lettre n'est pas la lettre (`Maj N` n'est pas `N` : le navigateur et
 * les lecteurs d'écran lui donnent d'autres sens). Les signes (`?`, `/`) s'écrivent avec `Maj` sur beaucoup de claviers, ils passent.
 */
export function typedKey(event: Pick<KeyLike, 'key' | 'shiftKey'>): string | null {
  const key = normalizeKey(event.key);
  if (key === null) return null;
  return event.shiftKey && /^\p{L}$/u.test(key) ? null : key;
}

/** Le raccourci que cette frappe désigne, ou `null` : éteints, avec une commande, en composition ou déjà traitée, aucun. */
export function shortcutOf(event: KeyLike, settings: ShortcutSettings): ShortcutId | null {
  if (!settings.enabled) return null;
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.defaultPrevented)
    return null;
  const key = typedKey(event);
  if (key === null) return null;
  return SHORTCUT_IDS.find((id) => keyOf(settings, id) === key) ?? null;
}

const TEXT_INPUTS_EXCLUDED = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

const OWN_KEYS = [
  '[role="menu"]',
  '[role="menubar"]',
  '[role="listbox"]',
  '[role="tree"]',
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="combobox"]',
  '[role="spinbutton"]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  'textarea',
  'select',
].join(',');

/**
 * La frappe part d'un endroit qui l'emploie lui-même : champ de saisie, zone de texte, éditeur, liste de choix ou menu (recherche par
 * lettre). Le raccourci n'y agit pas : taper « n » dans un titre n'ouvre pas la création.
 */
export function ownsKeystrokes(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
  if (target instanceof HTMLInputElement) return !TEXT_INPUTS_EXCLUDED.has(target.type);
  return target.closest(OWN_KEYS) !== null;
}

/** Un contrôle qui s'actionne à `Entrée` : cette touche est la sienne, pas celle de « ouvrir la page complète ». */
export function isActionable(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
  return (
    target.closest(
      'a[href], button, summary, input, select, textarea, [role="button"], [role="link"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="gridcell"], [role="row"], [role="treeitem"]',
    ) !== null
  );
}
