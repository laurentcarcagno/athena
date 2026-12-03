import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  Button,
  Icon,
  Kbd,
  KeyChip,
  Modal,
  StatusPill,
  type Mentionable,
  type TicketSuggestion,
} from '@athena/ui-v2';
import {
  useProjectManager,
  type Artifact,
  type Field,
  type TrackerDefinition,
} from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { useShortcut, useShortcutAria, useShortcutLabel } from '../shell/keys/registry';
import { startTracking, useStoredTimer } from '../shell/bar/timer-store';
import { notify } from '../shell/toasts';
import { ApprovalBlock, DevelopmentBlock, TimeBlock } from './AsideBlocks';
import { SprintBlock } from './SprintBlock';
import { sprintRightsOf } from './sprint-model';
import { useTicketSprint } from './use-ticket-sprint';
import { BackportDialog } from './BackportDialog';
import { CodeDialog, type CodeAction } from './CodeDialog';
import { FieldRow, InPlaceText } from './FieldRow';
import { LinkDialog } from './LinkDialog';
import { MarkingMenu } from './MarkingDialog';
import { SuspectBanner, useAcknowledge } from './SuspectBanner';
import { TicketTabs } from './TicketTabs';
import { branchTypeFor } from './code-model';
import { formatTime, relativeTime } from './format';
import {
  EDITABLE_TYPES,
  canWriteField,
  canWriteTicket,
  layoutOf,
  missingForTransition,
  restrictionOf,
  shownKeys,
  titleOf,
  toneOf,
  visibilityChanges,
  visibleTransitions,
  type TicketTransition,
} from './model';
import { DEFAULT_TAB, type TicketTab } from './tabs';
import { figureOf } from './time-model';
import { useTicketCode } from './use-ticket-code';
import { useTicketDiscussion, useTicketSuggestions } from './use-ticket-discussion';
import { useProjectPeople } from './use-project-people';
import { MentionSearchContext, useMentionSearch } from './use-mention-search';
import { useTicketEditor } from './use-ticket-editor';
import { useTicketApproval } from './use-ticket-approval';
import { useTicketCitations, useTicketLinks } from './use-ticket-links';
import { useTicketHistory } from './use-ticket-history';
import { metaOf, NO_META, useTrackerTypeName } from './use-ticket-meta';
import { useTicketTime } from './use-ticket-time';
import { FavoriteToggle } from '../shell/FavoriteToggle';
import { PluginActionDialog } from '../plugins/PluginRunDialogs';
import { PLUGIN_RUN_ROLES } from '../plugins/plugin-model';
import { hasAny, rolesOf } from '../shell/roles';
import { useVisit } from '../shell/pins';
import { pinEntryOf } from '../shell/pins-model';
import './ticket.css';

/**
 * La fiche d'un ticket (motif M-Fiche, planche Ticket), la même dans le tiroir et en page complète : l'en-tête (clé à copier, type,
 * version, auteur, protection, titre, statut, transitions, Lier, chronomètre), puis les champs selon la disposition
 * du tracker : le contenu (texte riche) en corps, les autres champs en sections. En page, le corps et la colonne des champs se
 * placent côte à côte ; dans le tiroir, ils s'empilent.
 *
 * Tout se modifie sur place (`use-ticket-editor.ts`) : la modification s'affiche tout de suite, part toute seule, et l'état est annoncé
 * dans la région `status` de l'en-tête. Sous le contenu, le bandeau « Citation suspecte » (un document cité a changé) puis les onglets
 * Liens et Tests (L25), Code et Temps (L26), Discussion (L27), Historique et Approbation (L28), puis les onglets de plugins
 * (`artifactTab`). « Lier » ouvre la fenêtre
 * d'ajout d'un lien (`LinkDialog`) ; l'analyse d'impact transitive n'a pas d'API (B-13) et n'est pas offerte : l'onglet Liens montre les
 * liens directs, ceux qui propagent la suspicion et le mini-graphe.
 */
export interface TicketViewProps {
  project: string;
  artifact: Artifact;
  tracker: TrackerDefinition | null;
  mode: 'page' | 'drawer';
  /** Ouvre une adresse de l'application (toast : « Ouvrir le ticket » quand une saisie n'a pas pu être enregistrée après la fermeture). */
  onOpen?: (href: string) => void;
  /**
   * L'onglet ouvert et son changement : la page et le tiroir les tiennent dans l'adresse (`?onglet=`). Sans eux, la fiche garde l'onglet
   * en mémoire (galerie, tests).
   */
  tab?: TicketTab;
  onTab?: (tab: TicketTab) => void;
}

const PROTECTIONS = ['ITAR', 'EAR', 'dual_use'] as const;

export function TicketView({
  project,
  artifact,
  tracker,
  mode,
  onOpen,
  tab: givenTab,
  onTab: givenOnTab,
}: TicketViewProps) {
  const t = useT().ticket;
  const pinSubjects = useT().pins.subjects;
  const pluginTexts = useT().plugins.run;
  const [pluginOpen, setPluginOpen] = useState(false);
  const locale = useLocale();
  const { state } = useSession();
  const user = state.status === 'ready' ? state.session.user : undefined;
  const roles = user?.roles ?? [];
  const username = user?.username ?? '';
  const writes = canWriteTicket(roles);
  // « Action de plugin » (L83) : rôles que l'API laisse lancer une action (le directeur, en lecture seule, ne le peut pas)
  const runsPlugins = hasAny(rolesOf(roles), PLUGIN_RUN_ROLES);

  // Des modifications en attente que le verrou d'une autre personne empêche d'envoyer : les textes sont rendus (toast), les autres champs nommés.
  const [lostFields, setLostFields] = useState<string[]>([]);
  const editor = useTicketEditor(project, artifact, onOpen, {
    canEdit: writes,
    onLockedOut: (dropped) => lockedOut(dropped),
  });
  const lock = editor.lock;
  // `isIdle` lit des références du hook : la version du dernier rendu est celle qui compte au moment du rendu différé du verrou.
  const editorIdle = useRef(editor.isIdle);
  editorIdle.current = editor.isIdle;
  // Une autre personne tient le verrou : toute la fiche est en lecture seule (ce que le serveur refuserait de toute façon).
  const heldByOther = lock.state.kind === 'other';
  const shown = editor.artifact;
  const key = shown.key;
  const layout = layoutOf(tracker, shown.values, roles, t.fields.section);
  const transitions = visibleTransitions(tracker, editor.server, roles);
  // — historique (onglet Historique, L28) : l'en-tête en dérive qui a créé/modifié en dernier, la fiche le relit à chaque version
  const history = useTicketHistory(project, key, editor.server.version, {
    engage: lock.engage,
    onLocked: lock.noteRefused,
  });
  const meta = history.load.status === 'ready' ? metaOf(history.load.rows) : NO_META;
  const typeName = useTrackerTypeName(tracker?.typeKey) ?? tracker?.name ?? shown.trackerKey;
  const status = tracker?.statuses.find((s) => s.key === shown.status);

  // — liens et citations (onglets, bandeau) ; l'onglet ouvert vient de l'adresse, sinon d'une mémoire locale
  const links = useTicketLinks(project, key);
  const citations = useTicketCitations(project, key);
  // — sprint du ticket (L78) : bloc Sprint de la colonne des champs ; le déplacement entre sprints revient au responsable du projet
  const sprint = useTicketSprint(project, key);
  // — code (GitLab) et temps passé : onglets Code et Temps, blocs Développement et Temps de la colonne des champs
  const code = useTicketCode(project, key);
  const time = useTicketTime(project, key);
  // — discussion (L27) : commentaires et pièces jointes de l'onglet Discussion
  const discussion = useTicketDiscussion(project, key);
  // — approbation (onglet Approbation, L28) : circuit nominatif et horodaté du tracker
  const approval = useTicketApproval(project, key);
  const [codeAction, setCodeAction] = useState<CodeAction | null>(null);
  const [backporting, setBackporting] = useState(false);
  // Après un acquittement, la citation et son bouton disparaissent : le focus va à l'onglet ouvert (nommé), pas à `body`.
  const article = useRef<HTMLElement>(null);
  const focusTab = () =>
    article.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  const acknowledge = useAcknowledge(project, key, citations.reload, focusTab);
  const [ownTab, setOwnTab] = useState<TicketTab>(DEFAULT_TAB);
  const tab = givenTab ?? ownTab;
  const showTab = givenOnTab ?? setOwnTab;
  // L'onglet Approbation n'existe que quand un circuit est défini sur le tracker (urls.md) : sinon l'onglet par défaut s'ouvre,
  // l'adresse est gardée telle quelle.
  const approvalConfigured = approval.load.status === 'ready' && approval.load.view.configured;
  const activeTab = tab === 'approbation' && !approvalConfigured ? DEFAULT_TAB : tab;

  // Titre : champ du tracker s'il existe, sinon un champ texte obligatoire.
  const titleField: Field = tracker?.fields.find((f) => f.key === 'title') ?? {
    id: 'title',
    key: 'title',
    label: t.title.label,
    type: 'text',
    config: {},
    required: true,
    semanticRole: 'title',
  };
  const title = titleOf(shown.values);
  const titleWritable = canWriteField(titleField, roles) && !heldByOther;
  // Favori et visite du ticket (L81) : le rail nomme un ticket par son titre, sa clé en police à chasse fixe devant.
  const pinEntry = useMemo(() => pinEntryOf('item', project, key, title), [project, key, title]);
  useVisit(pinEntry);

  // — copie de la clé
  const copy = () => {
    const done = () => notify({ message: t.copied(key) });
    const failed = () => notify({ message: t.copyFailed });
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (!clipboard) failed();
    else clipboard.writeText(key).then(done, failed);
  };

  // — transitions : une à la fois, attend l'envoi des modifications en cours
  const [busy, setBusy] = useState<string | null>(null);
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const runTransition = async (transition: TicketTransition) => {
    if (busy !== null) return;
    setTransitionError(null);
    // Un validateur `required_fields` que le client connaît : on dit ce qui manque avant d'envoyer, le serveur refuserait de toute façon.
    const missing = tracker ? missingForTransition(tracker, transition, shown.values) : [];
    if (missing.length > 0) {
      setTransitionError(
        t.transitions.missing(transition.name, missing.map((field) => field.label).join(', ')),
      );
      return;
    }
    setBusy(transition.name);
    const result = await editor.transition(transition.name);
    setBusy(null);
    if (result.ok) {
      const text = t.transitions.done(transition.name, transition.toName);
      setAnnounce(text);
      notify({ message: text });
    } else {
      setTransitionError(
        t.transitions.failed(transition.name, result.message || t.transitions.pendingFirst),
      );
    }
  };

  // — chronomètre (le même que celui de la barre haute)
  const timer = useStoredTimer(username);
  const timing = timer !== null && timer.project === project && timer.ticket === key;
  const startTimer = () => {
    const result = startTracking(username, { project, ticket: key });
    notify({
      message: result.started
        ? t.actions.timerStarted(key)
        : t.actions.timerBusy(result.current.ticket),
    });
  };

  // — raccourcis de la fiche : E modifie le titre, T va aux transitions, L ouvre « Lier », H saisit du temps
  const titleButton = useRef<HTMLButtonElement | null>(null);
  const transitionsBox = useRef<HTMLDivElement>(null);
  useShortcut('edit', () => titleButton.current?.click(), titleWritable);
  useShortcut(
    'transition',
    () => transitionsBox.current?.querySelector<HTMLElement>('button')?.focus(),
    transitions.length > 0,
  );
  const [linking, setLinking] = useState(false);
  const openLink = () => setLinking(true);
  useShortcut('link', openLink, writes && !heldByOther);
  // H : l'onglet Temps s'ouvre et le champ « Durée » prend le focus (saisir du temps vaut 2 actions : H, puis la durée et Entrée)
  const [timeToken, setTimeToken] = useState(0);
  const timeHandled = useRef(0);
  useShortcut(
    'logTime',
    () => {
      showTab('temps');
      setTimeToken((n) => n + 1);
    },
    writes,
  );
  const linkKey = useShortcutLabel('link');
  const linkAria = useShortcutAria('link');
  const transitionKey = useShortcutLabel('transition');

  const metaText = [
    t.meta.version(typeName, shown.version),
    meta.modifiedAt && meta.modifiedBy
      ? t.meta.modified(
          relativeTime(meta.modifiedAt, locale, Date.now(), t.meta.justNow),
          meta.modifiedBy,
        )
      : null,
    meta.createdBy ? t.meta.created(meta.createdBy) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  // — marquage de contrôle export (L62) : l'aperçu d'impact est affiché avant validation dans la fenêtre ; la
  // réponse du PUT tient à jour l'affichage jusqu'au prochain rechargement (flux `artifact`, version suivante)
  const canMark = roles.includes('athena-admin') || roles.includes('athena-pm');
  const [marking, setMarking] = useState<{ value: string | null; version: number } | null>(null);
  const markingShown =
    marking !== null && shown.version < marking.version
      ? marking.value
      : (shown.exportControl ?? null);
  const protection = (PROTECTIONS as readonly string[]).includes(markingShown ?? '')
    ? (markingShown as (typeof PROTECTIONS)[number])
    : 'none';

  const saveText =
    editor.status === 'saving'
      ? t.save.saving
      : editor.status === 'saved' && editor.savedAt !== null
        ? t.save.saved(formatTime(editor.savedAt, locale))
        : '';

  const editable = (field: Field) =>
    !heldByOther &&
    (EDITABLE_TYPES as readonly string[]).includes(field.type) &&
    canWriteField(field, roles);
  // Les personnes à choisir ne se lisent que si un champ « personne » modifiable est montré, ou si la personne peut écrire (les
  // mentions « @ » du texte riche et du composer de commentaire en ont besoin, L27).
  const shownFields = [...layout.content, ...layout.sections.flatMap((s) => s.fields)];
  const people = useProjectPeople(
    project,
    shownFields.some((field) => field.type === 'user' && editable(field)) || writes,
  );
  // Les personnes mentionnables (`@identifiant` = `username`) et les tickets citables du projet, pour l'éditeur Markdown du texte
  // riche et celui du fil de discussion. Les suggestions de `@` viennent de la recherche du ticket (L85 : seules les personnes
  // qui peuvent le lire) ; les membres du projet, et les personnes déjà trouvées, nomment les mentions dans les textes rendus.
  const mentionSearch = useMentionSearch(project, key, writes);
  const mentionables: Mentionable[] = useMemo(() => {
    const members =
      people.status === 'ready'
        ? people.people.map((p) => ({ handle: p.handle, name: p.name }))
        : [];
    const handles = new Set(members.map((p) => p.handle));
    return [...members, ...mentionSearch.seen.filter((p) => !handles.has(p.handle))];
  }, [people, mentionSearch.seen]);
  const suggestions = useTicketSuggestions(project, writes);
  const ticketSuggestions: TicketSuggestion[] =
    suggestions.status === 'ready' ? [...suggestions.tickets] : [];
  // Le nom d'une personne choisie à l'instant n'est pas encore dans la réponse du serveur : la liste des membres le donne.
  const names =
    people.status === 'ready'
      ? { ...Object.fromEntries(people.people.map((p) => [p.id, p.name])), ...shown.userNames }
      : shown.userNames;

  // L'arrivée d'un commentaire ou d'une pièce jointe d'autrui (flux `ticket`) est dite dans une région `status` (revue L27).
  const remoteNotice = discussion.remote
    ? discussion.remote.kind === 'comment'
      ? discussion.remote.action === 'added'
        ? t.remote.commentAdded
        : t.remote.commentRemoved
      : discussion.remote.action === 'added'
        ? t.remote.attachmentAdded
        : t.remote.attachmentRemoved
    : '';

  // Un champ qui apparaît ou disparaît (une valeur modifiée en rend un autre visible, `visibleWhen`) est dit à qui ne le voit pas.
  const keysNow = shownKeys(layout);
  const seen = useRef<{ ticket: string; keys: string[] } | null>(null);
  const [visibilityNotice, setVisibilityNotice] = useState('');
  const keysSignature = keysNow.join('\n');
  useEffect(() => {
    const before = seen.current;
    seen.current = { ticket: key, keys: keysNow };
    if (before === null || before.ticket !== key) {
      setVisibilityNotice('');
      return;
    }
    const { appeared, gone } = visibilityChanges(before.keys, keysNow, tracker);
    setVisibilityNotice(
      [...appeared.map(t.fields.appeared), ...gone.map(t.fields.disappeared)].join(' '),
    );
    // `keysNow` ne change que si `keysSignature` change : la liste n'est donc pas une dépendance
  }, [key, keysSignature]);

  // Une saisie de texte ouverte dans un champ qui disparaît (un changement venu d'une autre personne, un refus du serveur, « Garder la
  // version du serveur ») n'est pas perdue en silence : un toast persistant la restitue, avec de quoi la copier. Un champ qui se
  // démonte parce que la fiche se ferme n'est pas un champ qui disparaît : le contrôle attend la fin du démontage.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const giveBack = (label: string, draft: string) => {
    const detail = { label: t.fields.draftLabel(label), text: draft };
    const copy = () => {
      const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
      const done = () => notify({ message: t.fields.draftCopied });
      // La copie échoue (adresse en HTTP, droit refusé) : le toast d'origine se ferme à l'appui, donc la saisie ENTIÈRE est redite dans un
      // toast persistant, dont la zone prend le focus avec le texte sélectionné (Ctrl C), sinon elle serait perdue.
      const failed = () =>
        notify(
          { message: t.fields.draftCopyFailed(label), detail, focusDetail: true },
          { persistent: true },
        );
      if (!clipboard) failed();
      else clipboard.writeText(draft).then(done, failed);
    };
    // Le texte entier est dans une zone en lecture seule du toast (défilante, sélectionnable) ; la phrase seule est annoncée.
    notify(
      {
        message: t.fields.lostDraft(label),
        detail,
        actionLabel: t.fields.copyDraft,
        onAction: copy,
      },
      { persistent: true },
    );
  };
  const lostDraft = (fieldKey: string, label: string, draft: string) => {
    // Le champ disparaît avec sa saisie ouverte : il ne compte plus parmi les champs ouverts, sinon le verrou ne serait jamais rendu.
    openFields.current.delete(fieldKey);
    if (openFields.current.size === 0 && editorIdle.current()) lock.release(idle);
    setTimeout(() => {
      if (alive.current) giveBack(label, draft);
    }, 0);
  };
  // « Garder la version du serveur » abandonne la saisie : le texte qu'elle contenait est rendu de la même façon.
  const keepTheirs = () => {
    const dropped = [...editor.pending]
      .map((fieldKey) => tracker?.fields.find((f) => f.key === fieldKey))
      .filter((f): f is Field => f !== undefined && (f.type === 'text' || f.type === 'richtext'))
      .map((f) => ({ label: f.label, text: shown.values[f.key] }))
      .filter(
        (d): d is { label: string; text: string } => typeof d.text === 'string' && d.text !== '',
      )
      // un même texte sous un même libellé n'est rendu qu'une fois
      .filter((d, i, all) => all.findIndex((o) => o.label === d.label && o.text === d.text) === i);
    void editor.keepTheirs();
    for (const d of dropped) giveBack(d.label, d.text);
  };

  // — verrou d'édition (D-40) : modifications que le verrou d'une autre personne empêche d'envoyer, reprise de la main, annonce du rendu
  const lockedOut = (dropped: Record<string, unknown>) => {
    const labels: string[] = [];
    for (const [fieldKey, value] of Object.entries(dropped)) {
      const field = tracker?.fields.find((f) => f.key === fieldKey);
      const label = field?.label ?? fieldKey;
      labels.push(label);
      // un texte se copie : il est rendu en entier ; un choix, un nombre ou une case se refait d'un geste
      if (
        (field?.type === 'text' || field?.type === 'richtext') &&
        typeof value === 'string' &&
        value !== ''
      )
        giveBack(label, value);
    }
    setLostFields(labels);
  };
  // Champs ouverts : le verrou se prend à la première ouverture, et se rend tout de suite quand le dernier champ ouvert se referme sans rien
  // modifier (`Échap`, clic ailleurs sans changement), s'il ne reste ni envoi en cours ni modification en attente (D-40).
  const openFields = useRef(new Set<string>());
  const editing = (fieldKey: string, active: boolean) => {
    if (active) {
      openFields.current.add(fieldKey);
      void lock.engage();
      return;
    }
    openFields.current.delete(fieldKey);
    // Le rendu part après un court délai : `idle` est relu à ce moment-là (un champ a pu s'ouvrir, un envoi partir entre-temps).
    if (openFields.current.size === 0 && editor.isIdle()) lock.release(idle);
  };
  const idle = () => openFields.current.size === 0 && editorIdle.current();
  // Une valeur modifiée n'est plus une annulation possible : le champ sort des champs ouverts, et le verrou reste tenu.
  const commit = (fieldKey: string, value: unknown) => {
    openFields.current.delete(fieldKey);
    editor.edit(fieldKey, value);
  };
  const manager = useProjectManager(project, state.status === 'ready' ? state.session : undefined);
  const [confirming, setConfirming] = useState(false);
  const [taking, setTaking] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const takeOver = async (close: () => void) => {
    if (taking) return;
    setTaking(true);
    setLockError(null);
    const result = await lock.takeover();
    setTaking(false);
    close();
    if (result.ok) notify({ message: t.lock.takeoverDone(key) });
    else setLockError(t.lock.takeoverFailed(result.message));
  };
  // Le verrou est rendu par la personne qui l'avait : la fiche se déverrouille toute seule, et le dit.
  const heldBy = useRef<string | null>(null);
  useEffect(() => {
    const now = lock.state;
    if (now.kind === 'other') {
      heldBy.current = now.holderName;
      return;
    }
    const before = heldBy.current;
    heldBy.current = null;
    if (before !== null && now.kind === 'free') setAnnounce(t.lock.released(before));
    if (now.kind === 'mine') setLockError(null);
    // la liste des champs perdus n'a de sens que tant que le message de perte est affiché
    setLostFields((fields) => (fields.length > 0 && lock.loss === null ? [] : fields));
  }, [lock.state, lock.loss]);

  const row = (field: Field, layoutKind: 'row' | 'block') => (
    <FieldRow
      key={field.key}
      field={field}
      value={shown.values[field.key]}
      editable={editable(field)}
      restriction={restrictionOf(field, roles)}
      pending={editor.pending.has(field.key)}
      error={editor.errors[field.key]}
      userNames={names}
      people={people}
      mentionables={mentionables}
      tickets={ticketSuggestions}
      onCommit={(value) => commit(field.key, value)}
      onDismissError={() => editor.clearError(field.key)}
      onEditing={(active) => editing(field.key, active)}
      onLostDraft={(draft) => lostDraft(field.key, field.label, draft)}
      layout={layoutKind}
      titleLevel={sectionLevel}
    />
  );

  // Le bandeau « Citation suspecte » a sa place dans la colonne du contenu, même quand le tracker n'a aucun champ de contenu.
  const suspected =
    citations.load.status === 'ready' && citations.load.citations.some((c) => c.suspect);
  const Heading = mode === 'page' ? 'h1' : 'h2';
  // Les intertitres se rangent sous le titre du ticket.
  const sectionLevel = mode === 'page' ? 'h2' : 'h3';
  const AsideTag = mode === 'page' ? 'aside' : 'div';
  const SectionTitle = sectionLevel;
  const titleDisplay = (open: () => void, opener: MutableRefObject<HTMLButtonElement | null>) => {
    const text = title || t.title.empty;
    const className = title ? 'ath-ticket__title' : 'ath-ticket__title ath-ticket__title--empty';
    if (!titleWritable) return <Heading className={className}>{text}</Heading>;
    // Le bouton est dans le titre (et non l'inverse) : un bouton ne garde pas le rôle « titre » de ses enfants.
    return (
      <Heading className={className}>
        <button
          ref={(node) => {
            opener.current = node;
            titleButton.current = node;
          }}
          type="button"
          className="ath-ticket__title-button"
          title={t.title.edit}
          onClick={open}
        >
          {text}
        </button>
      </Heading>
    );
  };

  return (
    <MentionSearchContext.Provider value={mentionSearch.search}>
      <article
        ref={article}
        className={`ath-ticket ath-ticket--${mode}`}
        aria-label={t.region(key)}
      >
        <header className="ath-ticket__head">
          {lock.loss ? (
            <div role="alert" className="ath-ticket__notice ath-ticket__notice--conflict">
              <p className="ath-ticket__lock-line">
                <Icon name="lock" size="sm" />
                <strong>{t.lock.lost(lock.loss.holderName)}</strong>
              </p>
              {lostFields.length > 0 ? <p>{t.lock.lostFields(lostFields.join(', '))}</p> : null}
              <Button variant="secondary" size="sm" onPress={lock.dismissLoss}>
                {t.lock.dismiss}
              </Button>
            </div>
          ) : lock.state.kind === 'other' ? (
            <div role="status" className="ath-ticket__notice ath-ticket__notice--locked">
              <p className="ath-ticket__lock-line">
                <Icon name="lock" size="sm" />
                <strong>
                  {t.lock.heldBy(lock.state.holderName, formatTime(lock.state.since, locale))}
                </strong>
              </p>
              <p>{t.lock.readOnly}</p>
              {manager ? (
                <Button variant="secondary" size="sm" onPress={() => setConfirming(true)}>
                  {t.lock.takeover}
                </Button>
              ) : null}
            </div>
          ) : null}
          {lockError ? (
            <p role="alert" className="ath-ticket__notice ath-ticket__notice--error">
              {lockError}
            </p>
          ) : null}
          <div className="ath-ticket__identity">
            <button
              type="button"
              className="ath-ticket__key"
              aria-label={t.copyKey(key)}
              onClick={copy}
            >
              <KeyChip variant="boxed">{key}</KeyChip>
            </button>
            <span className="ath-ticket__meta">{metaText}</span>
            <span className="ath-ticket__protection" data-level={protection}>
              <span className="ath-visually-hidden">{t.protection.label} : </span>
              {t.protection[protection]}
            </span>
          </div>
          {titleWritable ? (
            <InPlaceText
              field={titleField}
              value={shown.values[titleField.key]}
              multiline={false}
              onCommit={(value) => commit(titleField.key, value)}
              onDismissError={() => editor.clearError(titleField.key)}
              onEditing={(active) => editing(titleField.key, active)}
              onLostDraft={(draft) => lostDraft(titleField.key, titleField.label, draft)}
              trigger={titleDisplay}
            />
          ) : (
            titleDisplay(() => undefined, { current: null })
          )}
          {editor.errors[titleField.key] ? (
            <p role="alert" className="ath-ticket__field-error">
              {t.fields.refused(titleField.label, editor.errors[titleField.key] ?? '')}
            </p>
          ) : null}
          <div className="ath-ticket__actions">
            <StatusPill tone={toneOf(status?.color)} label={status?.name ?? shown.status} />
            <FavoriteToggle entry={pinEntry} subject={pinSubjects.item(key)} />
            {runsPlugins ? (
              <Button variant="ghost" size="sm" onPress={() => setPluginOpen(true)}>
                {pluginTexts.action}
              </Button>
            ) : null}
            {runsPlugins ? (
              <PluginActionDialog
                isOpen={pluginOpen}
                onOpenChange={setPluginOpen}
                ticketKey={key}
                version={shown.version}
              />
            ) : null}
            {canMark ? (
              <MarkingMenu
                project={project}
                ticketKey={key}
                current={protection}
                canMark={canMark}
                onMarked={(value, version) => setMarking({ value, version })}
              />
            ) : null}
            {transitions.length > 0 ? (
              <div
                ref={transitionsBox}
                role="group"
                aria-label={t.transitions.label}
                className="ath-ticket__group"
              >
                {transitions.map((transition, index) => (
                  <Button
                    key={transition.name}
                    variant="secondary"
                    size="sm"
                    isPending={busy === transition.name}
                    isDisabled={heldByOther || (busy !== null && busy !== transition.name)}
                    onPress={() => void runTransition(transition)}
                  >
                    {transition.name}
                    {index === 0 && transitionKey ? <Kbd>{transitionKey}</Kbd> : null}
                  </Button>
                ))}
              </div>
            ) : null}
            {writes ? (
              <>
                <span className="ath-ticket__divider" aria-hidden="true" />
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={heldByOther}
                  onPress={openLink}
                  {...(linkAria ? { keyShortcuts: linkAria } : {})}
                >
                  {t.actions.link}
                  {linkKey ? <Kbd>{linkKey}</Kbd> : null}
                </Button>
                <Button variant="secondary" size="sm" isDisabled={timing} onPress={startTimer}>
                  {timing ? t.actions.timerRunning : t.actions.timerStart}
                </Button>
              </>
            ) : null}
          </div>
          {writes ? (
            <LinkDialog
              isOpen={linking}
              onOpenChange={setLinking}
              project={project}
              ticket={key}
              onLinked={links.reload}
            />
          ) : null}
          {writes ? (
            <>
              <CodeDialog
                action={codeAction}
                onClose={() => setCodeAction(null)}
                project={project}
                ticket={key}
                repos={code.repos.status === 'ready' ? code.repos.repos : []}
                defaultType={branchTypeFor(tracker?.typeKey)}
                onDone={code.reload}
              />
              <BackportDialog
                isOpen={backporting}
                onOpenChange={setBackporting}
                project={project}
                ticket={key}
                onDone={code.reload}
              />
            </>
          ) : null}
          {editor.refusal ? (
            <p role="alert" className="ath-ticket__notice ath-ticket__notice--error">
              {t.save.refused(editor.refusal)}
            </p>
          ) : null}
          {transitionError ? (
            <p role="alert" className="ath-ticket__notice ath-ticket__notice--error">
              {transitionError}
            </p>
          ) : null}
          <p role="status" className="ath-ticket__save">
            {announce && saveText === '' ? announce : saveText}
          </p>
          <p role="status" className="ath-visually-hidden ath-ticket__visibility">
            {visibilityNotice}
          </p>
          <p role="status" className="ath-visually-hidden ath-ticket__remote">
            {remoteNotice}
          </p>
          {editor.conflict ? (
            <div role="alert" className="ath-ticket__notice ath-ticket__notice--conflict">
              <strong>{t.conflict.title}</strong>
              <p>
                {editor.failure !== null
                  ? t.conflict.unreadable
                  : editor.conflict.latest
                    ? t.conflict.message(editor.conflict.latest.version)
                    : t.conflict.messageUnknown}
              </p>
              <div className="ath-ticket__group">
                <Button variant="primary" size="sm" onPress={() => void editor.keepMine()}>
                  {t.conflict.mine}
                </Button>
                <Button variant="secondary" size="sm" onPress={keepTheirs}>
                  {t.conflict.theirs}
                </Button>
              </div>
            </div>
          ) : editor.failure !== null ? (
            <div role="alert" className="ath-ticket__notice ath-ticket__notice--error">
              <p>{editor.failure ? t.save.failed(editor.failure) : t.save.failedUnknown}</p>
              <Button variant="secondary" size="sm" onPress={editor.retry}>
                {t.save.retry}
              </Button>
            </div>
          ) : null}
        </header>
        <Modal
          role="alertdialog"
          size="sm"
          title={t.lock.takeoverTitle(key)}
          closeLabel={t.lock.close}
          isOpen={confirming && lock.state.kind === 'other'}
          onOpenChange={setConfirming}
          footer={(close) => (
            <>
              <Button variant="secondary" onPress={close}>
                {t.lock.takeoverCancel}
              </Button>
              <Button variant="primary" isPending={taking} onPress={() => void takeOver(close)}>
                {t.lock.takeover}
              </Button>
            </>
          )}
        >
          <p>{lock.state.kind === 'other' ? t.lock.takeoverText(lock.state.holderName) : ''}</p>
        </Modal>
        <div className="ath-ticket__body">
          {layout.content.length > 0 || suspected ? (
            <div className="ath-ticket__main">
              {layout.content.map((field) => row(field, 'block'))}
              {citations.load.status === 'ready' ? (
                <SuspectBanner
                  citations={citations.load.citations}
                  canWrite={writes && !heldByOther}
                  acknowledge={acknowledge}
                  onShowLinks={() => showTab('liens')}
                />
              ) : null}
            </div>
          ) : null}
          {
            // En page, la colonne est un point de repère complémentaire ; dans le tiroir (un dialogue), un `aside` imbriqué
            // violerait `landmark-complementary-is-top-level` : c'est alors une simple `div`.
            <AsideTag
              className="ath-ticket__aside"
              {...(mode === 'page' ? { 'aria-label': t.infoLabel } : {})}
            >
              {layout.sections.map((section, index) => (
                <section key={`${section.title}:${index}`} className="ath-ticket__section">
                  {layout.sections.length > 1 || section.title !== t.fields.section ? (
                    <SectionTitle className="ath-ticket__section-title">
                      {section.title}
                    </SectionTitle>
                  ) : null}
                  <dl className="ath-ticket__fields">{section.fields.map((f) => row(f, 'row'))}</dl>
                </section>
              ))}
              <DevelopmentBlock
                code={code}
                canWrite={writes}
                titleLevel={sectionLevel}
                onNewBranch={() => setCodeAction({ kind: 'branch' })}
                onBackport={() => setBackporting(true)}
              />
              <SprintBlock
                project={project}
                ticket={key}
                load={sprint.load}
                rights={sprintRightsOf(
                  sprint.load.status === 'ready' ? sprint.load.sprint : null,
                  writes && !heldByOther,
                  manager && !heldByOther,
                )}
                titleLevel={sectionLevel}
                onMoved={sprint.reload}
              />
              <TimeBlock
                time={time}
                estimate={figureOf(tracker?.fields ?? [], shown.values, 'estimate', roles)}
                remaining={figureOf(tracker?.fields ?? [], shown.values, 'remaining', roles)}
                locale={locale}
                titleLevel={sectionLevel}
              />
              <ApprovalBlock approval={approval} locale={locale} titleLevel={sectionLevel} />
            </AsideTag>
          }
          <div className="ath-ticket__tabs">
            <TicketTabs
              project={project}
              ticket={{
                key,
                title: title || t.title.empty,
                status: { label: status?.name ?? shown.status, tone: toneOf(status?.color) },
                version: shown.version,
              }}
              mode={mode}
              tab={activeTab}
              onTab={showTab}
              links={links}
              citations={citations}
              acknowledge={acknowledge}
              canWrite={writes && !heldByOther}
              onLocked={lock.noteRefused}
              onFocusTab={focusTab}
              code={code}
              canAct={writes}
              isAdmin={roles.includes('athena-admin')}
              onNewBranch={() => setCodeAction({ kind: 'branch' })}
              onNewMr={(branch) => setCodeAction({ kind: 'mr', branch })}
              onBackport={() => setBackporting(true)}
              time={time}
              user={{ id: user?.id ?? '', username, roles }}
              onStartTimer={startTimer}
              timeFocus={{ token: timeToken, handled: timeHandled }}
              discussion={discussion}
              mentionables={mentionables}
              ticketSuggestions={ticketSuggestions}
              tracker={tracker}
              history={history}
              approval={approval}
            />
          </div>
        </div>
      </article>
    </MentionSearchContext.Provider>
  );
}
