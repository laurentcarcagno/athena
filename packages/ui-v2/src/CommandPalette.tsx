import { Command, useCommandState } from 'cmdk';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { useFocusVisible } from 'react-aria';
import { cx } from './cx';
import {
  filterGroups,
  highlight,
  type CommandGroup,
  type CommandItem,
  type CommandOpenHow,
} from './command-model';
import { Icon } from './icons/Icon';
import { MarkingBanner } from './MarkingBanner';
import { Modal } from './Modal';

export type {
  CommandGroup,
  CommandItem,
  CommandItemType,
  CommandKind,
  CommandMode,
  CommandOpenHow,
} from './command-model';

/** Textes de la palette, dans la langue de l'interface : le composant n'en écrit aucun. */
export interface CommandPaletteMessages {
  /** Nom de la fenêtre (« Palette de commandes »). */
  label: string;
  /** Nom du champ (« Rechercher ou exécuter une commande »). */
  inputLabel: string;
  /** Texte d'invite du champ vide. */
  placeholder: string;
  /** Nom de la liste de résultats. */
  listLabel: string;
  /** Puce du champ en mode `>` (« Commandes seules »). */
  commandsMode: string;
  /** Aucun résultat : dit ce qui a été cherché et que faire (« Aucun résultat pour « x ». Essayez une clé ou retirez un mot. »). */
  empty: (query: string) => string;
  /** Résultats du serveur attendus (« Recherche en cours… »), dit à l'écran et aux lecteurs d'écran tant que `busy` vaut vrai. */
  searching: string;
  /** Nombre de résultats, annoncé aux lecteurs d'écran à chaque saisie (« 3 résultats »). */
  results: (count: number) => string;
  /** Verbe de la ligne choisie quand elle mène quelque part (« Ouvrir »). */
  open: string;
  /** Verbe de la ligne choisie quand elle exécute une action (« Exécuter »). */
  run: string;
  /** Accord d'une ligne, pour un lecteur d'écran (« Raccourci : C puis A »). */
  shortcut: (keys: readonly string[]) => string;
  /** Légende du pied : ce que fait chaque touche. */
  footer: {
    navigate: string;
    open: string;
    drawer: string;
    commands: string;
    close: string;
  };
  /** Noms de touches qui changent selon la langue ou la plate-forme. */
  keys: { ctrl: string; escape: string };
}

export interface CommandPanelProps {
  /** Texte saisi. L'appelant le tient : il cherche les tickets sur le serveur d'après lui, et le vide à la fermeture. */
  query: string;
  onQueryChange: (query: string) => void;
  /** Les résultats, groupe par groupe, dans l'ordre où ils s'affichent. */
  groups: readonly CommandGroup[];
  /** Portée de la recherche, dite dans une puce à droite du champ (« Dans SAT1 »). Remplacée par le mode en mode `>`. */
  scope?: string;
  /**
   * `local` (défaut) : la palette ne garde que les lignes qui contiennent tous les mots saisis. `none` : les groupes sont déjà
   * ceux de la recherche (réponse du serveur), seuls le mode `>` et le surlignage s'appliquent.
   */
  filter?: 'local' | 'none';
  messages: CommandPaletteMessages;
  /**
   * Des résultats du serveur sont attendus. La palette le dit (`messages.searching`) au lieu de conclure « aucun résultat », et garde
   * les lignes déjà là : elles se filtrent sur la saisie du moment.
   */
  busy?: boolean;
  /**
   * Un avis sur les résultats (« La recherche de tickets a échoué »), sous la liste ; les lignes qui sont là restent valables. Sans
   * aucune ligne il remplace « aucun résultat » : la recherche n'a pas conclu à rien.
   */
  notice?: string;
  /**
   * Le marquage de l'instance (« Diffusion restreinte »), rappelé en tête : la palette montre des données de projets sous ce marquage
   * et la fenêtre recouvre le bandeau de la page. Absent : aucun marquage.
   */
  marking?: { text: string; detail?: string };
  /**
   * La légende annonce `Ctrl ↵` « ouvrir dans le tiroir » (défaut : oui). À mettre à faux tant que l'appelant n'a pas de tiroir : la
   * combinaison ouvre alors la page, la légende ne doit pas promettre autre chose.
   */
  drawerShortcut?: boolean;
  /**
   * La ligne choisie (`Entrée`, clic ou toucher). `drawer` : `Ctrl Entrée` (ou `⌘ Entrée`), pour ouvrir dans le tiroir. Une action
   * (`kind: 'run'`) reçoit toujours `default`.
   */
  onSelect: (item: CommandItem, how: CommandOpenHow) => void;
  /** Le champ prend le focus au montage (défaut : oui). */
  autoFocus?: boolean;
  className?: string;
}

type Modality = 'keyboard' | 'pointer';

/** Texte de la ligne avec les mots cherchés surlignés. */
function Marked({ text, words }: { text: string; words: readonly string[] }): ReactNode {
  return highlight(text, words).map((part, index) =>
    part.match ? (
      <mark key={index} className="ath-command__mark">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

/**
 * Maintient `aria-activedescendant` du champ et de la liste. cmdk 1.1.1 le calcule avant que la ligne choisie soit repeinte : à
 * l'ouverture, et chaque fois que la saisie change la première ligne, il manque ou désigne une ligne qui n'est plus choisie (constaté
 * avec cmdk seul, D-25). Sans lui, un lecteur d'écran n'annonce pas la ligne choisie avant la première flèche. Ici, après chaque
 * changement de sélection ou de liste, l'attribut est recopié de la ligne dont `aria-selected` vaut `true`.
 */
function ActiveDescendant(): ReactNode {
  useCommandState((state) => state.value);
  useCommandState((state) => state.filtered.count);
  const probe = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = probe.current?.closest('[cmdk-root]');
    if (!root) return;
    const id = root.querySelector('[cmdk-item][aria-selected="true"]')?.id;
    for (const target of root.querySelectorAll('[cmdk-input], [cmdk-list]'))
      if (id) target.setAttribute('aria-activedescendant', id);
      else target.removeAttribute('aria-activedescendant');
  });
  return <span ref={probe} hidden />;
}

function Row({
  item,
  words,
  messages,
}: {
  item: CommandItem;
  words: readonly string[];
  messages: CommandPaletteMessages;
}) {
  const kind = item.kind ?? 'open';
  return (
    <>
      {item.type ? (
        <span className={cx('ath-command__type', `ath-pill--${item.type.tone ?? 'gray'}`)}>
          <span aria-hidden="true">{item.type.letter}</span>
          <span className="ath-visually-hidden">{item.type.label}</span>
        </span>
      ) : item.icon ? (
        <span className="ath-command__icon">
          <Icon name={item.icon} />
        </span>
      ) : null}{' '}
      {item.ticketKey ? (
        <span className="ath-command__key" translate="no">
          <Marked text={item.ticketKey} words={words} />
        </span>
      ) : null}{' '}
      <span className="ath-command__label">
        <Marked text={item.label} words={words} />
      </span>{' '}
      {item.meta ? (
        <span
          className="ath-command__meta"
          {...(item.metaState ? { 'data-state': item.metaState } : {})}
        >
          {item.meta}
        </span>
      ) : null}
      {item.chord && item.chord.length > 0 ? (
        <>
          {' '}
          <span className="ath-command__chord" aria-hidden="true">
            {item.chord.map((key, index) => (
              <kbd key={index}>{key}</kbd>
            ))}
          </span>
          <span className="ath-visually-hidden">{messages.shortcut(item.chord)}</span>
        </>
      ) : null}
      <span className="ath-command__hint" aria-hidden="true" data-kind={kind}>
        {kind === 'run' ? messages.run : messages.open} <kbd>↵</kbd>
      </span>
    </>
  );
}

/**
 * Le contenu de la palette : le champ, les résultats groupés et la légende des touches. Il se pose dans une modale
 * (`CommandPalette`) ou, pour une démonstration, dans un cadre de page.
 *
 * Les rôles sont ceux de `cmdk` (combobox, liste, options, groupes) : le focus reste dans le champ, la ligne choisie est annoncée
 * par `aria-activedescendant`. Les lignes sont filtrées ici (`shouldFilter={false}` côté `cmdk`) : le filtre local, le mode `>`,
 * le surlignage et l'ordre sont ceux de `command-model.ts`. Les raccourcis de `cmdk` à base de `Ctrl` et d'une lettre sont coupés
 * (`Ctrl K` ouvre la palette, il ne doit pas déplacer la sélection).
 */
export function CommandPanel({
  query,
  onQueryChange,
  groups,
  scope,
  filter = 'local',
  messages,
  busy = false,
  notice,
  marking,
  drawerShortcut = true,
  onSelect,
  autoFocus = true,
  className,
}: CommandPanelProps) {
  const filtered = useMemo(() => filterGroups(groups, query, filter), [groups, query, filter]);
  const byId = useMemo(
    () => new Map(filtered.groups.flatMap((group) => group.items.map((item) => [item.id, item]))),
    [filtered],
  );
  // `Ctrl Entrée` et les flèches : l'anneau de focus suit le clavier ; au pointeur, le fond de la ligne sous le curseur suffit. À
  // l'ouverture, la modalité est celle du geste qui l'a ouverte (React Aria la suit pour toute la page) : ouverte au clic, la palette
  // n'a pas d'anneau tant que le clavier n'a pas servi ; ouverte au clavier (`Ctrl K`), la première ligne a le sien.
  const { isFocusVisible } = useFocusVisible();
  const [modality, setModality] = useState<Modality>(isFocusVisible ? 'keyboard' : 'pointer');
  // La modalité suit la page en continu, pas seulement le panneau : une palette posée dans une page reçoit le focus d'un `Tab` parti de
  // l'extérieur (survol, puis `Tab` : l'anneau doit venir). Un appui du pointeur n'importe où la repasse au pointeur.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
      setModality('keyboard');
    };
    const onPointer = () => setModality('pointer');
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);
  const chipId = useId();
  const chip = filtered.mode === 'commands' ? messages.commandsMode : scope;
  const plain = query.trimStart().startsWith('>')
    ? query.trimStart().slice(1).trim()
    : query.trim();

  const choose = (item: CommandItem, how: CommandOpenHow) =>
    onSelect(item, item.kind === 'run' ? 'default' : how);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    if (event.nativeEvent.isComposing) return;
    // `cmdk` ignore une touche déjà traitée : il n'ouvre donc pas la ligne dans la page en plus du tiroir.
    event.preventDefault();
    // La ligne choisie est lue dans le document (`aria-selected`, `data-value` : les attributs que cmdk documente) : la sélection reste à
    // cmdk. Contrôlée par l'appelant (`value`), elle ne met plus `aria-activedescendant` à jour (constaté avec cmdk 1.1.1, voir D-25).
    const chosen = event.currentTarget
      .querySelector('[cmdk-item][aria-selected="true"]')
      ?.getAttribute('data-value');
    const item = chosen ? byId.get(chosen) : undefined;
    if (item) choose(item, 'drawer');
  };

  return (
    <Command
      className={cx('ath-command', className)}
      label={messages.inputLabel}
      shouldFilter={false}
      loop
      vimBindings={false}
      data-modality={modality}
      onKeyDown={onKeyDown}
      onPointerMove={() => setModality('pointer')}
    >
      <ActiveDescendant />
      {marking ? (
        <MarkingBanner {...(marking.detail ? { detail: marking.detail } : {})}>
          {marking.text}
        </MarkingBanner>
      ) : null}
      <div className="ath-command__header">
        <span className="ath-command__search" aria-hidden="true">
          <Icon name="search" />
        </span>
        <Command.Input
          className="ath-command__input"
          autoFocus={autoFocus}
          placeholder={messages.placeholder}
          value={query}
          onValueChange={onQueryChange}
          {...(chip ? { 'aria-describedby': chipId } : {})}
        />
        {chip ? (
          <span id={chipId} className="ath-command__chip">
            {chip}
          </span>
        ) : null}
      </div>
      <Command.List className="ath-command__list" label={messages.listLabel} aria-busy={busy}>
        {filtered.groups.map((group) => (
          <Command.Group key={group.id} heading={group.heading} className="ath-command__group">
            {group.items.map((item) => (
              <Command.Item
                key={item.id}
                value={item.id}
                className="ath-command__item"
                data-kind={item.kind ?? 'open'}
                onSelect={() => choose(item, 'default')}
              >
                <Row item={item} words={filtered.words} messages={messages} />
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      {/* Une seule région `status` : « en cours » prime sur « aucun résultat » (la réponse n'est pas encore là). */}
      <div
        role="status"
        className={busy || filtered.count === 0 ? 'ath-command__empty' : 'ath-visually-hidden'}
      >
        {busy
          ? messages.searching
          : filtered.count === 0
            ? (notice ?? messages.empty(plain))
            : messages.results(filtered.count)}
      </div>
      {/* Sans aucune ligne, l'avis tient lieu de « aucun résultat » : la recherche a échoué, elle n'a pas conclu à rien. */}
      {notice && !busy && filtered.count > 0 ? (
        <div role="status" className="ath-command__empty">
          {notice}
        </div>
      ) : null}
      <div className="ath-command__footer">
        <span className="ath-command__legend">
          <kbd>↑↓</kbd> {messages.footer.navigate}
        </span>
        <span className="ath-command__legend">
          <kbd>↵</kbd> {messages.footer.open}
        </span>
        {drawerShortcut ? (
          <span className="ath-command__legend">
            <kbd>{messages.keys.ctrl} ↵</kbd> {messages.footer.drawer}
          </span>
        ) : null}
        <span className="ath-command__legend">
          <kbd>&gt;</kbd> {messages.footer.commands}
        </span>
        <span className="ath-command__legend ath-command__legend--end">
          <kbd>{messages.keys.escape}</kbd> {messages.footer.close}
        </span>
      </div>
    </Command>
  );
}

export interface CommandPaletteProps extends Omit<CommandPanelProps, 'autoFocus' | 'className'> {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

/**
 * Palette de commandes (`Ctrl K`) : une modale posée en haut de l'écran, qui contient `CommandPanel`. Le focus entre dans le champ,
 * `Échap` ferme, et le focus revient à l'élément qui l'avait. L'état d'ouverture est tenu par l'appelant, qui écoute aussi `Ctrl K`.
 *
 * Choisir une ligne ferme la palette, puis appelle `onSelect` : une action qui ouvre une autre fenêtre le fait après la fermeture.
 */
export function CommandPalette({
  isOpen,
  onOpenChange,
  onSelect,
  messages,
  ...panel
}: CommandPaletteProps) {
  return (
    <Modal
      label={messages.label}
      placement="top"
      size="md"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
    >
      {(close) => (
        <CommandPanel
          {...panel}
          messages={messages}
          onSelect={(item, how) => {
            close();
            onSelect(item, how);
          }}
        />
      )}
    </Modal>
  );
}
