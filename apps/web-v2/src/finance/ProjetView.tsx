import { useEffect, useState } from 'react';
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
import { notify } from '../shell/toasts';
import { readableOf, useCategories, useProjectFinance, useProjects } from './use-finance';
import {
  BUDGET_KINDS,
  budgetBodyOf,
  commitmentBodyOf,
  projetOf,
  sCurveGeometry,
  withParam,
  type BudgetKind,
} from './finance-model';
import './finance.css';

/**
 * L'onglet « Projet » de l'écran Finances (`/finances?onglet=projet`, lot L60) : le projet se choisit dans
 * l'adresse (`?projet=`, liste `GET /v1/projects` — un compte `finance` seul ne la lit pas, B-04 : saisie
 * manuelle de la clé) ; ses finances (`GET /v1/finance/projects/:p`, rendu comme le rapport Charge L52 :
 * tableau par catégorie avec totaux, alertes de dépassement en pastilles nommées, courbe en S SVG maison
 * avec sa vue tableau) ; écritures comme l'API : `POST /v1/finance/budget` (« Saisir le budget ») et
 * `POST /v1/finance/commitments` (« Ajouter un engagement »), catégories alimentées par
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
            <BudgetButton projet={projet} categories={categories} onChanged={finance.reload} />
            <CommitmentButton projet={projet} categories={categories} onChanged={finance.reload} />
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
        </>
      )}
    </div>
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

// — Boutons et modales d'écriture —————————————————————————————————————————————————

/** `POST /v1/finance/budget` : saisir le budget du projet (initial, avenant ou arbitrage). */
function BudgetButton({
  projet,
  categories,
  onChanged,
}: {
  projet: string;
  categories: ReadonlyArray<{ key: string; name: string }>;
  onChanged: () => void;
}) {
  const t = useT();
  const P = t.finances.projet;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" size="sm" onPress={() => setOpen(true)}>
        {P.budget.add}
      </Button>
      <BudgetDialog
        open={open}
        onOpenChange={setOpen}
        projet={projet}
        categories={categories}
        onSaved={() => {
          onChanged();
          notify({ message: P.budget.added });
        }}
      />
    </>
  );
}

/** `POST /v1/finance/commitments` : ajouter un engagement au projet. */
function CommitmentButton({
  projet,
  categories,
  onChanged,
}: {
  projet: string;
  categories: ReadonlyArray<{ key: string; name: string }>;
  onChanged: () => void;
}) {
  const t = useT();
  const P = t.finances.projet;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="sm" onPress={() => setOpen(true)}>
        {P.commitment.add}
      </Button>
      <CommitmentDialog
        open={open}
        onOpenChange={setOpen}
        projet={projet}
        categories={categories}
        onSaved={() => {
          onChanged();
          notify({ message: P.commitment.added });
        }}
      />
    </>
  );
}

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
