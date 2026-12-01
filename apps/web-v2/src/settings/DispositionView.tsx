import { useMemo, useState, type CSSProperties } from 'react';
import { Button, IconButton, Modal, Select, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import { ImpactPreview } from './StatutsView';
import {
  LONG_TYPES,
  SECTION_LIMIT,
  addSectionToLayout,
  autoLayout,
  forSaveLayout,
  labelOfField,
  layoutDiffOf,
  layoutProblemsOf,
  moveFieldInLayout,
  moveSectionOf,
  placeFieldInLayout,
  removeFieldFromLayout,
  removeSectionOf,
  renameSectionOf,
  sanitizeLayout,
  setSpanOf,
  unplacedOf,
  type FieldLite,
  type LayoutView,
  type Span,
} from './tracker-config-model';
import type { TrackerField } from './tracker-fields-model';
import { useTrackerConfigWrites } from './use-tracker-settings';

const SPANS: readonly Span[] = [1, 2, 3];

/**
 * La section Disposition de la fiche de `/p/:p/parametres/trackers/:tracker` (lot L64, phase J) : la disposition
 * des champs de la fiche du tracker (grille de 3 colonnes, sections titrées), logique reprise de la v1
 * `LayoutEditor` — boutons uniquement (clavier et lecteurs d'écran), pas de glisser-déposer.
 *
 * Sans personnalisation (`layout: null`), la disposition automatique s'applique. « Enregistrer la disposition »
 * ouvre une fenêtre avec l'aperçu d'impact du diff **avant** le bouton « Valider » (`PATCH …/layout`, règle de
 * la phase J, aperçu calculé côté client — B-19) ; « Revenir à la disposition automatique » envoie `null` après
 * la même fenêtre d'aperçu.
 */
export function DispositionView({
  project,
  tracker,
  fields,
  layout,
  reload,
  canWrite,
}: {
  project: string;
  tracker: string;
  fields: readonly TrackerField[];
  layout: LayoutView | null;
  reload: () => void;
  canWrite: boolean;
}) {
  const t = useT();
  const D = t.settings.tracker.disposition;
  const writes = useTrackerConfigWrites(project, tracker, reload);

  const fieldLites = useMemo<FieldLite[]>(
    () =>
      fields.map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type,
        semanticRole: f.semanticRole,
      })),
    [fields],
  );
  const byKey = useMemo(() => new Map(fieldLites.map((f) => [f.key, f])), [fieldLites]);

  // `draft === null` : disposition automatique (aperçu seul) ; sinon l'éditeur porte ce brouillon.
  const [draft, setDraft] = useState<LayoutView | null>(layout);
  const [saveOpen, setSaveOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  // Le brouillon suit la disposition lue quand elle change (relecture après écriture).
  const current = draft === null ? null : sanitizeLayout(draft, fieldLites);
  const shown = current ?? autoLayout(fieldLites, D.autoTitles);
  const editing = current !== null;

  const sectionName = (l: LayoutView, i: number) => {
    const section = l.sections[i];
    return section && section.title.trim() !== ''
      ? section.title.trim()
      : D.sections.untitled(i + 1);
  };

  const edit = (next: LayoutView) => setDraft(next);

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-disposition-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-disposition-title">
          {D.title}
        </h2>
        {canWrite ? (
          editing ? (
            <>
              <Button variant="secondary" onPress={() => setResetOpen(true)}>
                {D.backToAuto}
              </Button>
              <Button variant="primary" onPress={() => setSaveOpen(true)}>
                {D.save}
              </Button>
            </>
          ) : (
            <Button variant="primary" onPress={() => edit(autoLayout(fieldLites, D.autoTitles))}>
              {D.customize}
            </Button>
          )
        ) : null}
      </div>
      <p className="ath-page__lead">{D.intro(tracker)}</p>
      <p className="ath-settings__muted">{editing ? D.customNote : D.autoNote}</p>

      {shown.sections.map((section, si) => (
        <section
          key={si}
          className="ath-settings__layout-section"
          aria-label={sectionName(shown, si)}
        >
          {editing && current !== null ? (
            <div className="ath-settings__layout-head">
              <TextField
                label={D.sections.title(si + 1)}
                hideLabel
                value={section.title}
                maxLength={100}
                onChange={(title) => edit(renameSectionOf(current, si, title))}
              />
              <IconButton
                icon="arrow-up"
                variant="ghost"
                label={D.sections.up(sectionName(shown, si))}
                isDisabled={si === 0}
                onPress={() => edit(moveSectionOf(current, si, -1))}
              />
              <IconButton
                icon="arrow-down"
                variant="ghost"
                label={D.sections.down(sectionName(shown, si))}
                isDisabled={si === shown.sections.length - 1}
                onPress={() => edit(moveSectionOf(current, si, 1))}
              />
              <IconButton
                icon="trash"
                variant="ghost"
                label={D.sections.remove(sectionName(shown, si))}
                onPress={() => edit(removeSectionOf(current, si))}
              />
            </div>
          ) : section.title.trim() !== '' ? (
            <h3 className="ath-settings__layout-section-title">{section.title}</h3>
          ) : null}
          <ul className="ath-settings__layout-grid">
            {section.fields.map((f) => {
              const field = byKey.get(f.key);
              const label = field?.label ?? f.key;
              return (
                <li
                  key={f.key}
                  className="ath-settings__layout-tile"
                  style={{ '--layout-span': f.span } as CSSProperties}
                >
                  <div className="ath-settings__layout-tile-head">
                    <span>{label}</span>
                    <span className="ath-settings__mono">{field?.type ?? ''}</span>
                  </div>
                  {editing && current !== null ? (
                    <div className="ath-settings__layout-tile-controls">
                      <div
                        role="group"
                        aria-label={D.fields.width(label)}
                        className="ath-settings__layout-width"
                      >
                        {SPANS.map((n) => (
                          <Button
                            key={n}
                            size="sm"
                            variant={f.span === n ? 'primary' : 'ghost'}
                            aria-pressed={f.span === n}
                            aria-label={`${D.fields.width(label)} : ${D.fields.columns(n)}`}
                            onPress={() => edit(setSpanOf(current, f.key, n))}
                          >
                            {n}/3
                          </Button>
                        ))}
                      </div>
                      <IconButton
                        icon="arrow-left"
                        variant="ghost"
                        label={D.fields.earlier(label)}
                        onPress={() => edit(moveFieldInLayout(current, f.key, -1))}
                      />
                      <IconButton
                        icon="arrow-right"
                        variant="ghost"
                        label={D.fields.later(label)}
                        onPress={() => edit(moveFieldInLayout(current, f.key, 1))}
                      />
                      {current.sections.length > 1 ? (
                        <Select
                          label={D.fields.moveTo(label)}
                          hideLabel
                          options={current.sections.map((_, i) => ({
                            id: String(i),
                            label: sectionName(current, i),
                          }))}
                          value={String(si)}
                          onChange={(v) => edit(placeFieldInLayout(current, f.key, Number(v)))}
                        />
                      ) : null}
                      <IconButton
                        icon="close"
                        variant="ghost"
                        label={D.fields.unplace(label)}
                        onPress={() => edit(removeFieldFromLayout(current, f.key))}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
            {editing && section.fields.length === 0 ? (
              <li className="ath-settings__empty">{D.sections.empty}</li>
            ) : null}
          </ul>
        </section>
      ))}

      {editing && current !== null ? (
        <>
          <div>
            <Button
              variant="secondary"
              isDisabled={current.sections.length >= SECTION_LIMIT}
              onPress={() => edit(addSectionToLayout(current))}
            >
              {D.sections.add}
            </Button>
          </div>
          <div className="ath-settings__layout-section" role="group" aria-label={D.fields.unplaced}>
            <h3 className="ath-settings__layout-section-title">{D.fields.unplaced}</h3>
            {(() => {
              const rest = unplacedOf(current, fieldLites);
              return rest.length === 0 ? (
                <p className="ath-settings__muted">{D.fields.allPlaced}</p>
              ) : (
                <ul className="ath-settings__layout-chips">
                  {rest.map((f) => (
                    <li key={f.key} className="ath-settings__layout-chip">
                      <span>{f.label}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() =>
                          edit(
                            placeFieldInLayout(
                              current,
                              f.key,
                              current.sections.length - 1,
                              undefined,
                              LONG_TYPES.has(f.type) ? 3 : 1,
                            ),
                          )
                        }
                      >
                        {D.fields.place(f.label)}
                      </Button>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </div>
        </>
      ) : null}

      {canWrite ? (
        <>
          <SaveLayoutDialog
            open={saveOpen}
            onOpenChange={setSaveOpen}
            before={layout}
            after={current}
            fields={fieldLites}
            tracker={tracker}
            writes={writes}
          />
          <ResetLayoutDialog
            open={resetOpen}
            onOpenChange={setResetOpen}
            tracker={tracker}
            writes={writes}
            onReset={() => setDraft(null)}
          />
        </>
      ) : null}
    </section>
  );
}

/** Traduit une placement « section|position|largeur » en texte d'aperçu. */
function placementDesc(
  layout: LayoutView,
  placement: string,
  D: ReturnType<typeof useT>['settings']['tracker']['disposition'],
): string {
  const [s, i, span] = placement.split('|').map(Number);
  const section = layout.sections[s ?? 0];
  const title = section
    ? section.title.trim() !== ''
      ? section.title.trim()
      : D.sections.untitled((s ?? 0) + 1)
    : '';
  return D.impact.placement(title, i ?? 0, (span ?? 1) as Span);
}

/** Fenêtre d'enregistrement : l'aperçu d'impact du diff entre la disposition lue et le brouillon, avant « Valider ». */
function SaveLayoutDialog({
  open,
  onOpenChange,
  before,
  after,
  fields,
  tracker,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  before: LayoutView | null;
  after: LayoutView | null;
  fields: readonly FieldLite[];
  tracker: string;
  writes: ReturnType<typeof useTrackerConfigWrites>;
}) {
  const t = useT();
  const D = t.settings.tracker.disposition;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const forSave = after === null ? null : forSaveLayout(after, fields);
  const diff = after !== null && forSave !== null ? layoutDiffOf(before, forSave, fields) : null;
  const problems =
    after !== null && forSave !== null
      ? layoutProblemsOf(
          forSave,
          fields.map((f) => f.key),
        )
      : [];
  const noChange = JSON.stringify(before ?? null) === JSON.stringify(forSave ?? null);
  const canSubmit = after !== null && forSave !== null && problems.length === 0 && !noChange;

  const submit = async () => {
    if (forSave === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.setLayout(forSave);
      onOpenChange(false);
      notify({ message: D.notifications.saved });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setFailure(null);
        }
      }}
      size="md"
      title={D.save}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={!canSubmit}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.save}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <p className="ath-settings__muted">{D.intro(tracker)}</p>
        <ImpactPreview title={D.impact.title}>
          {diff !== null ? (
            noChange ? (
              <p className="ath-settings__impact-note">{D.impact.none}</p>
            ) : (
              <>
                {before === null
                  ? null
                  : diff.moved
                      .filter((m) => m.from !== null && m.to !== null)
                      .map((m) => (
                        <p key={m.key}>
                          {D.impact.moved(
                            labelOfField(fields, m.key),
                            placementDesc(before, m.from!, D),
                            placementDesc(forSave!, m.to!, D),
                          )}
                        </p>
                      ))}
                {diff.unplaced.length > 0 ? (
                  <p className="ath-settings__impact-note">
                    {D.impact.unplaced(
                      diff.unplaced.map((k) => labelOfField(fields, k)).join(', '),
                    )}
                  </p>
                ) : null}
                {diff.sectionsAdded > 0 ? (
                  <p>{D.impact.sectionsAdded(diff.sectionsAdded)}</p>
                ) : null}
                {diff.sectionsRemoved > 0 ? (
                  <p>{D.impact.sectionsRemoved(diff.sectionsRemoved)}</p>
                ) : null}
                {diff.sectionsRenamed.map((r, i) => (
                  <p key={i}>{D.impact.renamed(r.from, r.to)}</p>
                ))}
              </>
            )
          ) : null}
          {problems.length > 0 ? (
            <p className="ath-form__error" role="alert">
              {D.impact.problems(problems.join(' ; '))}
            </p>
          ) : null}
          <p className="ath-settings__impact-note">{D.impact.clientNote}</p>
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

/** Fenêtre « Revenir à la disposition automatique » : aperçu avant validation (`PATCH …/layout` à `null`). */
function ResetLayoutDialog({
  open,
  onOpenChange,
  tracker,
  writes,
  onReset,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  tracker: string;
  writes: ReturnType<typeof useTrackerConfigWrites>;
  onReset: () => void;
}) {
  const t = useT();
  const D = t.settings.tracker.disposition;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    setPending(true);
    setFailure(null);
    try {
      await writes.setLayout(null);
      onOpenChange(false);
      onReset();
      notify({ message: D.notifications.reset });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setFailure(null);
        }
      }}
      role="alertdialog"
      size="sm"
      title={D.backToAuto}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.backToAuto}
          </Button>
        </>
      )}
    >
      <ImpactPreview title={D.impact.title}>
        <p>{D.impact.toAuto}</p>
        <p className="ath-settings__impact-note">{D.impact.clientNote}</p>
      </ImpactPreview>
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}
