import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, ErrorState, KeyChip, Modal, Select, Skeleton, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { useShell } from '../shell/shell-context';
import { ImpactPreview } from '../settings/StatutsView';
import { readableOf } from '../settings/use-settings';
import {
  EMPTY_PROJECT_DRAFT,
  PROJECT_NAME_MAX,
  creationImpactOf,
  draftProblems,
  filterProjects,
  normalizeKey,
  type CreationTemplate,
  type ProjectDraft,
  type ProjectRow,
} from './projects-model';
import { useCreateProject, useCreationTemplates, useProjectList } from './use-projects';
import '../settings/settings.css';
import './projects.css';

const enc = encodeURIComponent;

/**
 * L'écran Projets (`/projets`, lot L73, phase L) : la liste des projets visibles (`GET /v1/projects`, clé en mono,
 * nom menant à la vue d'ensemble `/p/:p`), un filtre sur la clé et le nom, et pour un administrateur « Créer un
 * projet » (`POST /v1/projects`) : clé, nom, gabarit de projet et sa version, criticité, avec l'aperçu d'impact
 * calculé côté client avant « Valider ». Le projet créé s'ouvre.
 */
export function ProjectsScreen() {
  const t = useT();
  const P = t.projects;
  const shell = useShell();
  const isAdmin = shell.roles.has('admin');
  const list = useProjectList();
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const rows = list.state.status === 'ready' ? list.state.value : null;
  const shown = useMemo(() => (rows === null ? [] : filterProjects(rows, query)), [rows, query]);

  return (
    <div className="ath-page ath-projects">
      <div className="ath-projects__head">
        <h1 className="ath-page__title">{t.shell.screens.projects}</h1>
        {isAdmin ? (
          <Button variant="primary" onPress={() => setCreateOpen(true)}>
            {P.create.button}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{P.lead}</p>
      {list.state.status === 'loading' ? (
        <Skeleton label={P.loading} lines={5} />
      ) : list.state.status === 'error' ? (
        <ErrorState
          title={P.loadError.title}
          message={list.state.message}
          retry={{ label: P.loadError.retry, onPress: list.reload }}
          headingLevel={2}
        />
      ) : rows === null || rows.length === 0 ? (
        <p className="ath-projects__empty">
          {P.empty} {isAdmin ? P.emptyAdmin : P.emptyOther}
        </p>
      ) : (
        <>
          <div className="ath-projects__filter">
            <TextField
              label={P.filter.label}
              placeholder={P.filter.placeholder}
              type="search"
              value={query}
              maxLength={200}
              onChange={setQuery}
            />
            <p className="ath-projects__count" role="status">
              {P.count(shown.length, rows.length)}
            </p>
          </div>
          {shown.length === 0 ? (
            <p className="ath-projects__empty">{P.noMatch}</p>
          ) : (
            <ProjectTable rows={shown} />
          )}
        </>
      )}
      {isAdmin ? (
        <CreateProjectDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          existing={rows ?? []}
          reload={list.reload}
        />
      ) : null}
    </div>
  );
}

/** Le tableau des projets : clé, nom (lien vers la vue d'ensemble). */
function ProjectTable({ rows }: { rows: readonly ProjectRow[] }) {
  const t = useT();
  const P = t.projects;
  return (
    <div className="ath-projects__table">
      <table>
        <caption>{P.table.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{P.table.key}</th>
            <th scope="col">{P.table.name}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>
                <KeyChip variant="boxed" size="sm">
                  {row.key}
                </KeyChip>
              </td>
              <td>
                <Link className="ath-projects__link" to={`/p/${enc(row.key)}`}>
                  {row.name}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** « Créer un projet » (`POST /v1/projects`), aperçu d'impact avant validation. */
function CreateProjectDialog({
  open,
  onOpenChange,
  existing,
  reload,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: readonly ProjectRow[];
  reload: () => void;
}) {
  const t = useT();
  const P = t.projects;
  const D = P.create;
  const navigate = useNavigate();
  const templates = useCreationTemplates(open);
  const create = useCreateProject(reload);
  const [draft, setDraft] = useState<ProjectDraft>(EMPTY_PROJECT_DRAFT);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const catalog: CreationTemplate[] =
    templates.state.status === 'ready' ? templates.state.value : [];
  const existingKeys = useMemo(() => new Set(existing.map((p) => p.key)), [existing]);
  const problems = draftProblems(draft, existingKeys, catalog);
  const impact = creationImpactOf(draft, existingKeys, catalog);
  const chosen = catalog.find((tpl) => tpl.key === draft.template) ?? null;
  const key = normalizeKey(draft.key);

  const set = (patch: Partial<ProjectDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const close = () => {
    onOpenChange(false);
    setFailure(null);
  };

  const submit = async () => {
    if (impact === null) return;
    setPending(true);
    setFailure(null);
    try {
      const created = await create(draft, existingKeys, catalog);
      setDraft(EMPTY_PROJECT_DRAFT);
      onOpenChange(false);
      notify({ message: P.notifications.created(created.name, created.key) });
      navigate(`/p/${enc(created.key)}`);
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const keyError =
    draft.key.trim() === ''
      ? undefined
      : problems.includes('key')
        ? D.keyInvalid
        : problems.includes('keyTaken')
          ? D.keyTaken(key)
          : undefined;

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      size="md"
      title={D.title}
      closeLabel={D.cancel}
      footer={(dismiss) => (
        <>
          <Button variant="secondary" onPress={dismiss}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={impact === null}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <div className="ath-settings__row2">
          <TextField
            label={D.key}
            mono
            value={draft.key}
            hint={D.keyHint}
            maxLength={10}
            {...(keyError !== undefined ? { errorMessage: keyError } : {})}
            onChange={(value) => set({ key: value })}
          />
          <TextField
            label={D.name}
            value={draft.name}
            maxLength={PROJECT_NAME_MAX}
            onChange={(name) => set({ name })}
          />
        </div>
        {templates.state.status === 'loading' ? (
          <Skeleton label={D.templatesLoading} lines={1} />
        ) : templates.state.status === 'error' ? (
          <ErrorState
            title={D.templatesError}
            message={templates.state.message}
            retry={{ label: D.templatesRetry, onPress: templates.reload }}
            headingLevel={3}
          />
        ) : (
          <Select
            label={D.template}
            hint={D.templateHint}
            value={draft.template}
            options={[
              { id: '', label: D.noTemplate },
              ...catalog.map((tpl) => ({
                id: tpl.key,
                label: D.templateOption(tpl.name, tpl.key, tpl.version),
              })),
            ]}
            onChange={(template) => set({ template, version: '', criticality: '' })}
          />
        )}
        {chosen !== null && chosen.versions.length > 0 ? (
          <Select
            label={D.version}
            value={draft.version}
            options={[
              { id: '', label: D.latest(chosen.version) },
              ...[...chosen.versions].reverse().map((v) => ({ id: v, label: D.versionOption(v) })),
            ]}
            onChange={(version) => set({ version })}
          />
        ) : null}
        {chosen !== null && chosen.categories.length > 0 ? (
          <Select
            label={chosen.criticalityLabel || D.criticality}
            value={draft.criticality}
            options={[
              { id: '', label: D.criticalityNone },
              ...chosen.categories.map((c) => ({ id: c.key, label: c.name })),
            ]}
            onChange={(criticality) => set({ criticality })}
          />
        ) : null}
        <ImpactPreview title={P.impact.title}>
          {impact !== null ? (
            <>
              <p>{P.impact.project(impact.name, impact.key)}</p>
              {impact.template === null ? (
                <p>{P.impact.noTemplate}</p>
              ) : (
                <>
                  <p>
                    {P.impact.template(impact.template.name, impact.template.key, impact.version)}
                  </p>
                  <p>{P.impact.trackers(impact.trackers.length, impact.trackers.join(', '))}</p>
                  {impact.parent !== null ? <p>{P.impact.parent(impact.parent)}</p> : null}
                  <p>{P.impact.phases}</p>
                </>
              )}
              {impact.criticality !== null ? (
                <p>
                  {P.impact.criticality(
                    chosen?.criticalityLabel || D.criticality,
                    impact.criticality.name,
                  )}
                </p>
              ) : null}
              <p className="ath-settings__impact-note">{P.impact.clientNote}</p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{P.impact.pending}</p>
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
