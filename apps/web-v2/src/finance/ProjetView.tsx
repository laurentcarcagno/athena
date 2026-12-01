import { useEffect, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  ButtonLink,
  DatePicker,
  ErrorState,
  KeyChip,
  Modal,
  Select,
  Skeleton,
  StatePill,
  TextField,
  type SelectOption,
} from '@athena/ui-v2';
import { api } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { bcp47, formatDay } from '../ticket/format';
import { euroOf } from '../dashboard/widget-model';
import { monthLabelOf } from '../reports/charge-model';
import { formatHM } from '../work/work-model';
import { notify } from '../shell/toasts';
import {
  readableOf,
  useCategories,
  useProjectFinance,
  useProjects,
  useTimeCost,
} from './use-finance';
import {
  BUDGET_KINDS,
  actualBodyOf,
  budgetBodyOf,
  commitmentBodyOf,
  csvRowsOf,
  forecastBodyOf,
  importBodyOf,
  parseImportReport,
  projetOf,
  sCurveGeometry,
  withParam,
  type BudgetKind,
  type ImportReport,
} from './finance-model';
import './finance.css';

/**
 * L'onglet « Projet » de l'écran Finances (`/finances?onglet=projet`, lots L60 et L61) : le projet se choisit
 * dans l'adresse (`?projet=`, liste `GET /v1/projects` — un compte `finance` seul ne la lit pas, B-04 : saisie
 * manuelle de la clé) ; ses finances (`GET /v1/finance/projects/:p`, rendu comme le rapport Charge L52 :
 * tableau par catégorie avec totaux, alertes de dépassement en pastilles nommées, courbe en S SVG maison
 * avec sa vue tableau) et le coût du temps passé (`GET /v1/finance/projects/:p/time-cost`, comme L52) ;
 * écritures comme l'API : `POST /v1/finance/budget` (« Saisir le budget »), `POST /v1/finance/commitments`
 * (« Ajouter un engagement »), `POST /v1/finance/actuals` (« Ajouter un réel »), `PUT /v1/finance/forecasts`
 * (« Saisir la prévision ») et `POST /v1/finance/actuals/import` (« Importer des réels (CSV) », import
 * idempotent avec compte rendu des lignes retenues et refusées), catégories alimentées par
 * `GET /v1/finance/categories`.
 */
export function ProjetView() {
  const t = useT();
  const P = t.finances.projet;
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const projects = useProjects();
  const list = projects.state.status === 'ready' ? projects.state.value : null;
  const projet = projetOf(search) ?? list?.[0]?.key ?? null;

  // Sans `?projet=` dans l'adresse, le premier projet de la liste y est posé (une seule fois).
  useEffect(() => {
    if (list !== null && list.length > 0 && projetOf(search) === null && list[0] !== undefined)
      navigate(`${pathname}${withParam(search, 'projet', list[0].key)}`, { replace: true });
  }, [list, search, pathname, navigate]);

  const finance = useProjectFinance(projet);
  const categories = useCategories();
  const categoryList = categories.state.status === 'ready' ? categories.state.value : [];

  const setProjet = (key: string) =>
    navigate(`${pathname}${withParam(search, 'projet', key === '' ? null : key)}`);

  const projectOptions: SelectOption[] = (list ?? []).map((p) => ({
    id: p.key,
    label: `${p.name} (${p.key})`,
  }));

  return (
    <div className="ath-finance__block">
      <div className="ath-finance__head">
        <h2 className="ath-finance__title">{P.title}</h2>
        {projects.state.status === 'loading' ? null : projects.refused ? (
          // `GET /v1/projects` refusé (compte `finance` seul, B-04) : la clé se saisit dans l'adresse.
          <TextField
            label={P.projectManual.label}
            hint={P.projectManual.hint}
            mono
            className="ath-finance__project-field"
            value={projet ?? ''}
            maxLength={10}
            onChange={(v) => setProjet(v)}
          />
        ) : (
          <Select
            label={P.projectSelect.label}
            className="ath-finance__select"
            options={projectOptions}
            value={projet ?? ''}
            onChange={setProjet}
          />
        )}
      </div>
      {projet === null ? (
        <p className="ath-finance__empty">{P.empty}</p>
      ) : (
        <ProjectFinancePanel
          key={projet}
          projet={projet}
          finance={finance}
          categories={categoryList}
        />
      )}
    </div>
  );
}

// — Finances du projet ————————————————————————————————————————————————————————————

/** Les modales d'écriture de l'onglet Projet, dont l'état est tenu par `ProjectFinancePanel`. */
type ProjetDialog = 'budget' | 'commitment' | 'actual' | 'forecast' | 'import';

function ProjectFinancePanel({
  projet,
  finance,
  categories,
}: {
  projet: string;
  finance: ReturnType<typeof useProjectFinance>;
  categories: ReadonlyArray<{ key: string; name: string }>;
}) {
  const t = useT();
  const locale = useLocale();
  const P = t.finances.projet;
  const F = P.finances;
  const data = finance.state.status === 'ready' ? finance.state.value : null;
  const timeCost = useTimeCost(projet);
  const changed = () => {
    finance.reload();
    timeCost.reload();
  };
  // L'état des modales est tenu ici, pas par les boutons : un rechargement (écriture ou SSE `resync`) ne
  // démonte plus la modale ouverte — le compte rendu d'un import CSV reste lisible après l'envoi.
  const [dialog, setDialog] = useState<ProjetDialog | null>(null);
  const openDialog = (kind: ProjetDialog) => () => setDialog(kind);
  const closeDialog = (kind: ProjetDialog) => (open: boolean) => setDialog(open ? kind : null);

  return (
    <div className="ath-finance__block">
      <div className="ath-finance__head">
        <h3 className="ath-finance__subtitle">
          {F.title}{' '}
          <KeyChip variant="boxed" size="sm">
            {projet}
          </KeyChip>
        </h3>
        {finance.state.status === 'ready' ? (
          <div className="ath-finance__actions">
            <Button variant="primary" size="sm" onPress={openDialog('budget')}>
              {P.budget.add}
            </Button>
            <Button variant="secondary" size="sm" onPress={openDialog('commitment')}>
              {P.commitment.add}
            </Button>
            <Button variant="secondary" size="sm" onPress={openDialog('actual')}>
              {P.actual.add}
            </Button>
            <Button variant="secondary" size="sm" onPress={openDialog('forecast')}>
              {P.forecast.add}
            </Button>
            <Button variant="secondary" size="sm" onPress={openDialog('import')}>
              {P.importCsv.add}
            </Button>
            <ProjectLink projet={projet} />
          </div>
        ) : null}
      </div>
      {finance.state.status === 'loading' ? (
        <Skeleton label={t.finances.loading} lines={5} />
      ) : finance.state.status === 'error' ? (
        <ErrorState
          title={t.finances.loadError.title}
          retry={{ label: t.finances.loadError.retry, onPress: finance.reload }}
          headingLevel={3}
        />
      ) : finance.state.status === 'off' ? (
        <p className="ath-finance__empty">{t.finances.moduleOff}</p>
      ) : finance.state.status === 'forbidden' ? (
        <p className="ath-finance__empty">{t.finances.reserved.body}</p>
      ) : data === null || data.lines.length === 0 ? (
        <p className="ath-finance__empty">
          {F.empty} {F.emptyHint}
        </p>
      ) : (
        <>
          {data.alerts.length > 0 ? (
            <ul className="ath-finance__alerts" aria-label={F.alertsLabel}>
              {data.alerts.map((a, i) => (
                <li key={`${a.kind}:${a.category ?? i}`}>
                  <StatePill
                    state={a.kind === 'exceeded' ? 'blocking' : 'at-risk'}
                    label={F.alertKinds[a.kind === 'exceeded' ? 'exceeded' : 'overrun']}
                  />
                  {a.category ? <span className="ath-finance__mono"> {a.category}</span> : null}{' '}
                  {F.alertExcess(euroOf(a.excess, locale))}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="ath-finance__table">
            <table>
              <caption>{F.tableCaption(projet)}</caption>
              <thead>
                <tr>
                  <th scope="col">{F.columns.category}</th>
                  <th scope="col">{F.columns.budget}</th>
                  <th scope="col">{F.columns.committed}</th>
                  <th scope="col">{F.columns.actual}</th>
                  <th scope="col">{F.columns.forecast}</th>
                  <th scope="col">{F.columns.eac}</th>
                  <th scope="col">{F.columns.variance}</th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map((l) => (
                  <tr key={l.category}>
                    <td className="ath-finance__mono">{l.category}</td>
                    <td className="ath-finance__mono">{euroOf(l.budget, locale)}</td>
                    <td className="ath-finance__mono">{euroOf(l.committed, locale)}</td>
                    <td className="ath-finance__mono">{euroOf(l.actual, locale)}</td>
                    <td className="ath-finance__mono">{euroOf(l.forecast, locale)}</td>
                    <td className="ath-finance__mono">{euroOf(l.eac, locale)}</td>
                    <td className="ath-finance__mono">{euroOf(l.variance, locale)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{F.totals}</th>
                  <td className="ath-finance__mono">{euroOf(data.totals.budget, locale)}</td>
                  <td className="ath-finance__mono">{euroOf(data.totals.committed, locale)}</td>
                  <td className="ath-finance__mono">{euroOf(data.totals.actual, locale)}</td>
                  <td className="ath-finance__mono">{euroOf(data.totals.forecast, locale)}</td>
                  <td className="ath-finance__mono">{euroOf(data.totals.eac, locale)}</td>
                  <td className="ath-finance__mono">{euroOf(data.totals.variance, locale)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <SCurveSection projet={projet} curve={data.curve} />
          <TimeCostSection projet={projet} state={timeCost.state} />
        </>
      )}
      {/* Modales d'écriture, rendues hors du bloc « prêt » : elles survivent au rechargement des lectures. */}
      <BudgetDialog
        open={dialog === 'budget'}
        onOpenChange={closeDialog('budget')}
        projet={projet}
        categories={categories}
        onSaved={() => {
          changed();
          notify({ message: P.budget.added });
        }}
      />
      <CommitmentDialog
        open={dialog === 'commitment'}
        onOpenChange={closeDialog('commitment')}
        projet={projet}
        categories={categories}
        onSaved={() => {
          changed();
          notify({ message: P.commitment.added });
        }}
      />
      <ActualForecastDialog
        kind="actual"
        open={dialog === 'actual'}
        onOpenChange={closeDialog('actual')}
        projet={projet}
        categories={categories}
        onSaved={() => {
          changed();
          notify({ message: P.actual.added });
        }}
      />
      <ActualForecastDialog
        kind="forecast"
        open={dialog === 'forecast'}
        onOpenChange={closeDialog('forecast')}
        projet={projet}
        categories={categories}
        onSaved={() => {
          changed();
          notify({ message: P.forecast.added });
        }}
      />
      <ImportDialog
        open={dialog === 'import'}
        onOpenChange={closeDialog('import')}
        projet={projet}
        onSaved={(report) => {
          changed();
          notify({
            message: report.alreadyImported
              ? P.importCsv.alreadyImported
              : P.importCsv.added(report.imported, report.rejected.length),
          });
        }}
      />
    </div>
  );
}

/** La section « Coût du temps passé » (`GET /v1/finance/projects/:p/time-cost`, comme le rapport Charge L52). */
function TimeCostSection({
  projet,
  state,
}: {
  projet: string;
  state: ReturnType<typeof useTimeCost>['state'];
}) {
  const t = useT();
  const locale = useLocale();
  const TC = t.finances.projet.timeCost;
  if (state.status !== 'ready') return null;
  const v = state.value;
  return (
    <section className="ath-finance__section" aria-labelledby={`ath-finance-timecost-${projet}`}>
      <h3 className="ath-finance__subtitle" id={`ath-finance-timecost-${projet}`}>
        {TC.title}
      </h3>
      <div className="ath-finance__table">
        <table>
          <caption>{TC.caption(projet)}</caption>
          <thead>
            <tr>
              <th scope="col">{TC.columns.cost}</th>
              <th scope="col">{TC.columns.minutes}</th>
              <th scope="col">{TC.columns.unpriced}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="ath-finance__mono">{euroOf(v.cost, locale)}</td>
              <td className="ath-finance__mono">{formatHM(v.minutes)}</td>
              <td className="ath-finance__mono">{formatHM(v.unpricedMinutes)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="ath-finance__empty">{TC.hint}</p>
    </section>
  );
}

/** La courbe en S du projet : réel cumulé et EAC cumulé (SVG maison, D-43), avec sa vue tableau. */
function SCurveSection({
  projet,
  curve,
}: {
  projet: string;
  curve: ReadonlyArray<{ period: string; actualCumulative: number; forecastCumulative: number }>;
}) {
  const t = useT();
  const locale = useLocale();
  const C = t.finances.projet.finances.curve;
  if (curve.length === 0) return <p className="ath-finance__empty">{C.empty}</p>;
  const g = sCurveGeometry(curve);
  return (
    <section className="ath-finance__section" aria-labelledby={`ath-finance-curve-${projet}`}>
      <h3 className="ath-finance__subtitle" id={`ath-finance-curve-${projet}`}>
        {C.title(projet)}
      </h3>
      <div className="ath-finance__chart">
        <svg
          viewBox={`0 0 ${g.width} ${g.height}`}
          className="ath-finance__svg"
          role="img"
          aria-label={C.label(projet)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = g.pad + (g.height - g.pad * 2) * ratio;
            return (
              <line
                key={ratio}
                className="ath-finance__grid"
                x1={g.pad}
                x2={g.width - g.pad}
                y1={y}
                y2={y}
              />
            );
          })}
          <text className="ath-finance__axis" x={g.pad / 2} y={g.pad} textAnchor="middle">
            {euroOf(g.max, locale)}
          </text>
          {curve.map((p, i) => (
            <g key={p.period}>
              <title>
                {C.point(
                  monthLabelOf(p.period, locale),
                  euroOf(p.actualCumulative, locale),
                  euroOf(p.forecastCumulative, locale),
                )}
              </title>
              <circle
                className="ath-finance__point-actual"
                cx={g.xOf(i)}
                cy={g.yOf(p.actualCumulative)}
                r={3}
              />
              <circle
                className="ath-finance__point-forecast"
                cx={g.xOf(i)}
                cy={g.yOf(p.forecastCumulative)}
                r={3}
              />
              <text
                className="ath-finance__axis"
                x={g.xOf(i)}
                y={g.height - g.pad / 3}
                textAnchor="middle"
              >
                {monthLabelOf(p.period, locale)}
              </text>
            </g>
          ))}
          <polyline className="ath-finance__line-actual" points={g.polylineOf('actual')} />
          <polyline className="ath-finance__line-forecast" points={g.polylineOf('forecast')} />
        </svg>
      </div>
      <ul className="ath-finance__legend" aria-label={C.legend}>
        <li className="ath-finance__legend-actual">{C.actual}</li>
        <li className="ath-finance__legend-forecast">{C.forecast}</li>
      </ul>
      <div className="ath-finance__table">
        <table>
          <caption>{C.tableCaption(projet)}</caption>
          <thead>
            <tr>
              <th scope="col">{C.columns.period}</th>
              <th scope="col">{C.columns.actual}</th>
              <th scope="col">{C.columns.forecast}</th>
            </tr>
          </thead>
          <tbody>
            {curve.map((p) => (
              <tr key={p.period}>
                <td>{monthLabelOf(p.period, locale)}</td>
                <td className="ath-finance__mono">{euroOf(p.actualCumulative, locale)}</td>
                <td className="ath-finance__mono">{euroOf(p.forecastCumulative, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// — Modales d’écriture (l’état est tenu par ProjectFinancePanel) ————————————————————————

/** Le sélecteur de catégorie commun aux deux modales. */
function CategorySelect({
  label,
  placeholder,
  categories,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  categories: ReadonlyArray<{ key: string; name: string }>;
  value: string;
  onChange: (v: string) => void;
}) {
  const options: SelectOption[] = categories.map((c) => ({
    id: c.key,
    label: `${c.name} (${c.key})`,
  }));
  return (
    <Select
      label={label}
      placeholder={placeholder}
      options={options}
      value={value}
      onChange={onChange}
    />
  );
}

/** La modale « Saisir le budget » : `POST /v1/finance/budget`. */
function BudgetDialog({
  open,
  onOpenChange,
  projet,
  categories,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projet: string;
  categories: ReadonlyArray<{ key: string; name: string }>;
  onSaved: () => void;
}) {
  const t = useT();
  const D = t.finances.projet.dialogs.budget;
  const [form, setForm] = useState({
    category: '',
    kind: 'initial',
    amount: '',
    phase: '',
    reason: '',
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (open) setForm({ category: '', kind: 'initial', amount: '', phase: '', reason: '' });
  }, [open]);
  const submit = async () => {
    const body = budgetBodyOf({ project: projet, ...form });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('POST', '/v1/finance/budget', body);
      onOpenChange(false);
      onSaved();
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
      size="sm"
      title={D.title}
      description={projet}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <CategorySelect
          label={D.category.label}
          placeholder={D.category.placeholder}
          categories={categories}
          value={form.category}
          onChange={(v) => setForm((f) => ({ ...f, category: v }))}
        />
        <Select
          label={D.kind.label}
          options={BUDGET_KINDS.map((kind) => ({ id: kind, label: D.kind[kind as BudgetKind] }))}
          value={form.kind}
          onChange={(v) => setForm((f) => ({ ...f, kind: v }))}
        />
        <TextField
          label={D.amount}
          hint={D.amountHint}
          type="number"
          value={form.amount}
          onChange={(v) => setForm((f) => ({ ...f, amount: v }))}
        />
        <TextField
          label={D.phase}
          hint={D.phaseHint}
          value={form.phase}
          maxLength={80}
          onChange={(v) => setForm((f) => ({ ...f, phase: v }))}
        />
        <TextField
          label={D.reason}
          value={form.reason}
          maxLength={500}
          onChange={(v) => setForm((f) => ({ ...f, reason: v }))}
        />
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** La modale « Ajouter un engagement » : `POST /v1/finance/commitments`. */
function CommitmentDialog({
  open,
  onOpenChange,
  projet,
  categories,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projet: string;
  categories: ReadonlyArray<{ key: string; name: string }>;
  onSaved: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const D = t.finances.projet.dialogs.commitment;
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ category: '', amount: '', reference: '', committedOn: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (open) setForm({ category: '', amount: '', reference: '', committedOn: today });
  }, [open, today]);
  const submit = async () => {
    const body = commitmentBodyOf({ project: projet, ...form });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('POST', '/v1/finance/commitments', body);
      onOpenChange(false);
      onSaved();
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
      size="sm"
      title={D.title}
      description={projet}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <CategorySelect
          label={D.category.label}
          placeholder={D.category.placeholder}
          categories={categories}
          value={form.category}
          onChange={(v) => setForm((f) => ({ ...f, category: v }))}
        />
        <TextField
          label={D.amount}
          hint={D.amountHint}
          type="number"
          value={form.amount}
          onChange={(v) => setForm((f) => ({ ...f, amount: v }))}
        />
        <TextField
          label={D.reference}
          hint={D.referenceHint}
          value={form.reference}
          maxLength={100}
          onChange={(v) => setForm((f) => ({ ...f, reference: v }))}
        />
        <DatePicker
          label={D.committedOn}
          value={form.committedOn || null}
          locale={bcp47(locale)}
          messages={D.dates}
          onChange={(v) => setForm((f) => ({ ...f, committedOn: v ?? '' }))}
        />
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * Les modales « Ajouter un réel » (`POST /v1/finance/actuals`) et « Saisir la prévision »
 * (`PUT /v1/finance/forecasts`, lot L61) : mêmes champs (catégorie, période `AAAA-MM` — mois courant par
 * défaut —, montant) ; le montant d'une prévision est positif ou nul (`ForecastInput`), celui d'un réel peut
 * être négatif (`ActualInput`, une correction).
 */
function ActualForecastDialog({
  kind,
  open,
  onOpenChange,
  projet,
  categories,
  onSaved,
}: {
  kind: 'actual' | 'forecast';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projet: string;
  categories: ReadonlyArray<{ key: string; name: string }>;
  onSaved: () => void;
}) {
  const t = useT();
  const D =
    kind === 'actual' ? t.finances.projet.dialogs.actual : t.finances.projet.dialogs.forecast;
  const monthNow = new Date().toISOString().slice(0, 7);
  const [form, setForm] = useState({ category: '', period: '', amount: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (open) setForm({ category: '', period: monthNow, amount: '' });
  }, [open, monthNow]);
  const submit = async () => {
    const body =
      kind === 'actual'
        ? actualBodyOf({ project: projet, ...form })
        : forecastBodyOf({ project: projet, ...form });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api(
        kind === 'actual' ? 'POST' : 'PUT',
        kind === 'actual' ? '/v1/finance/actuals' : '/v1/finance/forecasts',
        body,
      );
      onOpenChange(false);
      onSaved();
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
      size="sm"
      title={D.title}
      description={projet}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <CategorySelect
          label={D.category.label}
          placeholder={D.category.placeholder}
          categories={categories}
          value={form.category}
          onChange={(v) => setForm((f) => ({ ...f, category: v }))}
        />
        <TextField
          label={D.period.label}
          hint={D.period.hint}
          mono
          placeholder={D.period.placeholder}
          maxLength={7}
          value={form.period}
          onChange={(v) => setForm((f) => ({ ...f, period: v }))}
        />
        <TextField
          label={D.amount}
          hint={D.amountHint}
          type="number"
          value={form.amount}
          onChange={(v) => setForm((f) => ({ ...f, amount: v }))}
        />
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * La modale « Importer des réels (CSV) » (lot L61) : `POST /v1/finance/actuals/import` avec le nom et le
 * contenu du fichier (`ImportBody`). L'import est idempotent côté API (empreinte du fichier) ; le compte rendu
 * (`ImportReport`, lu par `parseImportReport`) est rendu dans la modale : lignes retenues, refusées avec leur
 * motif, et « déjà importé » quand l'empreinte a déjà été vue.
 */
function ImportDialog({
  open,
  onOpenChange,
  projet,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projet: string;
  onSaved: (report: ImportReport) => void;
}) {
  const t = useT();
  const D = t.finances.projet.dialogs.import;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  useEffect(() => {
    if (open) {
      setFile(null);
      setPreview(null);
      setReport(null);
      setFailure(null);
    }
  }, [open]);
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    setFile(picked);
    setReport(null);
    if (failure !== null) setFailure(null);
    if (picked) void picked.text().then((text) => setPreview(csvRowsOf(text).rows));
    else setPreview(null);
  };
  const submit = async () => {
    if (!file) {
      setFailure(D.fileRequired);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const body = importBodyOf(file.name, await file.text());
      if (body === null) {
        setFailure(D.invalid);
        return;
      }
      const parsed = parseImportReport(
        await api<unknown>('POST', '/v1/finance/actuals/import', body),
      );
      if (parsed === null) {
        setFailure(D.failed('forme illisible'));
        return;
      }
      setReport(parsed);
      onSaved(parsed);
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
      size="sm"
      title={D.title}
      description={projet}
      closeLabel={report !== null ? D.close : D.cancel}
      footer={(close) =>
        report !== null ? (
          <Button variant="primary" onPress={close}>
            {D.close}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onPress={close}>
              {D.cancel}
            </Button>
            <Button variant="primary" isPending={pending} onPress={() => void submit()}>
              {pending ? D.importing : D.confirm}
            </Button>
          </>
        )
      }
    >
      <div className="ath-form">
        <label className="ath-finance__file">
          <span>{D.file}</span>
          <input type="file" accept=".csv,text/csv" onChange={pick} />
        </label>
        <p className="ath-finance__empty">{D.fileHint}</p>
        {file !== null ? (
          <p className="ath-finance__empty">
            {file.name}
            {preview !== null ? ` — ${D.rows(preview)}` : ''}
          </p>
        ) : null}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
        {report !== null ? (
          <div className="ath-finance__import-report">
            <p className="ath-finance__empty">
              {report.alreadyImported
                ? D.report.alreadyImported
                : D.report.summary(report.rows, report.imported, report.rejected.length)}
            </p>
            {report.rejected.length > 0 ? (
              <div className="ath-finance__table">
                <table>
                  <caption>{D.reportCaption(report.fileName)}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{D.columns.line}</th>
                      <th scope="col">{D.columns.reason}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rejected.map((r) => (
                      <tr key={r.line}>
                        <td className="ath-finance__mono">{r.line}</td>
                        <td>{r.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

// — Lien vers la vue d'ensemble du projet —————————————————————————————————————————

export { ProjectLink };

function ProjectLink({ projet }: { projet: string }) {
  const t = useT();
  return (
    <ButtonLink href={`/p/${encodeURIComponent(projet)}`} variant="ghost" size="sm">
      {t.finances.projet.openProject}
    </ButtonLink>
  );
}
