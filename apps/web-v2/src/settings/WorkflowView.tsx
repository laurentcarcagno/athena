import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Button,
  Modal,
  Table,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import { ImpactPreview } from './StatutsView';
import {
  WF_NODE,
  addTransitionBodyOf,
  layoutWorkflow,
  type AddTransitionForm,
  type StatusView,
  type TransitionView,
} from './tracker-config-model';
import { useTransitionWrites } from './use-tracker-settings';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

const short = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};

/**
 * La section Workflow de `/p/:p/parametres/trackers/:tracker` (lot L64, phase J) : le graphe des transitions du
 * tracker en SVG maison (machine à états reprise de la v1 `WorkflowEditor`, D-43) et la liste des transitions.
 *
 * Édition des transitions **au clavier** : les nœuds sont des boutons ; les flèches déplacent le focus d'un statut
 * à l'autre, `Entrée` choisit le départ puis l'arrivée (`Échap` annule), la fenêtre suivante demande le nom de la
 * transition avec l'aperçu d'impact avant validation (`POST …/transitions` ; l'API n'a ni modification ni
 * suppression de transition, B-20).
 */
export function WorkflowView({
  project,
  tracker,
  statuses,
  transitions,
  artifacts,
  reload,
  canWrite,
}: {
  project: string;
  tracker: string;
  statuses: readonly StatusView[];
  transitions: readonly TransitionView[];
  artifacts: number;
  reload: () => void;
  canWrite: boolean;
}) {
  const t = useT();
  const W = t.settings.tracker.workflow;
  const writes = useTransitionWrites(project, tracker, reload);

  const layout = useMemo(
    () => layoutWorkflow(statuses, transitions, canWrite),
    [statuses, transitions, canWrite],
  );
  const nodeById = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const nodeRefs = useRef(new Map<string, SVGGElement>());

  const [source, setSource] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ from: string; to: string } | null>(null);

  const labelOf = (id: string): string => {
    const node = nodeById.get(id);
    return node ? (node.label !== '' ? node.label : W.anyState) : id;
  };
  const keyOf = (id: string): string | null => nodeById.get(id)?.key ?? null;
  const nameOfKey = (key: string | null): string =>
    key === null ? W.fromAny : (statuses.find((s) => s.key === key)?.name ?? key);

  const pick = (id: string) => {
    if (!canWrite) return;
    if (source === null) {
      setSource(id);
      return;
    }
    if (source === id) {
      setSource(null);
      return;
    }
    setDraft({ from: source, to: id });
    setSource(null);
  };

  /** Flèches : focus sur le nœud le plus proche dans la direction ; Entrée/Espace : choisir ; Échap : annuler. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (!canWrite) return;
    const id = (event.target as HTMLElement).dataset?.['nodeId'];
    if (typeof id !== 'string') return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      pick(id);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setSource(null);
      return;
    }
    const dir = ARROWS[event.key];
    if (!dir) return;
    event.preventDefault();
    const current = nodeById.get(id);
    if (!current) return;
    const cxp = current.x + WF_NODE.w / 2;
    const cyp = current.y + WF_NODE.h / 2;
    let best: string | null = null;
    let bestScore = Infinity;
    for (const n of layout.nodes) {
      if (n.id === id) continue;
      const dx = n.x + WF_NODE.w / 2 - cxp;
      const dy = n.y + WF_NODE.h / 2 - cyp;
      if (dir[0] !== 0 && Math.sign(dx) !== dir[0]) continue;
      if (dir[1] !== 0 && Math.sign(dy) !== dir[1]) continue;
      const primary = dir[0] !== 0 ? Math.abs(dx) : Math.abs(dy);
      const secondary = dir[0] !== 0 ? Math.abs(dy) : Math.abs(dx);
      const score = primary + secondary / 10_000;
      if (score < bestScore) {
        bestScore = score;
        best = n.id;
      }
    }
    if (best !== null) nodeRefs.current.get(best)?.focus();
  };

  const columns = useMemo<TableColumn<TransitionView>[]>(
    () => [
      { id: 'name', header: W.table.name, accessor: (row) => row.name },
      {
        id: 'from',
        header: W.table.from,
        accessor: (row) => nameOfKey(row.fromKey),
        cell: (row) => (
          <>
            {nameOfKey(row.fromKey)}{' '}
            {row.fromKey !== null ? (
              <span className="ath-settings__mono">{row.fromKey}</span>
            ) : null}
          </>
        ),
      },
      {
        id: 'to',
        header: W.table.to,
        accessor: (row) => nameOfKey(row.toKey),
        cell: (row) => (
          <>
            {nameOfKey(row.toKey)} <span className="ath-settings__mono">{row.toKey}</span>
          </>
        ),
      },
    ],
    [W, statuses],
  );

  const messages: TableMessages = W.table.messages;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-workflow-title">
      <h2 className="ath-settings__section-title" id="ath-settings-workflow-title">
        {W.title}
      </h2>
      <p className="ath-page__lead">{W.intro(tracker)}</p>
      <div
        className="ath-settings__wf"
        role="group"
        aria-label={W.graphLabel(tracker)}
        onKeyDown={onKeyDown}
      >
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="ath-settings__wf-svg"
          width="100%"
          height={layout.height}
          preserveAspectRatio="xMidYMin meet"
        >
          <defs>
            <marker
              id="ath-settings-wf-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto-start-reverse"
            >
              <path className="ath-settings__wf-arrow" d="M 0 0 L 10 5 L 0 10 z" />
            </marker>
          </defs>
          {layout.edges.map((edge) => (
            <g key={edge.id}>
              <path
                d={edge.path}
                className={cx('ath-settings__wf-edge', edge.dashed && 'ath-settings__wf-edge--any')}
                markerEnd="url(#ath-settings-wf-arrow)"
                fill="none"
              >
                <title>{`${edge.name} : ${labelOf(edge.from)} → ${labelOf(edge.to)}`}</title>
              </path>
              <text
                className="ath-settings__wf-edge-label"
                x={edge.labelX}
                y={edge.labelY + 3}
                textAnchor="middle"
              >
                {short(edge.name, 18)}
              </text>
            </g>
          ))}
          {layout.nodes.map((node) => (
            <g
              key={node.id}
              data-node-id={node.id}
              ref={(el) => {
                if (el) nodeRefs.current.set(node.id, el);
                else nodeRefs.current.delete(node.id);
              }}
              className={cx(
                'ath-settings__wf-node',
                `ath-settings__wf-node--${node.tone}`,
                source === node.id && 'ath-settings__wf-node--selected',
                canWrite && 'ath-settings__wf-node--editable',
              )}
              transform={`translate(${node.x} ${node.y})`}
              role={canWrite ? 'button' : 'img'}
              tabIndex={canWrite ? 0 : undefined}
              aria-label={
                canWrite ? W.nodeAria(labelOf(node.id), source === node.id) : labelOf(node.id)
              }
              aria-pressed={canWrite ? source === node.id : undefined}
              onClick={() => pick(node.id)}
            >
              <rect
                className="ath-settings__wf-node-box"
                width={WF_NODE.w}
                height={WF_NODE.h}
                rx={8}
              />
              <text
                className="ath-settings__wf-node-label"
                x={WF_NODE.w / 2}
                y={WF_NODE.h / 2 + 4}
                textAnchor="middle"
              >
                {short(labelOf(node.id), 20)}
              </text>
            </g>
          ))}
        </svg>
      </div>
      {canWrite ? (
        <>
          <p className="ath-settings__muted" role="status">
            {source !== null ? W.pickSource(labelOf(source)) : W.pickNone}
          </p>
          <p className="ath-settings__muted">{W.keysHint}</p>
        </>
      ) : null}
      {transitions.length === 0 ? (
        <p className="ath-settings__empty">{W.empty}</p>
      ) : (
        <Table
          label={W.table.tableLabel(tracker)}
          columns={columns}
          rows={transitions as TransitionView[]}
          getRowId={(row) => row.id}
          getRowLabel={(row) => row.name}
          messages={messages}
        />
      )}
      {canWrite && draft !== null ? (
        <AddTransitionDialog
          draft={draft}
          onClose={() => setDraft(null)}
          statuses={statuses}
          tracker={tracker}
          artifacts={artifacts}
          labelOf={labelOf}
          keyOf={keyOf}
          writes={writes}
        />
      ) : null}
    </section>
  );
}

/** `POST …/transitions` : nom de la transition choisie au clavier, aperçu d'impact avant validation (B-19). */
function AddTransitionDialog({
  draft,
  onClose,
  statuses,
  tracker,
  artifacts,
  labelOf,
  keyOf,
  writes,
}: {
  draft: { from: string; to: string };
  onClose: () => void;
  statuses: readonly StatusView[];
  tracker: string;
  artifacts: number;
  labelOf: (id: string) => string;
  keyOf: (id: string) => string | null;
  writes: ReturnType<typeof useTransitionWrites>;
}) {
  const t = useT();
  const W = t.settings.tracker.workflow;
  const D = W.dialogs.add;
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const fromLabel = labelOf(draft.from);
  const toLabel = labelOf(draft.to);

  // Le nom est proposé à l'ouverture : « Départ → Arrivée ».
  useEffect(() => {
    setName(`${fromLabel} → ${toLabel}`);
    setFailure(null);
  }, [fromLabel, toLabel]);

  const form: AddTransitionForm = {
    name,
    from: keyOf(draft.from),
    to: keyOf(draft.to) ?? '',
  };
  const body = addTransitionBodyOf(form, statuses);

  const submit = async () => {
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.add(body);
      onClose();
      notify({ message: W.notifications.added(name.trim()) });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
        }
      }}
      size="md"
      title={D.title(fromLabel, toLabel)}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={body === null}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={D.name}
          value={name}
          hint={D.nameHint}
          maxLength={100}
          onChange={setName}
        />
        <ImpactPreview title={W.impact.title}>
          {body !== null ? (
            <>
              <p>{W.impact.add(name.trim(), fromLabel, toLabel, tracker, artifacts)}</p>
              <p className="ath-settings__impact-note">{W.impact.noEdit}</p>
              <p className="ath-settings__impact-note">{W.impact.clientNote}</p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{D.invalid}</p>
          )}
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
