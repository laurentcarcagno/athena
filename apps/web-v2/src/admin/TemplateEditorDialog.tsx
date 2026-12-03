import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  ErrorState,
  Modal,
  Select,
  Skeleton,
  TextArea,
  TextField,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { ASSIGNABLE_ROLES, type Template } from './admin-model';
import {
  MAX_TAB_WIDGETS,
  MAX_TEMPLATE_TABS,
  TAB_NAME_MAX,
  TEMPLATE_DESCRIPTION_MAX,
  TEMPLATE_NAME_MAX,
  draftOf,
  templateBodyOf,
  templateChanges,
  templateProblems,
  widgetOfKind,
  type TemplateChange,
  type TemplateDraft,
} from './template-editor-model';
import { messageOf, useTemplateCatalog, useTemplateOne } from './use-templates';
import './template-editor.css';

/**
 * « Modifier le gabarit » (L82, admin) : le gabarit d'organisation est relu (`GET …/:clé`), puis son nom, sa description, ses
 * rôles, ses onglets et leurs cartes se modifient. Les cartes s'ajoutent depuis le catalogue des rôles choisis (`GET …/catalog`) ;
 * une carte qu'un rôle ajouté ne peut pas voir est signalée sur sa ligne. L'aperçu (`role="status"`) liste chaque changement avant
 * « Valider » (`PUT …/:clé`). Un gabarit livré ne se modifie pas : il se duplique d'abord (le menu ne le propose pas).
 */
export function TemplateEditorDialog({
  templateKey,
  onClose,
  onSave,
}: {
  templateKey: string | null;
  onClose: () => void;
  onSave: (key: string, input: ReturnType<typeof templateBodyOf>) => Promise<Template>;
}) {
  const t = useT();
  const E = t.admin.templates.editor;
  const { state, reload } = useTemplateOne(templateKey);
  const template = state?.status === 'ready' ? state.value : null;
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    setDraft(template ? draftOf(template) : null);
    setFailure(null);
    setPending(false);
  }, [template]);

  const catalog = useTemplateCatalog(template?.type ?? null, draft?.roles ?? []);
  const allowed = useMemo(() => (catalog ? new Set(catalog.map((c) => c.kind)) : null), [catalog]);
  const problems = draft ? templateProblems(draft, allowed) : [];
  const changes = template && draft ? templateChanges(template, draft) : [];
  const ready = template !== null && draft !== null && problems.length === 0 && changes.length > 0;

  const submit = async () => {
    if (!ready || pending || templateKey === null) return;
    setPending(true);
    setFailure(null);
    try {
      const saved = await onSave(templateKey, templateBodyOf(template, draft));
      notify({ message: E.saved(saved.name) });
      onClose();
    } catch (error) {
      setFailure(E.failed(messageOf(error)));
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={templateKey !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="md"
      title={template ? E.title(template.name) : E.loadingTitle}
      description={E.description}
      closeLabel={E.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {E.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={!ready}
            onPress={() => void submit()}
          >
            {E.confirm}
          </Button>
        </>
      )}
    >
      {state === null || state.status === 'loading' || (template && !draft) ? (
        <Skeleton label={E.loading} lines={6} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={E.loadError}
          retry={{ label: E.retry, onPress: reload }}
          headingLevel={3}
        />
      ) : template && draft ? (
        <EditorBody
          draft={draft}
          setDraft={setDraft}
          catalog={catalog}
          problems={problems}
          changes={changes}
          failure={failure}
        />
      ) : null}
    </Modal>
  );
}

function EditorBody({
  draft,
  setDraft,
  catalog,
  problems,
  changes,
  failure,
}: {
  draft: TemplateDraft;
  setDraft: (next: (current: TemplateDraft | null) => TemplateDraft | null) => void;
  catalog: ReturnType<typeof useTemplateCatalog>;
  problems: ReturnType<typeof templateProblems>;
  changes: TemplateChange[];
  failure: string | null;
}) {
  const t = useT();
  const T = t.admin.templates;
  const E = T.editor;
  const kindLabel = (kind: string) => t.dashboard.kinds[kind] ?? kind;
  const seq = useRef(0);
  const addTabButton = useRef<HTMLButtonElement>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const edit = (fn: (d: TemplateDraft) => TemplateDraft) => setDraft((d) => (d ? fn(d) : d));
  const editTab = (
    local: string,
    fn: (tab: TemplateDraft['tabs'][number]) => TemplateDraft['tabs'][number],
  ) => edit((d) => ({ ...d, tabs: d.tabs.map((tab) => (tab.local === local ? fn(tab) : tab)) }));
  const has = (kind: string, tab?: string, card?: string) =>
    problems.some(
      (p) =>
        p.kind === kind &&
        (tab === undefined || ('tab' in p && p.tab === tab)) &&
        (card === undefined || ('card' in p && p.card === card)),
    );

  return (
    <div className="ath-form ath-template-editor">
      <TextField
        label={E.name}
        value={draft.name}
        maxLength={TEMPLATE_NAME_MAX}
        onChange={(name) => edit((d) => ({ ...d, name }))}
        {...(has('name') ? { errorMessage: E.problems.name } : {})}
      />
      <TextArea
        label={E.descriptionLabel}
        value={draft.description}
        maxLength={TEMPLATE_DESCRIPTION_MAX}
        onChange={(description) => edit((d) => ({ ...d, description }))}
      />
      <fieldset className="ath-admin__choices">
        <legend>{E.roles}</legend>
        {ASSIGNABLE_ROLES.map((role) => (
          <Checkbox
            key={role}
            isSelected={draft.roles.includes(role)}
            onChange={(selected) =>
              edit((d) => ({
                ...d,
                roles: selected
                  ? ASSIGNABLE_ROLES.filter((r) => r === role || d.roles.includes(r))
                  : d.roles.filter((r) => r !== role),
              }))
            }
          >
            {T.roles[role] ?? role}
          </Checkbox>
        ))}
      </fieldset>
      {has('roles') ? <p className="ath-admin__failure">{E.problems.roles}</p> : null}

      <ol className="ath-template-editor__tabs">
        {draft.tabs.map((tab, index) => {
          const options = (catalog ?? []).map((c) => ({ id: c.kind, label: kindLabel(c.kind) }));
          const choice = picked[tab.local] ?? '';
          return (
            <li key={tab.local}>
              <fieldset className="ath-template-editor__tab">
                <legend>{E.tabLegend(index + 1, tab.name.trim() || E.untitled)}</legend>
                <TextField
                  label={E.tabName}
                  value={tab.name}
                  maxLength={TAB_NAME_MAX}
                  onChange={(name) => editTab(tab.local, (x) => ({ ...x, name }))}
                  {...(has('tabName', tab.local)
                    ? { errorMessage: E.problems.tabName }
                    : has('tabDuplicate', tab.local)
                      ? { errorMessage: E.problems.tabDuplicate }
                      : {})}
                />
                {tab.widgets.length === 0 ? (
                  <p className="ath-template-editor__empty">{E.noCards}</p>
                ) : (
                  <ul className="ath-template-editor__cards" aria-label={E.cardsLabel(tab.name)}>
                    {tab.widgets.map((w) => {
                      const title = w.widget.title ?? kindLabel(w.widget.kind);
                      const forbidden = has('cardForbidden', tab.local, w.local);
                      return (
                        <li key={w.local} className="ath-template-editor__card">
                          <span>{title}</span>
                          {w.widget.size ? (
                            <span className="ath-template-editor__size">
                              {E.size(w.widget.size)}
                            </span>
                          ) : null}
                          {forbidden ? (
                            <span className="ath-admin__failure">{E.problems.cardForbidden}</span>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={E.removeCardLabel(title, tab.name)}
                            onPress={() =>
                              editTab(tab.local, (x) => ({
                                ...x,
                                widgets: x.widgets.filter((c) => c.local !== w.local),
                              }))
                            }
                          >
                            {E.removeCard}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="ath-template-editor__add">
                  <Select
                    label={E.addCardLabel(tab.name)}
                    hideLabel
                    placeholder={catalog === null ? E.catalogLoading : E.chooseCard}
                    options={options}
                    value={choice === '' ? null : choice}
                    isDisabled={catalog === null || tab.widgets.length >= MAX_TAB_WIDGETS}
                    onChange={(id) => setPicked((p) => ({ ...p, [tab.local]: id }))}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    isDisabled={choice === '' || tab.widgets.length >= MAX_TAB_WIDGETS}
                    onPress={() => {
                      const entry = catalog?.find((c) => c.kind === choice);
                      if (!entry) return;
                      seq.current += 1;
                      editTab(tab.local, (x) => ({
                        ...x,
                        widgets: [
                          ...x.widgets,
                          { local: `n${seq.current}`, widget: widgetOfKind(entry) },
                        ],
                      }));
                      setPicked((p) => ({ ...p, [tab.local]: '' }));
                    }}
                  >
                    {E.addCard}
                  </Button>
                  {draft.tabs.length > 1 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={E.removeTabLabel(tab.name.trim() || E.untitled)}
                      onPress={() => {
                        edit((d) => ({ ...d, tabs: d.tabs.filter((x) => x.local !== tab.local) }));
                        requestAnimationFrame(() => addTabButton.current?.focus());
                      }}
                    >
                      {E.removeTab}
                    </Button>
                  ) : null}
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
      <Button
        ref={addTabButton}
        variant="secondary"
        size="sm"
        className="ath-template-editor__add-tab"
        isDisabled={draft.tabs.length >= MAX_TEMPLATE_TABS}
        onPress={() => {
          seq.current += 1;
          edit((d) => ({
            ...d,
            tabs: [
              ...d.tabs,
              { local: `n${seq.current}`, name: E.newTab(d.tabs.length + 1), widgets: [] },
            ],
          }));
        }}
      >
        {E.addTab}
      </Button>

      {changes.length > 0 ? (
        <div role="status" className="ath-admin__impact">
          <p>{E.preview(changes.length)}</p>
          <ul>
            {changes.map((c, i) => (
              <li key={i}>{changeText(c, E, T.roles)}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="ath-template-editor__empty">{E.unchanged}</p>
      )}
      {failure ? (
        <p role="alert" className="ath-admin__failure">
          {failure}
        </p>
      ) : null}
    </div>
  );
}

function changeText(
  c: TemplateChange,
  E: ReturnType<typeof useT>['admin']['templates']['editor'],
  roles: Record<string, string>,
): string {
  const names = (list: string[]) => list.map((r) => roles[r] ?? r).join(', ');
  switch (c.kind) {
    case 'name':
      return E.changes.name(c.before, c.after);
    case 'description':
      return E.changes.description;
    case 'rolesAdded':
      return E.changes.rolesAdded(names(c.roles));
    case 'rolesRemoved':
      return E.changes.rolesRemoved(names(c.roles));
    case 'tabAdded':
      return E.changes.tabAdded(c.name, c.cards);
    case 'tabRemoved':
      return E.changes.tabRemoved(c.name);
    case 'tabRenamed':
      return E.changes.tabRenamed(c.before, c.after);
    case 'cardsAdded':
      return E.changes.cardsAdded(c.tab, c.count);
    case 'cardsRemoved':
      return E.changes.cardsRemoved(c.tab, c.count);
  }
}
