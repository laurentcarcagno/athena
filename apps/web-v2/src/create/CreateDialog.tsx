import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Button,
  Checkbox,
  DatePicker,
  MarkdownEditor,
  Modal,
  Select,
  TextField,
} from '@athena/ui-v2';
import {
  ApiError,
  api,
  errorMessage,
  targetOf,
  trackerOfTarget,
  type Created,
  type CreateTarget,
  type Field,
  type TrackerDefinition,
} from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { useProjectPeople } from '../ticket/use-project-people';
import { bcp47 } from '../ticket/format';
import {
  essentialOf,
  payloadOf,
  projectOfChoice,
  readOptions,
  targetKeyOf,
  trackerOfChoice,
  type Option,
} from './create-model';
import './create.css';

const enc = encodeURIComponent;

/**
 * La création contextuelle (L30, ADR-0003) : « Créer » (`N`) ou le bouton de la barre haute ouvrent cette fenêtre avec la cible
 * déduite de l'adresse (`targetOf`) — le tracker de la page s'il est connu, sinon le projet, sinon le choix du projet puis du
 * tracker. Le formulaire est généré depuis la définition du tracker choisi : d'abord les champs obligatoires et la description,
 * les autres sous « Plus de champs » (T-0146). La création reste sur la page : l'appelant reçoit le ticket créé et annonce un
 * toast « Ouvrir <clé> » qui ouvre le tiroir.
 */
export interface CreateDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Cible déduite de l'adresse courante ; réévaluée à chaque ouverture. */
  target: CreateTarget;
  onCreated: (created: Created) => void;
}

/** La saisie d'un champ du formulaire, d'après son type. */
function CreateField({
  field,
  value,
  onChange,
  people,
  me,
}: {
  field: Field;
  value: unknown;
  onChange: (value: unknown) => void;
  people: readonly { id: string; name: string }[];
  me: string;
}) {
  const t = useT();
  const fields = useT().ticket.fields;
  const locale = useLocale();
  const label = field.label;
  const options = Array.isArray(field.config['options'])
    ? (field.config['options'] as unknown[]).map(String)
    : [];
  let control: ReactNode;
  if (field.type === 'select') {
    control = (
      <Select
        label={label}
        options={[
          ...(field.required ? [] : [{ id: '', label: t.create.none }]),
          ...options.map((o) => ({ id: o, label: o })),
        ]}
        value={typeof value === 'string' ? value : ''}
        placeholder={t.create.choose}
        onChange={(id) => onChange(id)}
      />
    );
  } else if (field.type === 'user') {
    const known = people.map((p) => ({ id: p.id, label: p.name }));
    const current = typeof value === 'string' ? value : '';
    control = (
      <div className="ath-create__user">
        <Select
          label={label}
          options={[
            ...(field.required ? [] : [{ id: '', label: t.create.none }]),
            ...known,
            ...(current !== '' && !known.some((o) => o.id === current)
              ? [{ id: current, label: current }]
              : []),
          ]}
          value={current}
          placeholder={t.create.choose}
          onChange={(id) => onChange(id)}
        />
        {me !== '' ? (
          <Button variant="ghost" size="sm" onPress={() => onChange(me)}>
            {t.create.me}
          </Button>
        ) : null}
      </div>
    );
  } else if (field.type === 'multiselect') {
    const picked = Array.isArray(value) ? value.map(String) : [];
    control = (
      <fieldset className="ath-create__multi">
        <legend className="ath-visually-hidden">{label}</legend>
        {options.map((o) => (
          <Checkbox
            key={o}
            isSelected={picked.includes(o)}
            onChange={(next) => onChange(next ? [...picked, o] : picked.filter((x) => x !== o))}
          >
            {o}
          </Checkbox>
        ))}
      </fieldset>
    );
  } else if (field.type === 'checkbox') {
    control = (
      <Checkbox isSelected={value === true} onChange={(next) => onChange(next)} aria-label={label}>
        {label}
      </Checkbox>
    );
  } else if (field.type === 'date') {
    control = (
      <DatePicker
        label={label}
        value={typeof value === 'string' ? value : null}
        locale={bcp47(locale)}
        messages={fields.dates}
        onChange={(next) => onChange(next ?? '')}
      />
    );
  } else if (field.type === 'richtext') {
    control = (
      <MarkdownEditor
        label={label}
        value={typeof value === 'string' ? value : ''}
        onChange={(next) => onChange(next)}
        messages={fields.editor}
        rows={4}
      />
    );
  } else {
    control = (
      <TextField
        label={label}
        value={typeof value === 'string' ? value : ''}
        onChange={(next) => onChange(next)}
        mono={field.type === 'number' || field.type === 'date'}
        {...(field.key === 'title' || field.semanticRole === 'title'
          ? { hint: t.create.titleHint }
          : {})}
      />
    );
  }
  return (
    <div className="ath-create__field">
      {field.type !== 'checkbox' && field.type !== 'multiselect' ? (
        control
      ) : (
        <>
          <span className="ath-create__label">{label}</span>
          {control}
        </>
      )}
    </div>
  );
}

export function CreateDialog({ isOpen, onOpenChange, target, onCreated }: CreateDialogProps) {
  const t = useT().create;
  const session = useSession();
  const me = session.state.status === 'ready' ? (session.state.session.user?.id ?? '') : '';

  const [projects, setProjects] = useState<Option[]>([]);
  const [project, setProject] = useState('');
  const [trackers, setTrackers] = useState<Option[] | null>(null);
  const [tracker, setTracker] = useState('');
  const [definition, setDefinition] = useState<TrackerDefinition | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [more, setMore] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // À chaque ouverture, la cible du contexte s'applique de nouveau (l'appelant peut recréer l'objet cible à chaque rendu).
  const targetKey = targetKeyOf(target);
  useEffect(() => {
    if (!isOpen) return;
    setProject(projectOfChoice(target, ''));
    setTracker(trackerOfChoice(target, ''));
    setValues({});
    setMore(false);
    setFailure(null);
    setDefinition(null);
    setTrackers(null);
    if (target.scope === 'global')
      api<unknown>('GET', '/v1/projects')
        .then((raw) => {
          const list = readOptions(raw);
          setProjects(list);
          if (list.length === 1) setProject(list[0]!.key);
        })
        .catch(() => setProjects([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, targetKey]);

  // Les trackers du projet choisi ; si la liste est indisponible, le tracker pré-choisi reste seul proposé.
  useEffect(() => {
    if (!isOpen || !project) {
      setTrackers(null);
      return;
    }
    let live = true;
    const fallback = trackerOfTarget(target);
    api<unknown>('GET', `/v1/projects/${enc(project)}/trackers`)
      .then((raw) => {
        if (!live) return;
        const list = readOptions(raw);
        setTrackers(list);
        setTracker((current) =>
          list.some((x) => x.key === current) ? current : (list[0]?.key ?? ''),
        );
      })
      .catch(() => {
        if (live) setTrackers(fallback ? [{ key: fallback, name: fallback }] : []);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, project, targetKey]);

  useEffect(() => {
    if (!isOpen || !project || !tracker) {
      setDefinition(null);
      return;
    }
    let live = true;
    setDefinition(null);
    api<TrackerDefinition>('GET', `/v1/projects/${enc(project)}/trackers/${enc(tracker)}`)
      .then((def) => {
        if (live) setDefinition(def);
      })
      .catch(() => {
        if (live) setDefinition(null);
      });
    return () => {
      live = false;
    };
  }, [isOpen, project, tracker]);

  const people = useProjectPeople(project, isOpen && !!definition);
  const peopleReady = people.status === 'ready' ? people.people : [];

  const shown = useMemo(
    () => (definition ? definition.fields.filter((f) => f.semanticRole !== 'status') : []),
    [definition],
  );
  const main = useMemo(() => essentialOf(shown), [shown]);
  const rest = useMemo(() => shown.filter((f) => !main.includes(f)), [shown, main]);

  const submit = async () => {
    if (!definition || pending) return;
    setPending(true);
    setFailure(null);
    try {
      const created = await api<Created & { key: string }>(
        'POST',
        `/v1/projects/${enc(project)}/trackers/${enc(tracker)}/artifacts`,
        { values: payloadOf(definition, values) },
      );
      onCreated({ key: created.key, project, tracker });
      onOpenChange(false);
    } catch (error) {
      setFailure(
        error instanceof ApiError ? `${t.failed} ${error.readable}` : t.failed(errorMessage(error)),
      );
    } finally {
      setPending(false);
    }
  };

  const fieldView = (f: Field) => (
    <CreateField
      key={f.key}
      field={f}
      value={values[f.key]}
      onChange={(next) => setValues((s) => ({ ...s, [f.key]: next }))}
      people={peopleReady}
      me={me}
    />
  );

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      title={t.title}
      description={t.description}
      closeLabel={t.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {t.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={!definition || project === '' || tracker === ''}
            onPress={() => void submit()}
          >
            {pending ? t.creating : t.submit}
          </Button>
        </>
      )}
    >
      <div className="ath-create__form">
        {target.scope === 'global' ? (
          <Select
            label={t.project}
            options={projects.map((p) => ({ id: p.key, label: `${p.key} · ${p.name}` }))}
            value={project}
            placeholder={t.choose}
            onChange={setProject}
          />
        ) : null}
        {project !== '' ? (
          <Select
            label={t.tracker}
            options={(trackers ?? []).map((x) => ({ id: x.key, label: `${x.key} · ${x.name}` }))}
            value={tracker}
            placeholder={t.choose}
            isDisabled={trackers !== null && trackers.length === 0}
            onChange={setTracker}
          />
        ) : null}
        {trackers !== null && trackers.length === 0 && project !== '' ? (
          <p role="alert" className="ath-create__failure">
            {t.noTracker}
          </p>
        ) : null}
        {definition ? (
          <>
            {main.map(fieldView)}
            {rest.length > 0 ? (
              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={more}
                  onPress={() => setMore((m) => !m)}
                >
                  {more ? t.less : t.more(rest.length)}
                </Button>
              </div>
            ) : null}
            {more ? rest.map(fieldView) : null}
          </>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-create__failure">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** La cible de création de l'adresse courante (`pathname` sans le préfixe de l'application, comme `useLocation`). */
export const targetOfPage = (pathname: string): CreateTarget => targetOf(pathname);
