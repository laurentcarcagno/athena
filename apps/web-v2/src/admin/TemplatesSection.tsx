import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AddFilterChip,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  FilterChip,
  IconButton,
  KeyChip,
  MenuButton,
  Modal,
  Popover,
  Select,
  Skeleton,
  TabPanel,
  Table,
  Tabs,
  TextArea,
  TextField,
  type MenuEntry,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useStreamEvent } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { useProjects } from '../inbox/use-inbox';
import { PreviewBoard } from '../dashboard/PreviewBoard';
import {
  ASSIGNABLE_ROLES,
  NATURES,
  PROJECT_ROLES,
  TEMPLATE_TYPES,
  buildCreateInput,
  candidatesForDefault,
  defaultOf,
  filterTemplates,
  hiddenOnlyOf,
  previewKeyOf,
  previewScopeOf,
  previewTabOf,
  previewTargetOf,
  projectOf,
  portfolioOf,
  queryOf,
  searchWithHiddenOnly,
  searchWithPreview,
  searchWithPreviewTab,
  searchWithProject,
  searchWithPortfolio,
  searchWithQuery,
  searchWithTab,
  searchWithType,
  tabOf,
  typeOf,
  widgetsCountOf,
  type Template,
  type TemplateDefault,
  type TemplateType,
} from './admin-model';
import {
  messageOf,
  usePortfolios,
  useTemplatePreview,
  useTemplates,
  useTemplateWrites,
} from './use-templates';
import { TemplateEditorDialog } from './TemplateEditorDialog';

/**
 * La section Gabarits de tableau de bord (`/admin/gabarits-de-tableau-de-bord`, livrée en L40, motifs M-Liste et
 * M-Bento) : la liste dense des gabarits (livrés et d'organisation) filtrée dans l'adresse (`?type=`, `?q=`,
 * `?masque=1`), avec Créer (`POST /v1/dashboard-templates`), Dupliquer, Masquer/Réafficher (`PUT …/hidden`, livrés
 * seuls) et Supprimer (organisation seule, confirmation) ; l'aperçu « voir comme » (`?apercu=<clé>`, M-Bento) résolu
 * sur un projet ou un portefeuille réels (`POST …/:key/preview`) ; et le volet « Par défaut » (`?onglet=defauts`) :
 * le gabarit par défaut par type × rôle (`PUT/DELETE …/defaults/:type/:role`).
 *
 * En L82, « Modifier » (gabarit d'organisation) ouvre l'éditeur : le gabarit relu (`GET …/:key`), ses onglets et ses cartes tirées
 * du catalogue des rôles choisis (`GET …/catalog`), l'aperçu des changements puis `PUT …/:key` (`TemplateEditorDialog`).
 */
export function TemplatesSection() {
  const t = useT();
  const T = t.admin.templates;
  const navigate = useNavigate();
  const { search } = useLocation();
  const go = (next: string) => navigate({ search: next });
  const tab = tabOf(search);

  const items = [
    { id: 'gabarits', label: T.tabs.gabarits },
    { id: 'defauts', label: T.tabs.defauts },
  ];

  return (
    <section className="ath-admin__section" aria-labelledby="ath-admin-templates-title">
      <h2 className="ath-admin__section-title" id="ath-admin-templates-title">
        {T.title}
      </h2>
      <p className="ath-page__lead">{T.intro}</p>
      <Tabs
        label={T.tabs.label}
        items={items}
        selectedKey={tab}
        onSelectionChange={(id) =>
          go(searchWithTab(search, id === 'defauts' ? 'defauts' : 'gabarits'))
        }
      >
        <TabPanel id="gabarits">
          {tab === 'gabarits' ? <TemplatesTab search={search} go={go} /> : null}
        </TabPanel>
        <TabPanel id="defauts">{tab === 'defauts' ? <DefaultsTab /> : null}</TabPanel>
      </Tabs>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Onglet « Gabarits » : liste dense (M-Liste), filtres dans l'adresse, actions, fenêtres, aperçu (M-Bento)

function TemplatesTab({ search, go }: { search: string; go: (next: string) => void }) {
  const t = useT();
  const T = t.admin.templates;
  const { state, reload } = useTemplates();
  const writes = useTemplateWrites(reload);
  useStreamEvent('resync', reload);

  const type = typeOf(search);
  const q = queryOf(search);
  const hiddenOnly = hiddenOnlyOf(search);
  const previewKey = previewKeyOf(search);

  const templates = state.status === 'ready' ? state.value.templates : [];
  const shown = useMemo(
    () => filterTemplates(templates, { type, q, hiddenOnly }),
    [templates, type, q, hiddenOnly],
  );
  const previewTemplate =
    previewKey === null ? null : (templates.find((x) => x.key === previewKey) ?? null);

  // — barre d'outils : puces de filtre, recherche, « Nouveau gabarit » —
  const [queryDraft, setQueryDraft] = useState(q);
  const chips: { label: string; remove: () => void }[] = [];
  if (type !== null)
    chips.push({
      label: T.filters.chipType(T.types[type] ?? type),
      remove: () => go(searchWithType(search, null)),
    });
  if (hiddenOnly)
    chips.push({
      label: T.filters.chipHidden,
      remove: () => go(searchWithHiddenOnly(search, false)),
    });
  if (q.trim() !== '')
    chips.push({
      label: T.filters.chipQuery(q),
      remove: () => go(searchWithQuery(search, '')),
    });
  const hasFilters = chips.length > 0;
  const reset = () =>
    go(searchWithHiddenOnly(searchWithType(searchWithQuery(search, ''), null), false));

  // — fenêtres —
  const [createOpen, setCreateOpen] = useState(false);
  const [duplicateFor, setDuplicateFor] = useState<Template | null>(null);
  const [removeFor, setRemoveFor] = useState<Template | null>(null);
  const [editKey, setEditKey] = useState<string | null>(null);

  const roleLabel = (role: string): string => T.roles[role] ?? role;
  const targetTextOf = (tpl: Template): string => {
    if (tpl.type !== 'project' && tpl.type !== 'progress') return '—';
    const natures =
      tpl.natures.length === 0
        ? T.row.allNatures
        : tpl.natures.map((n) => T.natures[n] ?? n).join(', ');
    const pr =
      tpl.projectRoles.length === 0
        ? T.row.allProjectRoles
        : tpl.projectRoles.map((r) => T.projectRoles[r] ?? r).join(', ');
    return `${natures} · ${pr}`;
  };

  const columns = useMemo<TableColumn<Template>[]>(
    () => [
      {
        id: 'name',
        header: T.table.name,
        accessor: (x) => x.name,
        width: 'grow',
        fullText: (x) => `${x.name} — ${x.description}`,
        cell: (x) => (
          <span className="ath-admin__name">
            {x.name}
            {x.derivedFrom ? (
              <span className="ath-admin__derived">{T.row.derived(x.derivedFrom)}</span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'key',
        header: T.table.key,
        accessor: (x) => x.key,
        width: 'sm',
        kind: 'key',
        cell: (x) => <KeyChip variant="boxed">{x.key}</KeyChip>,
      },
      {
        id: 'type',
        header: T.table.type,
        accessor: (x) => T.types[x.type] ?? x.type,
        width: 'sm',
      },
      {
        id: 'roles',
        header: T.table.roles,
        accessor: (x) => x.roles.map(roleLabel).join(', '),
        width: 'md',
        fullText: (x) => x.roles.map(roleLabel).join(', '),
      },
      {
        id: 'target',
        header: T.table.target,
        accessor: targetTextOf,
        width: 'md',
        fullText: targetTextOf,
      },
      {
        id: 'tabs',
        header: T.table.tabs,
        accessor: (x) => x.tabs.length,
        width: 'sm',
        kind: 'number',
        fullText: (x) => T.row.tabsCount(x.tabs.length, widgetsCountOf(x)),
        cell: (x) => (
          <span title={T.row.tabsCount(x.tabs.length, widgetsCountOf(x))}>{x.tabs.length}</span>
        ),
      },
      {
        id: 'state',
        header: T.table.state,
        accessor: (x) => (x.hidden ? T.row.hidden : x.builtin ? T.row.builtin : T.row.own),
        width: 'sm',
        cell: (x) => (
          <span className={x.hidden ? 'ath-admin__state-hidden' : undefined}>
            {x.hidden ? T.row.hidden : x.builtin ? T.row.builtin : T.row.own}
          </span>
        ),
      },
      {
        id: 'actions',
        header: T.table.actions,
        accessor: (x) => x.name,
        width: 'sm',
        sortable: false,
        cell: (x) => (
          // comme la cellule « lue » de la boîte de réception : le clic sur l'action n'ouvre pas la ligne
          <span
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
            }}
          >
            <MenuButton
              iconOnly
              icon="more"
              variant="ghost"
              size="sm"
              label={T.actions.menu(x.name)}
              menuLabel={T.actions.menu(x.name)}
              items={menuOf(x, T)}
              onAction={(action) => {
                if (action === 'preview') go(searchWithPreview(search, x.key));
                else if (action === 'duplicate') setDuplicateFor(x);
                else if (action === 'hide')
                  void writes.setHidden(x.key, true).then(
                    () => notify({ message: T.hidden.hidden(x.name) }),
                    (error: unknown) => notify({ message: T.hidden.failed(messageOf(error)) }),
                  );
                else if (action === 'show')
                  void writes.setHidden(x.key, false).then(
                    () => notify({ message: T.hidden.shown(x.name) }),
                    (error: unknown) => notify({ message: T.hidden.failed(messageOf(error)) }),
                  );
                else if (action === 'remove') setRemoveFor(x);
                else if (action === 'edit') setEditKey(x.key);
              }}
            />
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t`, `search` et `go` stables pour la langue courante
    [t, search, go, writes, T],
  );

  const messages: TableMessages = T.table.messages;

  return (
    <div className="ath-admin__panel">
      <div className="ath-admin__toolbar">
        <div className="ath-admin__chips">
          {chips.map((chip) => (
            <FilterChip
              key={chip.label}
              label={chip.label}
              onRemove={chip.remove}
              removeLabel={T.filters.remove(chip.label)}
            />
          ))}
          <Popover
            label={T.filters.addLabel}
            trigger={<AddFilterChip aria-label={T.filters.addLabel}>{T.filters.add}</AddFilterChip>}
          >
            <div className="ath-admin__menu">
              <p className="ath-admin__menu-section">{T.filters.typeSection}</p>
              {TEMPLATE_TYPES.map((value: TemplateType) => (
                <Button
                  key={value}
                  variant="ghost"
                  size="sm"
                  className="ath-admin__menu-item"
                  onPress={() => go(searchWithType(search, type === value ? null : value))}
                >
                  {T.types[value]}
                </Button>
              ))}
              <p className="ath-admin__menu-section">{T.filters.stateSection}</p>
              <Button
                variant="ghost"
                size="sm"
                className="ath-admin__menu-item"
                onPress={() => go(searchWithHiddenOnly(search, !hiddenOnly))}
              >
                {T.filters.hiddenOnly}
              </Button>
            </div>
          </Popover>
        </div>
        <div className="ath-admin__tools">
          <TextField
            label={T.filters.queryLabel}
            value={queryDraft}
            onChange={setQueryDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                go(searchWithQuery(search, queryDraft));
              }
            }}
          />
          <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
            {T.actions.create}
          </Button>
        </div>
      </div>

      {previewKey !== null ? (
        state.status !== 'ready' ? (
          <Skeleton label={T.loading} lines={6} />
        ) : previewTemplate === null ? (
          <EmptyState
            title={T.loadError.title}
            message={T.loadError.title}
            action={{ label: T.preview.close, onPress: () => go(searchWithPreview(search, null)) }}
            headingLevel={3}
          />
        ) : (
          <PreviewPanel template={previewTemplate} search={search} go={go} />
        )
      ) : state.status === 'loading' ? (
        <Skeleton label={T.loading} lines={8} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={T.loadError.title}
          retry={{ label: T.loadError.retry, onPress: reload }}
          headingLevel={3}
        />
      ) : (
        <Table
          label={T.table.label}
          columns={columns}
          rows={shown}
          getRowId={(x) => x.key}
          getRowLabel={(x) => x.name}
          messages={messages}
          onRowOpen={(x) => go(searchWithPreview(search, x.key))}
          empty={
            <EmptyState
              title={hasFilters ? T.table.emptyFiltered : T.table.empty}
              message={hasFilters ? T.table.emptyFiltered : T.table.empty}
              action={
                hasFilters
                  ? { label: T.filters.reset, onPress: reset }
                  : { label: T.actions.create, onPress: () => setCreateOpen(true) }
              }
              headingLevel={3}
            />
          }
          footer={
            <div className="ath-admin__footer">
              <span>{T.table.summary(shown.length, templates.length)}</span>
            </div>
          }
        />
      )}

      <CreateDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={async (input) => {
          const made = await writes.create(input);
          notify({ message: T.create.done(made.name) });
        }}
      />
      <DuplicateDialog
        source={duplicateFor}
        onClose={() => setDuplicateFor(null)}
        onSubmit={async (key, name) => {
          const made = await writes.duplicate(key, name);
          notify({ message: T.duplicate.done(made.name) });
        }}
      />
      <TemplateEditorDialog
        templateKey={editKey}
        onClose={() => setEditKey(null)}
        onSave={writes.update}
      />
      <RemoveDialog
        source={removeFor}
        onClose={() => setRemoveFor(null)}
        onSubmit={async (key) => {
          await writes.remove(key);
          const name = removeFor?.name ?? key;
          notify({ message: T.remove.done(name) });
        }}
      />
    </div>
  );
}

/** Le menu d'une ligne de la liste : aperçu, dupliquer, masquer/réafficher (livré) ou supprimer (organisation). */
function menuOf(tpl: Template, T: ReturnType<typeof useT>['admin']['templates']): MenuEntry[] {
  const out: MenuEntry[] = [
    ...(tpl.builtin ? [] : [{ id: 'edit', label: T.actions.edit(tpl.name) }]),
    { id: 'preview', label: T.actions.preview(tpl.name) },
    { id: 'duplicate', label: T.actions.duplicate(tpl.name) },
  ];
  if (tpl.builtin)
    out.push({
      id: tpl.hidden ? 'show' : 'hide',
      label: tpl.hidden ? T.actions.show(tpl.name) : T.actions.hide(tpl.name),
    });
  else out.push({ id: 'remove', label: T.actions.remove(tpl.name), tone: 'danger' as const });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// L'aperçu « voir comme » (M-Bento) : le gabarit résolu sur une cible réelle, en lecture seule

function PreviewPanel({
  template,
  search,
  go,
}: {
  template: Template;
  search: string;
  go: (next: string) => void;
}) {
  const t = useT();
  const T = t.admin.templates;
  const needProject = template.type === 'project' || template.type === 'progress';
  const needPortfolio = template.type === 'portfolio';
  const { state: projectsState } = useProjects(true);
  const { state: portfoliosState } = usePortfolios(needPortfolio);
  const projects = projectsState.status === 'ready' ? projectsState.value : [];
  const portfolios = portfoliosState.status === 'ready' ? portfoliosState.value : [];

  const project = projectOf(search);
  const portfolio = portfolioOf(search);
  const target = previewTargetOf(template, search);
  const ready = needProject ? project !== null : needPortfolio ? portfolio !== null : true;
  const { state, reload } = useTemplatePreview(ready ? template.key : null, target);
  const scope = previewScopeOf(template, target);
  const preview = state.status === 'ready' ? state.value : null;
  const selectedTab = previewTabOf(search);

  const scopeLabel =
    template.type === 'portfolio'
      ? T.preview.scopePortfolio(portfolio ?? '')
      : template.type === 'progress'
        ? T.preview.scopeProgress(project ?? '')
        : template.type === 'project'
          ? T.preview.scopeProject(project ?? '')
          : T.preview.scopeHome;

  const close = () => go(searchWithPreviewTab(searchWithPreview(search, null), null));

  return (
    <section className="ath-admin__preview" aria-labelledby={`ath-admin-preview-${template.key}`}>
      <div className="ath-admin__preview-head">
        <h3 className="ath-admin__preview-title" id={`ath-admin-preview-${template.key}`}>
          {T.preview.title(template.name)}
        </h3>
        <span className="ath-admin__preview-scope">{scopeLabel}</span>
        <Button
          variant="ghost"
          size="sm"
          aria-label={T.preview.closeLabel(template.name)}
          onPress={close}
        >
          {T.preview.close}
        </Button>
      </div>

      <div className="ath-admin__preview-tools">
        {needProject ? (
          <Select
            label={T.preview.projectLabel}
            placeholder={T.preview.projectNone}
            options={projects.map((p) => ({ id: p.key, label: `${p.name} (${p.key})` }))}
            value={project}
            onChange={(id) => go(searchWithProject(search, id === '' ? null : id))}
          />
        ) : null}
        {needPortfolio ? (
          <Select
            label={T.preview.portfolioLabel}
            placeholder={T.preview.portfolioNone}
            options={portfolios.map((p) => ({ id: p.key, label: `${p.name} (${p.key})` }))}
            value={portfolio}
            onChange={(id) => go(searchWithPortfolio(search, id === '' ? null : id))}
          />
        ) : null}
        {!needProject && !needPortfolio ? (
          <p className="ath-admin__preview-hint">{T.preview.homeHint}</p>
        ) : null}
        {needProject && project === null ? (
          <p className="ath-admin__preview-hint" role="status">
            {T.preview.needProject}
          </p>
        ) : null}
        {needPortfolio && portfolio === null ? (
          <p className="ath-admin__preview-hint" role="status">
            {T.preview.needPortfolio}
          </p>
        ) : null}
      </div>

      {!ready ? null : state.status === 'loading' ? (
        <Skeleton label={T.preview.loading} lines={6} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={T.preview.loadError.title}
          message={state.message}
          retry={{ label: T.preview.loadError.retry, onPress: reload }}
          headingLevel={4}
        />
      ) : preview === null || preview.tabs.length === 0 ? (
        <EmptyState
          title={T.preview.empty}
          message={T.preview.empty}
          action={{ label: T.preview.close, onPress: close }}
          headingLevel={4}
          compact
        />
      ) : (
        <>
          {preview.truncated > 0 ? (
            <p className="ath-admin__preview-hint" role="status">
              {T.preview.truncated(preview.truncated)}
            </p>
          ) : null}
          <PreviewBoard
            tabs={preview.tabs}
            scope={scope}
            selectedTab={selectedTab}
            onSelectTab={(name) => go(searchWithPreviewTab(search, name))}
          />
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// L'onglet « Par défaut » : le gabarit par défaut par type × rôle (M-Liste)

interface DefaultRow {
  id: string;
  type: TemplateType;
  role: string;
  current: TemplateDefault | null;
  candidates: Template[];
}

function DefaultsTab() {
  const t = useT();
  const T = t.admin.templates;
  const D = T.defaults;
  const { state, reload } = useTemplates();
  const writes = useTemplateWrites(reload);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);

  const templates = state.status === 'ready' ? state.value.templates : [];
  const defaults = state.status === 'ready' ? state.value.defaults : [];

  const rows = useMemo<DefaultRow[]>(
    () =>
      TEMPLATE_TYPES.flatMap((type) =>
        ASSIGNABLE_ROLES.map((role) => ({
          id: `${type}:${role}`,
          type,
          role,
          current: defaultOf(defaults, type, role),
          candidates: candidatesForDefault(templates, type, role),
        })),
      ),
    [templates, defaults],
  );

  const run = async (id: string, call: () => Promise<void>) => {
    setBusy((s) => new Set(s).add(id));
    setFailure(null);
    try {
      await call();
    } catch (error) {
      setFailure(D.failed(messageOf(error)));
    } finally {
      setBusy((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
    }
  };

  const columns = useMemo<TableColumn<DefaultRow>[]>(
    () => [
      {
        id: 'role',
        header: D.role,
        accessor: (r) => T.roles[r.role] ?? r.role,
        width: 'sm',
      },
      {
        id: 'current',
        header: D.current,
        accessor: (r) =>
          r.current === null
            ? D.none
            : (templates.find((x) => x.key === r.current!.templateKey)?.name ??
              r.current.templateKey),
        width: 'grow',
        fullText: (r) =>
          r.current === null
            ? D.none
            : (templates.find((x) => x.key === r.current!.templateKey)?.name ??
              r.current.templateKey),
      },
      {
        id: 'action',
        header: D.type,
        accessor: () => '',
        width: 'lg',
        sortable: false,
        cell: (r) => (
          <span className="ath-admin__default-cell">
            {r.candidates.length === 0 && r.current === null ? (
              <span className="ath-admin__preview-hint">{D.noCandidate}</span>
            ) : (
              <Select
                label={D.setLabel(T.types[r.type] ?? r.type, T.roles[r.role] ?? r.role)}
                hideLabel
                placeholder={D.choose}
                options={r.candidates.map((c) => ({ id: c.key, label: `${c.name} (${c.key})` }))}
                value={r.current?.templateKey ?? null}
                isDisabled={busy.has(r.id)}
                onChange={(key) => {
                  if (key === '' || key === r.current?.templateKey) return;
                  const name = r.candidates.find((c) => c.key === key)?.name ?? key;
                  void run(r.id, async () => {
                    await writes.setDefault(r.type, r.role, key);
                    notify({
                      message: D.done(T.types[r.type] ?? r.type, T.roles[r.role] ?? r.role, name),
                    });
                  });
                }}
              />
            )}
            {r.current !== null ? (
              <IconButton
                icon="close"
                label={D.clearLabel(T.types[r.type] ?? r.type, T.roles[r.role] ?? r.role)}
                tooltip={false}
                isDisabled={busy.has(r.id)}
                onPress={() =>
                  void run(r.id, async () => {
                    await writes.clearDefault(r.type, r.role);
                    notify({
                      message: D.cleared(T.types[r.type] ?? r.type, T.roles[r.role] ?? r.role),
                    });
                  })
                }
              />
            ) : null}
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t` stable pour la langue courante
    [t, templates, busy, D, T],
  );

  const messages: TableMessages = D.messages;

  return (
    <div className="ath-admin__panel">
      <p className="ath-page__lead">{D.intro}</p>
      {failure !== null ? (
        <p role="alert" className="ath-admin__failure">
          {failure}
        </p>
      ) : null}
      {state.status === 'loading' ? (
        <Skeleton label={D.loading} lines={8} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={T.loadError.title}
          retry={{ label: T.loadError.retry, onPress: reload }}
          headingLevel={3}
        />
      ) : (
        <Table
          label={D.label}
          columns={columns}
          rows={rows}
          getRowId={(r) => r.id}
          getRowLabel={(r) => `${T.types[r.type] ?? r.type} · ${T.roles[r.role] ?? r.role}`}
          messages={messages}
          groupBy={{
            id: 'type',
            key: (r) => r.type,
            label: (key) => T.types[key] ?? key,
          }}
          footer={
            <div className="ath-admin__footer">
              <span>{rows.length}</span>
            </div>
          }
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Fenêtres : créer, dupliquer, supprimer

interface CreateForm {
  name: string;
  type: TemplateType;
  description: string;
  roles: ReadonlySet<string>;
  natures: ReadonlySet<string>;
  projectRoles: ReadonlySet<string>;
}

function CreateDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: ReturnType<typeof buildCreateInput>) => Promise<void>;
}) {
  const t = useT();
  const T = t.admin.templates;
  const C = T.create;
  const [form, setForm] = useState<CreateForm>({
    name: '',
    type: 'home',
    description: '',
    roles: new Set(),
    natures: new Set(),
    projectRoles: new Set(),
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const projectScoped = form.type === 'project' || form.type === 'progress';
  const toggle = (set: ReadonlySet<string>, value: string): Set<string> => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  };

  const submit = async () => {
    if (form.name.trim() === '') {
      setFailure(C.needName);
      return;
    }
    if (form.roles.size === 0) {
      setFailure(C.needRole);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await onSubmit(
        buildCreateInput({
          type: form.type,
          name: form.name,
          description: form.description,
          roles: [...form.roles],
          natures: [...form.natures],
          projectRoles: [...form.projectRoles],
        }),
      );
      onClose();
      setForm({
        name: '',
        type: 'home',
        description: '',
        roles: new Set(),
        natures: new Set(),
        projectRoles: new Set(),
      });
    } catch (error) {
      setFailure(C.failed(messageOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
        setFailure(null);
      }}
      size="md"
      title={C.title}
      description={C.description}
      closeLabel={C.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {C.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={form.name.trim() === '' || form.roles.size === 0}
            onPress={() => void submit()}
          >
            {pending ? C.creating : C.submit}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={C.name}
          placeholder={C.namePlaceholder}
          value={form.name}
          maxLength={100}
          autoFocus
          onChange={(name) => setForm((f) => ({ ...f, name }))}
        />
        <Select
          label={C.type}
          options={TEMPLATE_TYPES.map((value) => ({ id: value, label: T.types[value] ?? value }))}
          value={form.type}
          onChange={(id) => setForm((f) => ({ ...f, type: id as TemplateType }))}
        />
        <TextArea
          label={C.descriptionLabel}
          value={form.description}
          maxLength={500}
          onChange={(description) => setForm((f) => ({ ...f, description }))}
        />
        <fieldset className="ath-admin__choices">
          <legend>{C.roles}</legend>
          {ASSIGNABLE_ROLES.map((role) => (
            <Checkbox
              key={role}
              isSelected={form.roles.has(role)}
              onChange={(selected) =>
                setForm((f) => ({
                  ...f,
                  roles: selected ? new Set(f.roles).add(role) : toggle(f.roles, role),
                }))
              }
            >
              {T.roles[role] ?? role}
            </Checkbox>
          ))}
        </fieldset>
        <fieldset className="ath-admin__choices" disabled={!projectScoped}>
          <legend>{C.natures}</legend>
          {NATURES.map((nature) => (
            <Checkbox
              key={nature}
              isSelected={form.natures.has(nature)}
              isDisabled={!projectScoped}
              onChange={(selected) =>
                setForm((f) => ({
                  ...f,
                  natures: selected ? new Set(f.natures).add(nature) : toggle(f.natures, nature),
                }))
              }
            >
              {T.natures[nature] ?? nature}
            </Checkbox>
          ))}
        </fieldset>
        <fieldset className="ath-admin__choices" disabled={!projectScoped}>
          <legend>{C.projectRoles}</legend>
          {PROJECT_ROLES.map((role) => (
            <Checkbox
              key={role}
              isSelected={form.projectRoles.has(role)}
              isDisabled={!projectScoped}
              onChange={(selected) =>
                setForm((f) => ({
                  ...f,
                  projectRoles: selected
                    ? new Set(f.projectRoles).add(role)
                    : toggle(f.projectRoles, role),
                }))
              }
            >
              {T.projectRoles[role] ?? role}
            </Checkbox>
          ))}
        </fieldset>
        {failure !== null ? (
          <p role="alert" className="ath-form__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function DuplicateDialog({
  source,
  onClose,
  onSubmit,
}: {
  source: Template | null;
  onClose: () => void;
  onSubmit: (key: string, name: string) => Promise<void>;
}) {
  const t = useT();
  const T = t.admin.templates;
  const D = T.duplicate;
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = source !== null;
  // À l'ouverture, le nom proposé est celui de la source suivi de « (copie) ».
  const sourceKey = source?.key ?? null;
  useEffect(() => {
    if (open && sourceKey !== null) setName(`${(source as Template | null)?.name ?? ''} (copie)`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- réinitialise à chaque ouverture
  }, [open, sourceKey]);
  const submit = async () => {
    if (!source) return;
    if (name.trim() === '') {
      setFailure(D.needName);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await onSubmit(source.key, name.trim());
      onClose();
      setName('');
    } catch (error) {
      setFailure(D.failed(messageOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
        }
      }}
      size="sm"
      title={D.title}
      {...(source ? { description: D.body(source.name) } : {})}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={!source || name.trim() === ''}
            onPress={() => void submit()}
          >
            {pending ? D.duplicating : D.submit}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={D.name}
          value={name}
          maxLength={100}
          autoFocus
          onChange={setName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void submit();
            }
          }}
        />
        {failure !== null ? (
          <p role="alert" className="ath-form__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function RemoveDialog({
  source,
  onClose,
  onSubmit,
}: {
  source: Template | null;
  onClose: () => void;
  onSubmit: (key: string) => Promise<void>;
}) {
  const t = useT();
  const T = t.admin.templates;
  const R = T.remove;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = source !== null;
  const submit = async () => {
    if (!source) return;
    setPending(true);
    setFailure(null);
    try {
      await onSubmit(source.key);
      onClose();
    } catch (error) {
      setFailure(R.failed(messageOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
        }
      }}
      role="alertdialog"
      size="sm"
      title={source ? R.title(source.name) : R.title('')}
      {...(source ? { description: R.body(source.name) } : {})}
      closeLabel={R.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {R.cancel}
          </Button>
          <Button variant="danger" isPending={pending} onPress={() => void submit()}>
            {pending ? R.removing : R.confirm}
          </Button>
        </>
      )}
    >
      {failure !== null ? (
        <p role="alert" className="ath-form__error">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}
