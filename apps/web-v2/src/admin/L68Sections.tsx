import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Modal,
  Radio,
  RadioGroup,
  Select,
  Switch,
  Table,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { formatDuration, useFeatureState } from '@athena/web-core';
import type { ThemeId } from '@athena/tokens-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from '../settings/use-settings';
import {
  BRAND_ACCEPT,
  BRAND_KINDS,
  BRAND_SCOPES,
  ISO_DAYS,
  LIFECYCLE_CATEGORIES,
  LIFECYCLE_KEY_RE,
  LIFECYCLE_ROLES,
  MODULE_EFFECTS,
  ORG_MODULES,
  V2_THEMES,
  appearanceBodyOf,
  appearanceImpactOf,
  appearanceProblemsOf,
  brandEntryOf,
  brandFileProblemOf,
  brandImageUrlOf,
  brandImpactOf,
  calendarBodyOf,
  calendarImpactOf,
  calendarProblemsOf,
  calendarUnchanged,
  featureBodyOf,
  isV2Theme,
  lifecycleBodyOf,
  lifecycleImpactOf,
  lifecycleProblemsOf,
  moduleImpactOf,
  ppmBodyOf,
  ppmImpactOf,
  ppmProblemsOf,
  type AppearanceDraft,
  type BrandEntry,
  type BrandImpact,
  type BrandKind,
  type CalendarDraft,
  type CalendarImpact,
  type LifecycleDraft,
  type LifecycleImpact,
  type ModuleImpact,
  type OrgModule,
  type PpmImpact,
  type PpmSettingsView,
} from './l68-model';
import {
  useAppearance,
  useAppearanceWrites,
  useBrand,
  useBrandWrites,
  useCalendar,
  useCalendarWrites,
  useFeatureWrites,
  useFeatures,
  useLifecycle,
  useLifecycleWrites,
  usePpmSettings,
  usePpmSettingsWrites,
} from './use-l68-admin';
import { ImpactPreview, RemoveDialog, SectionShell, dialogFooter } from './l67-shared';

/**
 * Les cinq sections de l'Administration livrées en L68 (`/admin/:s`, phase J) : modules (`/admin/modules`),
 * calendrier ouvré (`/admin/calendrier`), apparence — thèmes de la v2, thème par défaut, thèmes autorisés et
 * icône de marque (`/admin/apparence`), cycle de vie (`/admin/cycle-de-vie`) et réglages PPM
 * (`/admin/reglages-ppm`, derrière le module `ppm.portfolios`).
 *
 * Règle de la phase J : chaque modification de configuration ouvre une fenêtre qui affiche l'aperçu d'impact
 * calculé côté client (B-19, B-24) **avant** le bouton « Valider » ; les 422 de l'API sont dits tels quels.
 * Toutes les écritures sont réservées à `athena-admin` côté serveur.
 */

// ————————————————————————————————————————————————————————————————————————————
// Modules (`/admin/modules`)

export function ModulesView() {
  const t = useT();
  const C = t.admin.l68.common;
  const M = t.admin.l68.modules;
  const features = useFeatures();
  const writes = useFeatureWrites(features.reload);

  const [target, setTarget] = useState<{ key: OrgModule; enabled: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const list = features.state.status === 'ready' ? features.state.value : {};
  const messages = C.tableMessages as TableMessages;

  const columns = useMemo<TableColumn<(typeof ORG_MODULES)[number]>[]>(
    () => [
      {
        id: 'key',
        header: M.table.key,
        accessor: (r) => r,
        cell: (r) => <span className="ath-admin__mono">{r}</span>,
      },
      {
        id: 'name',
        header: M.table.name,
        accessor: (r) => M.moduleNames[r] ?? r,
        cell: (r) => M.moduleNames[r] ?? r,
      },
      { id: 'hint', header: M.table.hint, accessor: (r) => M.moduleHints[r] ?? '' },
      {
        id: 'effects',
        header: M.table.effects,
        accessor: (r) => (MODULE_EFFECTS[r] ?? []).map((x) => M.effects[x] ?? x).join(', '),
      },
      {
        id: 'state',
        header: M.table.state,
        accessor: (r) => (list[r] !== false ? M.on : M.off),
        width: 'sm',
        sortable: false,
        cell: (r) => {
          const on = list[r] !== false;
          return (
            <span
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
              }}
            >
              <Switch
                isSelected={on}
                aria-label={M.switchLabel(M.moduleNames[r] ?? r, on)}
                onChange={(next) => {
                  setFailure(null);
                  setTarget({ key: r, enabled: next });
                }}
              >
                {on ? M.on : M.off}
              </Switch>
            </span>
          );
        },
      },
    ],
    [M, list],
  );

  const impact: ModuleImpact | null =
    target !== null ? moduleImpactOf(target.key, target.enabled) : null;

  const submit = async () => {
    if (target === null) return;
    const body = featureBodyOf(target.key, target.enabled);
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.set(target.key, target.enabled);
      const name = M.moduleNames[target.key] ?? target.key;
      setTarget(null);
      notify({ message: M.toggled(name, target.enabled) });
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const effectLabel = (routes: readonly string[]) =>
    routes.map((r) => M.effects[r] ?? r).join(', ');

  return (
    <>
      <SectionShell
        titleId="admin-modules-title"
        title={M.title}
        intro={M.intro}
        state={features.state}
        reload={features.reload}
        loadingLabel={C.loading}
        errorTitle={C.loadErrorTitle}
        retryLabel={C.retry}
      >
        <Table
          label={M.table.label}
          columns={columns}
          rows={[...ORG_MODULES]}
          getRowId={(r) => r}
          getRowLabel={(r) => M.moduleNames[r] ?? r}
          messages={messages}
        />
        <p className="ath-admin__muted">{M.capacityNote}</p>
      </SectionShell>
      <Modal
        isOpen={target !== null}
        onOpenChange={(next) => {
          if (!next) setTarget(null);
        }}
        role="alertdialog"
        size="sm"
        title={
          target !== null
            ? target.enabled
              ? M.dialog.titleOn(M.moduleNames[target.key] ?? target.key)
              : M.dialog.titleOff(M.moduleNames[target.key] ?? target.key)
            : ''
        }
        closeLabel={C.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {C.cancel}
            </Button>
            <Button
              variant={target?.enabled === false ? 'danger' : 'primary'}
              isPending={pending}
              onPress={() => void submit()}
            >
              {pending ? C.saving : target?.enabled ? M.dialog.confirmOn : M.dialog.confirmOff}
            </Button>
          </>
        )}
      >
        <ImpactPreview title={C.impactTitle}>
          {impact !== null ? (
            <>
              {impact.appears.length > 0 ? (
                <p>{M.dialog.appears(effectLabel(impact.appears))}</p>
              ) : null}
              {impact.disappears.length > 0 ? (
                <p>{M.dialog.disappears(effectLabel(impact.disappears))}</p>
              ) : null}
              {impact.appears.length === 0 && impact.disappears.length === 0 ? (
                <p>{M.dialog.noRoute}</p>
              ) : null}
              <p className="ath-admin__impact-note">{C.impactClientNote}</p>
            </>
          ) : null}
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </Modal>
    </>
  );
}

// ————————————————————————————————————————————————————————————————————————————
// Calendrier ouvré (`/admin/calendrier`)

export function CalendrierView() {
  const t = useT();
  const C = t.admin.l68.common;
  const K = t.admin.l68.calendrier;
  const cal = useCalendar();
  const writes = useCalendarWrites(cal.reload);

  const before = cal.state.status === 'ready' ? cal.state.value : null;
  const [draft, setDraft] = useState<CalendarDraft | null>(null);
  const [holidayDay, setHolidayDay] = useState('');
  const [holidayLabel, setHolidayLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (cal.state.status === 'ready')
      setDraft({
        workDays: [...cal.state.value.workDays],
        holidays: cal.state.value.holidays.map((h) => ({ ...h })),
      });
  }, [cal.state]);

  const problems = draft !== null ? calendarProblemsOf(draft) : [];
  const body = draft !== null ? calendarBodyOf(draft) : null;
  const impact: CalendarImpact | null =
    draft !== null && before !== null ? calendarImpactOf(before, draft) : null;

  const toggleWorkDay = (iso: number, on: boolean) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            workDays: on
              ? [...d.workDays, iso].sort((a, b) => a - b)
              : d.workDays.filter((x) => x !== iso),
          }
        : d,
    );

  const addHoliday = () => {
    if (draft === null) return;
    const candidate: CalendarDraft = {
      ...draft,
      holidays: [...draft.holidays, { day: holidayDay, label: holidayLabel }].sort((a, b) =>
        a.day.localeCompare(b.day),
      ),
    };
    const found = calendarProblemsOf(candidate);
    const first = found[0];
    if (first !== undefined) {
      setError(K.problems[first] ?? C.invalid);
      return;
    }
    setError(null);
    setDraft(candidate);
    setHolidayDay('');
    setHolidayLabel('');
  };

  const dayName = (iso: number) => K.days[iso - 1] ?? String(iso);

  const submit = async () => {
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.put(body);
      setConfirmOpen(false);
      notify({ message: K.saved });
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <SectionShell
        titleId="admin-calendrier-title"
        title={K.title}
        intro={K.intro}
        state={cal.state}
        reload={cal.reload}
        loadingLabel={C.loading}
        errorTitle={C.loadErrorTitle}
        retryLabel={C.retry}
      >
        {draft !== null ? (
          <div className="ath-admin__panel">
            <fieldset className="ath-admin__choices">
              <legend>{K.weekLegend}</legend>
              {ISO_DAYS.map((iso) => (
                <Checkbox
                  key={iso}
                  isSelected={draft.workDays.includes(iso)}
                  onChange={(on) => toggleWorkDay(iso, on)}
                >
                  {dayName(iso)}
                </Checkbox>
              ))}
            </fieldset>
            <fieldset className="ath-admin__choices">
              <legend>{K.holidaysLegend}</legend>
              {draft.holidays.length === 0 ? (
                <p className="ath-admin__muted">{K.none}</p>
              ) : (
                <ul className="ath-admin__rows">
                  {draft.holidays.map((h) => (
                    <li key={h.day} className="ath-admin__toolbar">
                      <time className="ath-admin__mono" dateTime={h.day}>
                        {h.day}
                      </time>
                      <span>{h.label}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={K.removeLabel(h.label)}
                        onPress={() =>
                          setDraft((d) =>
                            d ? { ...d, holidays: d.holidays.filter((x) => x.day !== h.day) } : d,
                          )
                        }
                      >
                        {C.removeConfirm}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="ath-admin__toolbar">
                <TextField
                  label={K.date}
                  type="date"
                  mono
                  value={holidayDay}
                  onChange={setHolidayDay}
                />
                <TextField
                  label={K.label}
                  value={holidayLabel}
                  maxLength={100}
                  onChange={setHolidayLabel}
                />
                <Button variant="ghost" onPress={addHoliday}>
                  {K.add}
                </Button>
              </div>
            </fieldset>
            {error !== null || problems.length > 0 ? (
              <p className="ath-form__error" role="alert">
                {error ??
                  (problems[0] !== undefined ? (K.problems[problems[0]] ?? C.invalid) : C.invalid)}
              </p>
            ) : null}
            <div className="ath-admin__toolbar">
              <Button
                variant="primary"
                isDisabled={body === null}
                onPress={() => {
                  setFailure(null);
                  setConfirmOpen(true);
                }}
              >
                {K.save}
              </Button>
            </div>
          </div>
        ) : null}
      </SectionShell>
      <Modal
        isOpen={confirmOpen}
        onOpenChange={(next) => {
          if (!next) setConfirmOpen(false);
        }}
        size="md"
        title={K.dialog.title}
        closeLabel={C.cancel}
        footer={(close) => dialogFooter(close, pending, body === null, C, () => void submit())}
      >
        <div className="ath-form">
          <ImpactPreview title={C.impactTitle}>
            {impact !== null ? (
              calendarUnchanged(impact) ? (
                <p className="ath-admin__impact-note">{C.impactNone}</p>
              ) : (
                <>
                  {impact.workDaysAdded.length > 0 ? (
                    <p>{K.impact.workAdded(impact.workDaysAdded.map(dayName).join(', '))}</p>
                  ) : null}
                  {impact.workDaysRemoved.length > 0 ? (
                    <p>{K.impact.workRemoved(impact.workDaysRemoved.map(dayName).join(', '))}</p>
                  ) : null}
                  {impact.holidaysAdded.map((h) => (
                    <p key={`+${h.day}`}>{K.impact.holidayAdded(h.day, h.label)}</p>
                  ))}
                  {impact.holidaysRemoved.map((h) => (
                    <p key={`-${h.day}`}>{K.impact.holidayRemoved(h.day, h.label)}</p>
                  ))}
                  <p className="ath-admin__impact-note">{C.impactClientNote}</p>
                </>
              )
            ) : null}
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}

// ————————————————————————————————————————————————————————————————————————————
// Apparence (`/admin/apparence`) : thèmes de la v2, thème par défaut, thèmes autorisés, icône de marque

/**
 * Vignette d'un thème de la v2 (SVG maison, D-43) : rail, fond, carte, texte et action, en clair et en sombre.
 * Les attributs `data-theme`/`data-mode` posés sur le SVG font résoudre les jetons du thème prévisualisé
 * (les sélecteurs de `tokens.css` ne visent pas que `<html>`) : aucune valeur en dur, et la table `resolved`
 * du paquet de jetons ne fuit pas dans le paquet de production (dist-tokens).
 */
function ThemeSwatch({ theme }: { theme: ThemeId }) {
  const swatch = (mode: 'light' | 'dark') => (
    <svg
      key={mode}
      className="ath-admin__theme-swatch"
      data-theme={theme}
      data-mode={mode}
      data-density="normal"
      viewBox="0 0 64 40"
      width="64"
      height="40"
      aria-hidden="true"
    >
      <rect width="64" height="40" className="ath-admin__swatch-canvas" />
      <rect width="14" height="40" className="ath-admin__swatch-rail" />
      <rect x="20" y="6" width="38" height="28" className="ath-admin__swatch-surface" />
      <rect x="24" y="11" width="22" height="3" className="ath-admin__swatch-text" />
      <rect x="24" y="18" width="30" height="2" className="ath-admin__swatch-muted" />
      <rect x="24" y="25" width="12" height="5" className="ath-admin__swatch-action" />
    </svg>
  );
  return (
    <span className="ath-admin__theme-swatches">
      {swatch('light')}
      {swatch('dark')}
    </span>
  );
}

export function ApparenceView() {
  const t = useT();
  const C = t.admin.l68.common;
  const A = t.admin.l68.apparence;
  const B = A.brand;
  const appearance = useAppearance();
  const writes = useAppearanceWrites(appearance.reload);
  const brand = useBrand();
  const brandWrites = useBrandWrites(brand.reload);

  const before = appearance.state.status === 'ready' ? appearance.state.value : null;
  const [draft, setDraft] = useState<AppearanceDraft | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (appearance.state.status === 'ready')
      setDraft({
        defaultTheme: appearance.state.value.defaultTheme,
        allowedThemes: [...appearance.state.value.allowedThemes],
      });
  }, [appearance.state]);

  // — icône de marque —
  const entries = brand.state.status === 'ready' ? brand.state.value : [];
  const [uploadTarget, setUploadTarget] = useState<{
    theme: string;
    kind: BrandKind;
    file: File;
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ theme: string; kind: BrandKind } | null>(null);
  const [uploadProblem, setUploadProblem] = useState<string | null>(null);
  const [brandPending, setBrandPending] = useState(false);
  const [brandFailure, setBrandFailure] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileFor, setFileFor] = useState<{ theme: string; kind: BrandKind } | null>(null);

  const themeLabel = (theme: string) => C.themeNames[theme] ?? theme;
  const scopeLabel = (scope: string) =>
    scope === '*' ? B.scopeAll : B.scopeLabel(themeLabel(scope));

  const problems = draft !== null ? appearanceProblemsOf(draft) : [];
  const body = draft !== null ? appearanceBodyOf(draft) : null;
  const impact = draft !== null && before !== null ? appearanceImpactOf(before, draft) : null;

  const toggleOffered = (theme: ThemeId, on: boolean) =>
    setDraft((d) => {
      if (d === null) return d;
      const current = d.allowedThemes.length === 0 ? [...V2_THEMES] : d.allowedThemes;
      const next = on ? [...new Set([...current, theme])] : current.filter((x) => x !== theme);
      return { ...d, allowedThemes: next.length === V2_THEMES.length ? [] : next };
    });

  const submit = async () => {
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.put(body);
      setConfirmOpen(false);
      notify({ message: A.saved });
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const onFilePicked = (theme: string, kind: BrandKind, file: File | undefined) => {
    if (!file) return;
    const problem = brandFileProblemOf(file);
    if (problem !== null) {
      setUploadProblem(B.fileProblem[problem] ?? C.invalid);
      setUploadTarget(null);
      return;
    }
    setUploadProblem(null);
    setBrandFailure(null);
    setUploadTarget({ theme, kind, file });
  };

  const uploadImpact: BrandImpact | null =
    uploadTarget !== null
      ? brandImpactOf('upload', uploadTarget.theme, uploadTarget.kind, entries)
      : null;

  const submitUpload = async () => {
    if (uploadTarget === null) return;
    setBrandPending(true);
    setBrandFailure(null);
    try {
      await brandWrites.uploadBrand(uploadTarget.theme, uploadTarget.kind, uploadTarget.file);
      setUploadTarget(null);
      notify({ message: B.uploaded });
    } catch (error) {
      setBrandFailure(C.failed(readableOf(error)));
    } finally {
      setBrandPending(false);
    }
  };

  const submitRemove = async () => {
    if (removeTarget === null) return;
    setBrandPending(true);
    setBrandFailure(null);
    try {
      await brandWrites.remove(removeTarget.theme, removeTarget.kind);
      setRemoveTarget(null);
      notify({ message: B.removed });
    } catch (error) {
      setBrandFailure(C.removeFailed(readableOf(error)));
    } finally {
      setBrandPending(false);
    }
  };

  const offeredAll = draft !== null && draft.allowedThemes.length === 0;
  const offeredOf = (theme: ThemeId) =>
    offeredAll || (draft?.allowedThemes.includes(theme) ?? false);

  return (
    <>
      <SectionShell
        titleId="admin-apparence-title"
        title={A.title}
        intro={A.intro}
        state={appearance.state}
        reload={appearance.reload}
        loadingLabel={C.loading}
        errorTitle={C.loadErrorTitle}
        retryLabel={C.retry}
      >
        {draft !== null ? (
          <div className="ath-admin__panel">
            <RadioGroup
              label={A.defaultLegend}
              value={isV2Theme(draft.defaultTheme) ? draft.defaultTheme : ''}
              onChange={(value) => setDraft((d) => (d ? { ...d, defaultTheme: value } : d))}
            >
              {V2_THEMES.map((theme) => (
                <Radio key={theme} value={theme}>
                  <ThemeSwatch theme={theme} />
                  {C.themeNames[theme] ?? theme}
                </Radio>
              ))}
            </RadioGroup>
            <p className="ath-admin__muted">{A.defaultHint}</p>
            <fieldset className="ath-admin__choices">
              <legend>{A.themesLegend}</legend>
              {V2_THEMES.map((theme) => (
                <Checkbox
                  key={theme}
                  isSelected={offeredOf(theme)}
                  isDisabled={draft.defaultTheme === theme}
                  onChange={(on) => toggleOffered(theme, on)}
                >
                  {A.offered(C.themeNames[theme] ?? theme)}
                </Checkbox>
              ))}
            </fieldset>
            {problems.length > 0 && problems[0] !== undefined ? (
              <p className="ath-form__error" role="alert">
                {A.problems[problems[0]] ?? C.invalid}
              </p>
            ) : null}
            <div className="ath-admin__toolbar">
              <Button
                variant="primary"
                isDisabled={body === null}
                onPress={() => {
                  setFailure(null);
                  setConfirmOpen(true);
                }}
              >
                {A.save}
              </Button>
            </div>
          </div>
        ) : null}
      </SectionShell>

      <Modal
        isOpen={confirmOpen}
        onOpenChange={(next) => {
          if (!next) setConfirmOpen(false);
        }}
        size="md"
        title={A.dialog.title}
        closeLabel={C.cancel}
        footer={(close) => dialogFooter(close, pending, body === null, C, () => void submit())}
      >
        <div className="ath-form">
          <ImpactPreview title={C.impactTitle}>
            {impact !== null ? (
              impact.unchanged ? (
                <p className="ath-admin__impact-note">{C.impactNone}</p>
              ) : (
                <>
                  {impact.defaultChanged !== null ? (
                    <p>
                      {A.impact.defaultChanged(
                        C.themeNames[impact.defaultChanged.from] ?? impact.defaultChanged.from,
                        C.themeNames[impact.defaultChanged.to] ?? impact.defaultChanged.to,
                      )}
                    </p>
                  ) : null}
                  {impact.offeredAdded.length > 0 ? (
                    <p>
                      {A.impact.offeredAdded(
                        impact.offeredAdded.map((x) => C.themeNames[x] ?? x).join(', '),
                      )}
                    </p>
                  ) : null}
                  {impact.offeredRemoved.length > 0 ? (
                    <p>
                      {A.impact.offeredRemoved(
                        impact.offeredRemoved.map((x) => C.themeNames[x] ?? x).join(', '),
                      )}
                    </p>
                  ) : null}
                  {impact.allOffered ? <p>{A.impact.allOffered}</p> : null}
                  <p className="ath-admin__impact-note">{C.impactClientNote}</p>
                </>
              )
            ) : null}
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>

      <section className="ath-admin__section" aria-labelledby="admin-brand-title">
        <h2 className="ath-admin__section-title" id="admin-brand-title">
          {B.markTitle}
        </h2>
        <BrandKindPanel
          kind="mark"
          entries={entries}
          brandState={brand.state}
          reloadBrand={brand.reload}
          title={B.markTitle}
          help={B.markHelp}
          scopeLabel={scopeLabel}
          labels={{
            uploadFor: B.uploadFor,
            removeFor: B.removeFor,
            own: B.own,
            themeDefault: B.themeDefault,
          }}
          onUpload={(theme) => {
            setFileFor({ theme, kind: 'mark' });
            fileInput.current?.click();
          }}
          onRemove={(theme) => {
            setBrandFailure(null);
            setRemoveTarget({ theme, kind: 'mark' });
          }}
        />
        <BrandKindPanel
          kind="logo"
          entries={entries}
          brandState={brand.state}
          reloadBrand={brand.reload}
          title={B.logoTitle}
          help={B.logoHelp}
          scopeLabel={scopeLabel}
          labels={{
            uploadFor: B.uploadFor,
            removeFor: B.removeFor,
            own: B.own,
            themeDefault: B.themeDefault,
          }}
          onUpload={(theme) => {
            setFileFor({ theme, kind: 'logo' });
            fileInput.current?.click();
          }}
          onRemove={(theme) => {
            setBrandFailure(null);
            setRemoveTarget({ theme, kind: 'logo' });
          }}
        />
        <input
          ref={fileInput}
          type="file"
          accept={BRAND_ACCEPT}
          className="ath-visually-hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            const target = fileFor;
            const file = e.target.files?.[0];
            if (target && file) onFilePicked(target.theme, target.kind, file);
            e.target.value = '';
          }}
        />
        <p className="ath-admin__muted">{B.acceptNote}</p>
        {uploadProblem !== null ? (
          <p className="ath-form__error" role="alert">
            {uploadProblem}
          </p>
        ) : null}
      </section>

      {/* aperçu d'impact avant validation de l'envoi (règle de la phase J) */}
      <Modal
        isOpen={uploadTarget !== null}
        onOpenChange={(next) => {
          if (!next) setUploadTarget(null);
        }}
        role="alertdialog"
        size="sm"
        title={
          uploadTarget !== null
            ? B.dialog.uploadTitle(scopeLabel(uploadTarget.theme), uploadTarget.file.name)
            : ''
        }
        closeLabel={C.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {C.cancel}
            </Button>
            <Button variant="primary" isPending={brandPending} onPress={() => void submitUpload()}>
              {brandPending ? B.dialog.uploading : B.dialog.confirmUpload}
            </Button>
          </>
        )}
      >
        <ImpactPreview title={C.impactTitle}>
          {uploadImpact !== null && uploadTarget !== null ? (
            <p>
              {uploadImpact.replaced
                ? B.impact.upload(
                    uploadTarget.file.name,
                    B.dialog.kb(Math.max(1, Math.round(uploadTarget.file.size / 1024))),
                  )
                : B.impact.uploadNew(
                    uploadTarget.file.name,
                    B.dialog.kb(Math.max(1, Math.round(uploadTarget.file.size / 1024))),
                  )}
            </p>
          ) : null}
          <p className="ath-admin__impact-note">{C.impactClientNote}</p>
        </ImpactPreview>
        {uploadProblem !== null ? (
          <p className="ath-form__error" role="alert">
            {uploadProblem}
          </p>
        ) : null}
        {brandFailure !== null ? (
          <p className="ath-form__error" role="alert">
            {brandFailure}
          </p>
        ) : null}
      </Modal>

      <RemoveDialog
        open={removeTarget !== null}
        title={removeTarget !== null ? B.dialog.removeTitle(scopeLabel(removeTarget.theme)) : ''}
        impact={
          <ImpactPreview title={C.impactTitle}>
            <p>{B.impact.remove}</p>
            <p className="ath-admin__impact-note">{C.impactClientNote}</p>
          </ImpactPreview>
        }
        pending={brandPending}
        failure={brandFailure}
        cancelLabel={C.cancel}
        confirmLabel={B.dialog.confirmRemove}
        removingLabel={C.removing}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => void submitRemove()}
      />
    </>
  );
}

/** Les portées d'un kind d'image de marque (tous les thèmes, puis chaque thème de la v2), avec aperçu, envoi et retrait. */
function BrandKindPanel({
  kind,
  entries,
  brandState,
  reloadBrand,
  title,
  help,
  scopeLabel,
  labels,
  onUpload,
  onRemove,
}: {
  kind: BrandKind;
  entries: readonly BrandEntry[];
  brandState: ReturnType<typeof useBrand>['state'];
  reloadBrand: () => void;
  title: string;
  help: string;
  scopeLabel: (scope: string) => string;
  labels: {
    uploadFor: (scope: string) => string;
    removeFor: (scope: string) => string;
    own: string;
    themeDefault: string;
  };
  onUpload: (theme: string) => void;
  onRemove: (theme: string) => void;
}) {
  const t = useT();
  const C = t.admin.l68.common;
  return (
    <div className="ath-admin__panel">
      <h3 className="ath-admin__subsection-title">{title}</h3>
      <p className="ath-page__lead">{help}</p>
      {brandState.status === 'loading' ? (
        <p role="status">{C.loading}</p>
      ) : brandState.status === 'error' ? (
        <p className="ath-form__error" role="alert">
          {brandState.message}{' '}
          <Button variant="ghost" size="sm" onPress={reloadBrand}>
            {C.retry}
          </Button>
        </p>
      ) : (
        <ul className="ath-admin__rows">
          {BRAND_SCOPES.map((scope) => {
            const own = entries.find((e) => e.kind === kind && e.theme === scope) ?? null;
            const src = brandImageUrlOf(entries, scope, kind);
            return (
              <li key={scope} className="ath-admin__toolbar">
                <span className="ath-admin__brand-preview">
                  {src !== null ? <img src={src} alt="" /> : null}
                </span>
                <span>
                  {scopeLabel(scope)}
                  <span className="ath-admin__muted">
                    {' '}
                    ({own !== null ? labels.own : kind === 'mark' ? labels.themeDefault : '—'})
                  </span>
                </span>
                <span className="ath-admin__tools">
                  <Button variant="ghost" size="sm" onPress={() => onUpload(scope)}>
                    {labels.uploadFor(scopeLabel(scope))}
                  </Button>
                  {own !== null ? (
                    <Button variant="ghost" size="sm" onPress={() => onRemove(scope)}>
                      {labels.removeFor(scopeLabel(scope))}
                    </Button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ————————————————————————————————————————————————————————————————————————————
// Cycle de vie (`/admin/cycle-de-vie`)

export function CycleDeVieView() {
  const t = useT();
  const C = t.admin.l68.common;
  const L = t.admin.l68.cycleDeVie;
  const lc = useLifecycle();
  const writes = useLifecycleWrites(lc.reload);

  const before = lc.state.status === 'ready' ? lc.state.value : null;
  const [draft, setDraft] = useState<LifecycleDraft | null>(null);
  const [newState, setNewState] = useState({ key: '', name: '', category: 'active' as string });
  const [newEdge, setNewEdge] = useState({ from: '', to: '' });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (lc.state.status === 'ready')
      setDraft({
        customized: lc.state.value.customized,
        states: lc.state.value.states.map((s) => ({ ...s })),
        transitions: lc.state.value.transitions.map((x) => ({ ...x, roles: [...x.roles] })),
      });
  }, [lc.state]);

  const messages = C.tableMessages as TableMessages;
  const problems = draft !== null ? lifecycleProblemsOf(draft) : [];
  const body = draft !== null ? lifecycleBodyOf(draft) : null;
  const impact: LifecycleImpact | null =
    draft !== null && before !== null ? lifecycleImpactOf(before, draft) : null;

  const stateName = (key: string) => draft?.states.find((s) => s.key === key)?.name ?? key;

  const patchState = (key: string, change: Partial<LifecycleDraft['states'][number]>) =>
    setDraft((d) =>
      d ? { ...d, states: d.states.map((s) => (s.key === key ? { ...s, ...change } : s)) } : d,
    );

  const patchEdge = (
    from: string,
    to: string,
    roles: LifecycleDraft['transitions'][number]['roles'],
  ) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            transitions: d.transitions.map((x) =>
              x.from === from && x.to === to ? { ...x, roles } : x,
            ),
          }
        : d,
    );

  const addState = () => {
    if (draft === null) return;
    const key = newState.key.trim();
    const name = newState.name.trim();
    if (!LIFECYCLE_KEY_RE.test(key) || name === '' || draft.states.some((s) => s.key === key))
      return;
    setDraft({
      ...draft,
      states: [
        ...draft.states,
        {
          key,
          name,
          category: (LIFECYCLE_CATEGORIES as readonly string[]).includes(newState.category)
            ? (newState.category as LifecycleDraft['states'][number]['category'])
            : 'active',
          position: draft.states.length,
          hidden: false,
        },
      ],
    });
    setNewState({ key: '', name: '', category: 'active' });
  };

  const addEdge = () => {
    if (draft === null || newEdge.from === '' || newEdge.to === '' || newEdge.from === newEdge.to)
      return;
    if (draft.transitions.some((x) => x.from === newEdge.from && x.to === newEdge.to)) return;
    setDraft({
      ...draft,
      transitions: [...draft.transitions, { from: newEdge.from, to: newEdge.to, roles: ['pmo'] }],
    });
    setNewEdge({ from: '', to: '' });
  };

  const stateColumns: TableColumn<LifecycleDraft['states'][number]>[] = [
    {
      id: 'key',
      header: L.statesTable.key,
      accessor: (r) => r.key,
      cell: (r) => <span className="ath-admin__mono">{r.key}</span>,
    },
    {
      id: 'name',
      header: L.statesTable.name,
      accessor: (r) => r.name,
      cell: (r) => (
        <span onClick={(e) => e.stopPropagation()}>
          <TextField
            label={`${L.statesTable.name} ${r.key}`}
            hideLabel
            value={r.name}
            maxLength={60}
            onChange={(name) => patchState(r.key, { name })}
          />
        </span>
      ),
    },
    {
      id: 'category',
      header: L.statesTable.category,
      accessor: (r) => L.categories[r.category] ?? r.category,
      cell: (r) => L.categories[r.category] ?? r.category,
    },
    {
      id: 'hidden',
      header: L.statesTable.hidden,
      accessor: (r) => (r.hidden ? '1' : '0'),
      width: 'xs',
      cell: (r) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Checkbox
            isSelected={r.hidden}
            aria-label={r.hidden ? L.visibleLabel(r.name) : L.hiddenLabel(r.name)}
            onChange={(hidden) => patchState(r.key, { hidden })}
          />
        </span>
      ),
    },
  ];

  const edgeColumns: TableColumn<LifecycleDraft['transitions'][number]>[] = [
    {
      id: 'from',
      header: L.transitionsTable.from,
      accessor: (r) => stateName(r.from),
      cell: (r) => stateName(r.from),
    },
    {
      id: 'to',
      header: L.transitionsTable.to,
      accessor: (r) => stateName(r.to),
      cell: (r) => stateName(r.to),
    },
    {
      id: 'roles',
      header: L.transitionsTable.roles,
      accessor: (r) => r.roles.map((x) => L.roleNames[x] ?? x).join(', '),
      cell: (r) => (
        <span
          className="ath-admin__choices"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
          }}
        >
          {LIFECYCLE_ROLES.map((role) => (
            <Checkbox
              key={role}
              isSelected={r.roles.includes(role)}
              aria-label={`${L.roleNames[role] ?? role} — ${stateName(r.from)} → ${stateName(r.to)}`}
              onChange={(on) =>
                patchEdge(r.from, r.to, on ? [...r.roles, role] : r.roles.filter((x) => x !== role))
              }
            >
              {L.roleNames[role] ?? role}
            </Checkbox>
          ))}
        </span>
      ),
    },
    {
      id: 'remove',
      header: L.transitionsTable.remove,
      accessor: (r) => `${r.from}>${r.to}`,
      width: 'xs',
      sortable: false,
      cell: (r) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="sm"
            aria-label={L.removeTransitionLabel(stateName(r.from), stateName(r.to))}
            onPress={() =>
              setDraft((d) =>
                d
                  ? {
                      ...d,
                      transitions: d.transitions.filter(
                        (x) => !(x.from === r.from && x.to === r.to),
                      ),
                    }
                  : d,
              )
            }
          >
            {L.transitionsTable.remove}
          </Button>
        </span>
      ),
    },
  ];

  const submit = async () => {
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.put(body);
      setConfirmOpen(false);
      notify({ message: L.saved });
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const submitReset = async () => {
    setPending(true);
    setFailure(null);
    try {
      await writes.reset();
      setResetOpen(false);
      notify({ message: L.resetDone });
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const impactLines = (): string[] => {
    if (impact === null) return [];
    const lines: string[] = [];
    if (impact.statesAdded.length > 0)
      lines.push(
        L.impact.statesAdded(
          impact.statesAdded.length,
          impact.statesAdded.map((s) => s.name).join(', '),
        ),
      );
    if (impact.statesRemoved.length > 0)
      lines.push(
        L.impact.statesRemoved(
          impact.statesRemoved.length,
          impact.statesRemoved.map((s) => s.name).join(', '),
        ),
      );
    for (const r of impact.statesRenamed) lines.push(L.impact.statesRenamed(r.key, r.from, r.to));
    if (impact.statesHiddenChanged.length > 0) {
      const hidden = impact.statesHiddenChanged.filter((x) => x.hidden).map((x) => x.key);
      const shown = impact.statesHiddenChanged.filter((x) => !x.hidden).map((x) => x.key);
      if (hidden.length > 0) lines.push(L.impact.statesHidden(hidden.join(', ')));
      if (shown.length > 0) lines.push(L.impact.statesShown(shown.join(', ')));
    }
    for (const r of impact.statesRecategorized)
      lines.push(
        L.impact.statesRecategorized(
          r.key,
          L.categories[r.from] ?? r.from,
          L.categories[r.to] ?? r.to,
        ),
      );
    if (impact.transitionsAdded.length > 0)
      lines.push(
        L.impact.transitionsAdded(
          impact.transitionsAdded.length,
          impact.transitionsAdded
            .map((x) => `${stateName(x.from)} → ${stateName(x.to)}`)
            .join(', '),
        ),
      );
    if (impact.transitionsRemoved.length > 0)
      lines.push(
        L.impact.transitionsRemoved(
          impact.transitionsRemoved.length,
          impact.transitionsRemoved
            .map((x) => `${stateName(x.from)} → ${stateName(x.to)}`)
            .join(', '),
        ),
      );
    for (const r of impact.transitionsRolesChanged)
      lines.push(
        L.impact.rolesChanged(
          `${stateName(r.from)} → ${stateName(r.to)}`,
          r.added.map((x) => L.roleNames[x] ?? x).join(', '),
          r.removed.map((x) => L.roleNames[x] ?? x).join(', '),
        ),
      );
    return lines;
  };

  return (
    <>
      <SectionShell
        titleId="admin-cycle-title"
        title={L.title}
        intro={L.intro}
        state={lc.state}
        reload={lc.reload}
        loadingLabel={C.loading}
        errorTitle={C.loadErrorTitle}
        retryLabel={C.retry}
      >
        {draft !== null ? (
          <div className="ath-admin__panel">
            <fieldset className="ath-admin__choices">
              <legend>{L.statesLegend}</legend>
              <p className="ath-admin__muted">{L.statesHelp}</p>
              <Table
                label={L.statesTable.label}
                columns={stateColumns}
                rows={[...draft.states].sort((a, b) => a.position - b.position)}
                getRowId={(r) => r.key}
                getRowLabel={(r) => r.name}
                messages={messages}
              />
              <div className="ath-admin__toolbar">
                <TextField
                  label={L.addState.key}
                  mono
                  value={newState.key}
                  maxLength={40}
                  onChange={(key) => setNewState((s) => ({ ...s, key }))}
                />
                <TextField
                  label={L.addState.name}
                  value={newState.name}
                  maxLength={60}
                  onChange={(name) => setNewState((s) => ({ ...s, name }))}
                />
                <Select
                  label={L.addState.category}
                  options={LIFECYCLE_CATEGORIES.map((c) => ({
                    id: c,
                    label: L.categories[c] ?? c,
                  }))}
                  value={newState.category}
                  onChange={(category) => setNewState((s) => ({ ...s, category }))}
                />
                <Button variant="ghost" onPress={addState}>
                  {L.addState.add}
                </Button>
              </div>
            </fieldset>
            <fieldset className="ath-admin__choices">
              <legend>{L.transitionsLegend}</legend>
              <Table
                label={L.transitionsTable.label}
                columns={edgeColumns}
                rows={draft.transitions}
                getRowId={(r) => `${r.from}>${r.to}`}
                getRowLabel={(r) => `${stateName(r.from)} → ${stateName(r.to)}`}
                messages={messages}
              />
              <div className="ath-admin__toolbar">
                <Select
                  label={L.addTransition.from}
                  options={[
                    { id: '', label: '' },
                    ...draft.states.map((s) => ({ id: s.key, label: s.name })),
                  ]}
                  value={newEdge.from}
                  onChange={(from) => setNewEdge((e) => ({ ...e, from }))}
                />
                <Select
                  label={L.addTransition.to}
                  options={[
                    { id: '', label: '' },
                    ...draft.states.map((s) => ({ id: s.key, label: s.name })),
                  ]}
                  value={newEdge.to}
                  onChange={(to) => setNewEdge((e) => ({ ...e, to }))}
                />
                <Button variant="ghost" onPress={addEdge}>
                  {L.addTransition.add}
                </Button>
              </div>
            </fieldset>
            {problems.length > 0 && problems[0] !== undefined ? (
              <p className="ath-form__error" role="alert">
                {L.problems[problems[0]] ?? C.invalid}
              </p>
            ) : null}
            <div className="ath-admin__toolbar">
              <Button
                variant="primary"
                isDisabled={body === null}
                onPress={() => {
                  setFailure(null);
                  setConfirmOpen(true);
                }}
              >
                {L.save}
              </Button>
              <Button
                variant="secondary"
                isDisabled={!draft.customized}
                onPress={() => {
                  setFailure(null);
                  setResetOpen(true);
                }}
              >
                {L.reset}
              </Button>
            </div>
          </div>
        ) : null}
      </SectionShell>

      <Modal
        isOpen={confirmOpen}
        onOpenChange={(next) => {
          if (!next) setConfirmOpen(false);
        }}
        size="md"
        title={L.dialog.title}
        closeLabel={C.cancel}
        footer={(close) => dialogFooter(close, pending, body === null, C, () => void submit())}
      >
        <div className="ath-form">
          <ImpactPreview title={C.impactTitle}>
            {impact !== null ? (
              impact.unchanged ? (
                <p className="ath-admin__impact-note">{C.impactNone}</p>
              ) : (
                <>
                  <ul className="ath-admin__impact-list">
                    {impactLines().map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                  <p className="ath-admin__impact-note">{C.impactClientNote}</p>
                </>
              )
            ) : null}
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>

      <RemoveDialog
        open={resetOpen}
        title={L.resetDialog.title}
        impact={
          <ImpactPreview title={C.impactTitle}>
            <p>{L.resetDialog.body(draft?.states.length ?? 0, draft?.transitions.length ?? 0)}</p>
            <p className="ath-admin__impact-note">{C.impactClientNote}</p>
          </ImpactPreview>
        }
        pending={pending}
        failure={failure}
        cancelLabel={C.cancel}
        confirmLabel={L.reset}
        removingLabel={C.saving}
        onClose={() => setResetOpen(false)}
        onConfirm={() => void submitReset()}
      />
    </>
  );
}

// ————————————————————————————————————————————————————————————————————————————
// Réglages PPM (`/admin/reglages-ppm`, module `ppm.portfolios`)

export function ReglagesPpmView() {
  const t = useT();
  const C = t.admin.l68.common;
  const P = t.admin.l68.reglagesPpm;
  const navigate = useNavigate();
  const features = useFeatureState();

  const ppm = usePpmSettings(
    features.status !== 'ready' || features.features['ppm.portfolios'] !== false,
  );
  const writes = usePpmSettingsWrites(ppm.reload);

  const before = ppm.state.status === 'ready' ? ppm.state.value : null;
  const [draft, setDraft] = useState<PpmSettingsView | null>(null);
  const [unlimited, setUnlimited] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (ppm.state.status === 'ready') {
      setDraft({ ...ppm.state.value });
      setUnlimited(ppm.state.value.snapshotReviewRetentionMonths === null);
    }
  }, [ppm.state]);

  const problems = draft !== null ? ppmProblemsOf(draft) : [];
  const body = draft !== null && before !== null ? ppmBodyOf(before, draft) : null;
  const impact: PpmImpact | null =
    draft !== null && before !== null ? ppmImpactOf(before, draft) : null;

  // Le contrat `urls.md` pose la section derrière le module `ppm.portfolios` : sans lui, l'écran le dit.
  if (features.status === 'ready' && features.features['ppm.portfolios'] === false) {
    return (
      <section className="ath-admin__section" aria-labelledby="admin-ppm-off-title">
        <h2 className="ath-admin__section-title" id="admin-ppm-off-title">
          {P.moduleOffTitle}
        </h2>
        <p className="ath-page__lead">{P.moduleOffBody}</p>
        <div className="ath-admin__toolbar">
          <Button variant="secondary" onPress={() => navigate('/admin/modules')}>
            {P.goModules}
          </Button>
        </div>
      </section>
    );
  }

  const setNum = (
    field:
      | 'workdayMinutes'
      | 'snapshotWeeklyRetentionWeeks'
      | 'overloadPercent'
      | 'statusNoteStaleDays',
    value: string,
  ) => setDraft((d) => (d ? { ...d, [field]: value === '' ? 0 : Number(value) } : d));

  const formatValue = (field: keyof PpmSettingsView, value: number | string | null): string => {
    if (value === null) return P.impact.unlimited;
    if (field === 'workdayMinutes') return formatDuration(value as number);
    if (field === 'overloadPercent') return `${value} %`;
    if (field === 'snapshotFrequency')
      return value === 'monthly' ? P.fields.monthly : P.fields.weekly;
    return String(value);
  };

  const submit = async () => {
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.put(body);
      setConfirmOpen(false);
      notify({ message: P.saved });
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <SectionShell
        titleId="admin-ppm-title"
        title={P.title}
        intro={P.intro}
        state={ppm.state}
        reload={ppm.reload}
        loadingLabel={C.loading}
        errorTitle={C.loadErrorTitle}
        retryLabel={C.retry}
      >
        {draft !== null ? (
          <div className="ath-admin__panel ath-form">
            <TextField
              label={P.fields.workday}
              type="number"
              value={String(draft.workdayMinutes)}
              hint={P.fields.workdayHint(formatDuration(draft.workdayMinutes))}
              onChange={(v) => setNum('workdayMinutes', v)}
            />
            <Select
              label={P.fields.frequency}
              options={[
                { id: 'weekly', label: P.fields.weekly },
                { id: 'monthly', label: P.fields.monthly },
              ]}
              value={draft.snapshotFrequency}
              onChange={(snapshotFrequency) =>
                setDraft((d) =>
                  d
                    ? {
                        ...d,
                        snapshotFrequency:
                          snapshotFrequency as PpmSettingsView['snapshotFrequency'],
                      }
                    : d,
                )
              }
            />
            <TextField
              label={P.fields.weeklyRetention}
              type="number"
              value={String(draft.snapshotWeeklyRetentionWeeks)}
              onChange={(v) => setNum('snapshotWeeklyRetentionWeeks', v)}
            />
            <Checkbox
              isSelected={unlimited}
              onChange={(on) => {
                setUnlimited(on);
                setDraft((d) => (d ? { ...d, snapshotReviewRetentionMonths: on ? null : 12 } : d));
              }}
            >
              {P.fields.reviewUnlimited}
            </Checkbox>
            {!unlimited ? (
              <TextField
                label={P.fields.reviewRetention}
                type="number"
                value={String(draft.snapshotReviewRetentionMonths ?? 0)}
                onChange={(v) =>
                  setDraft((d) =>
                    d ? { ...d, snapshotReviewRetentionMonths: v === '' ? 0 : Number(v) } : d,
                  )
                }
              />
            ) : null}
            <TextField
              label={P.fields.overload}
              type="number"
              value={String(draft.overloadPercent)}
              onChange={(v) => setNum('overloadPercent', v)}
            />
            <TextField
              label={P.fields.staleDays}
              type="number"
              value={String(draft.statusNoteStaleDays)}
              onChange={(v) => setNum('statusNoteStaleDays', v)}
            />
            {problems.length > 0 && problems[0] !== undefined ? (
              <p className="ath-form__error" role="alert">
                {P.problems[problems[0]] ?? C.invalid}
              </p>
            ) : null}
            <div className="ath-admin__toolbar">
              <Button
                variant="primary"
                isDisabled={body === null || impact === null || impact.unchanged}
                onPress={() => {
                  setFailure(null);
                  setConfirmOpen(true);
                }}
              >
                {P.save}
              </Button>
            </div>
          </div>
        ) : null}
      </SectionShell>
      <Modal
        isOpen={confirmOpen}
        onOpenChange={(next) => {
          if (!next) setConfirmOpen(false);
        }}
        size="md"
        title={P.dialog.title}
        closeLabel={C.cancel}
        footer={(close) =>
          dialogFooter(
            close,
            pending,
            body === null || impact === null || impact.unchanged,
            C,
            () => void submit(),
          )
        }
      >
        <div className="ath-form">
          <ImpactPreview title={C.impactTitle}>
            {impact !== null ? (
              impact.unchanged ? (
                <p className="ath-admin__impact-note">{C.impactNone}</p>
              ) : (
                <>
                  <ul className="ath-admin__impact-list">
                    {impact.changes.map((c) => (
                      <li key={c.field}>
                        {P.impact.changed(
                          P.fieldLabels[c.field] ?? c.field,
                          formatValue(c.field, c.from),
                          formatValue(c.field, c.to),
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="ath-admin__impact-note">{C.impactClientNote}</p>
                </>
              )
            ) : null}
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
