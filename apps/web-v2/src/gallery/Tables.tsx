import { useMemo, useState } from 'react';
import {
  Button,
  Gauge,
  Icon,
  Kbd,
  KeyChip,
  StatePill,
  StatusPill,
  Switch,
  Table,
  type GaugeTone,
  type SemanticState,
  type TableColumn,
} from '@athena/ui-v2';
import { useLocale } from '../i18n';
import type { GalleryMessages } from './messages';

/**
 * Tableau virtualisé de `@athena/ui-v2` (lot L13a). Deux exemples, ceux des planches : la liste d'exigences du Tracker (groupes
 * repliables, pastilles de statut, titre modifiable, ligne ouverte) et le tableau du Portefeuille (ligne riche, jauge de
 * couverture). Les textes sont ceux de la galerie, jamais ceux de l'application.
 */
type Messages = GalleryMessages['components'];

/** Nombre de lignes du grand jeu : le critère du lot est un affichage en moins d'une seconde (`scripts/perf-table.mjs`). */
export const MANY_ROWS = 10_000;

type Module = 'recovery' | 'interfaces';
type Verification = 'test' | 'testAnalysis' | 'inspection' | 'analysis' | 'review';

interface Requirement {
  key: string;
  title: string;
  state: 'review' | 'validated';
  category: string;
  verification: Verification;
  links: number;
  suspect: number;
  unverified: boolean;
  module: Module;
}

type TitleKey = 't0040' | 't0042' | 't0045' | 't0047' | 't0061' | 't0063' | 't0064';
interface Seed extends Omit<Requirement, 'title'> {
  titleKey: TitleKey;
}
/** Les sept exigences de la planche Tracker, dans l'ordre. */
const SEEDS: readonly Seed[] = [
  seed('0040', 't0040', 'B', 'test', 3, 0, false, 'recovery'),
  seed('0042', 't0042', 'B', 'testAnalysis', 4, 1, false, 'recovery'),
  seed('0045', 't0045', 'A', 'inspection', 2, 0, false, 'recovery'),
  seed('0047', 't0047', 'C', 'test', 0, 0, true, 'recovery'),
  seed('0061', 't0061', 'A', 'test', 5, 0, false, 'interfaces'),
  seed('0063', 't0063', 'B', 'review', 3, 2, false, 'interfaces'),
  seed('0064', 't0064', 'C', 'analysis', 2, 0, false, 'interfaces'),
];

function seed(
  number: string,
  titleKey: TitleKey,
  category: string,
  verification: Verification,
  links: number,
  suspect: number,
  unverified: boolean,
  module: Module,
): Seed {
  return {
    key: `SAT1-REQ-${number}`,
    titleKey,
    state: 'review',
    category,
    verification,
    links,
    suspect,
    unverified,
    module,
  };
}
const VERIFICATIONS: readonly Verification[] = [
  'test',
  'testAnalysis',
  'inspection',
  'analysis',
  'review',
];
const CATEGORIES = ['A', 'B', 'C'] as const;

/** Le grand jeu : des clés qui se suivent, trois modules, des statuts et des nombres de liens qui varient, sans hasard. */
function manyRequirements(title: (n: number) => string): Requirement[] {
  return Array.from({ length: MANY_ROWS }, (_, i) => ({
    key: `SAT1-REQ-${String(i + 1).padStart(5, '0')}`,
    title: title(MANY_ROWS - i),
    state: i % 4 === 0 ? 'review' : 'validated',
    category: CATEGORIES[i % CATEGORIES.length] ?? 'A',
    verification: VERIFICATIONS[i % VERIFICATIONS.length] ?? 'test',
    links: (i * 7) % 11,
    suspect: i % 13 === 0 ? 1 : 0,
    unverified: i % 17 === 0,
    module: i % 2 === 0 ? 'recovery' : 'interfaces',
  }));
}

function RequirementsTable({ m }: { m: Messages }) {
  const t = m.tables;
  const r = t.requirements;
  const locale = useLocale();
  const seven = useMemo<Requirement[]>(
    () => SEEDS.map(({ titleKey, ...rest }) => ({ ...rest, title: r[titleKey] })),
    [r],
  );
  const [many, setMany] = useState(false);
  const [grouped, setGrouped] = useState(true);
  const [active, setActive] = useState<string | null>(SEEDS[1]?.key ?? null);
  const [titles, setTitles] = useState<Readonly<Record<string, string>>>({});
  const [edited, setEdited] = useState<{ key: string; title: string } | null>(null);
  const data = useMemo<Requirement[]>(
    () => (many ? manyRequirements(r.generated) : seven),
    [many, seven, r],
  );
  // Les titres modifiés se superposent au jeu : un tableau neuf seulement quand le jeu ou un titre change, jamais à chaque rendu.
  const listed = useMemo<Requirement[]>(
    () =>
      Object.keys(titles).length === 0
        ? data
        : data.map((x) => (titles[x.key] === undefined ? x : { ...x, title: titles[x.key]! })),
    [data, titles],
  );
  const columns = useMemo<TableColumn<Requirement>[]>(() => {
    const verificationLabel: Record<Verification, string> = {
      test: r.verifTest,
      testAnalysis: r.verifTestAnalysis,
      inspection: r.verifInspection,
      analysis: r.verifAnalysis,
      review: r.verifReview,
    };
    return [
      { id: 'key', header: r.key, accessor: (row) => row.key, width: 'lg', kind: 'key' },
      {
        id: 'title',
        header: r.title,
        accessor: (row) => row.title,
        width: 'grow',
        edit: {
          label: (row) => r.titleOf(row.key),
          validate: (value) => (value.trim() === '' ? r.titleEmpty : null),
          onCommit: (row, value) => {
            setTitles((previous) => ({ ...previous, [row.key]: value }));
            setEdited({ key: row.key, title: value });
          },
        },
      },
      {
        id: 'state',
        header: r.state,
        accessor: (row) => row.state,
        width: 'md',
        cell: (row) =>
          row.state === 'review' ? (
            <StatusPill tone="orange" label={r.review} />
          ) : (
            <StatusPill tone="green" label={r.validated} />
          ),
      },
      { id: 'category', header: r.category, accessor: (row) => row.category, width: 'xs' },
      {
        id: 'verification',
        header: r.verification,
        accessor: (row) => verificationLabel[row.verification],
        width: 'lg',
      },
      {
        id: 'links',
        header: r.links,
        accessor: (row) => row.links,
        kind: 'number',
        width: 'xl',
        cell: (row) => (
          <span className="gal__cell-inline">
            <span>{row.links}</span>
            {row.suspect > 0 ? (
              <StatePill state="suspect" label={r.suspect(row.suspect)} appearance="dot" />
            ) : null}
            {row.unverified ? (
              <StatePill state="blocking" label={r.unverified} appearance="dot" />
            ) : null}
          </span>
        ),
      },
    ];
  }, [r]);
  const moduleLabel: Record<Module, string> = {
    recovery: r.moduleRecovery,
    interfaces: r.moduleInterfaces,
  };
  const summary = useMemo(
    () => ({
      unverified: listed.filter((x) => x.unverified).length,
      suspect: listed.reduce((sum, x) => sum + x.suspect, 0),
    }),
    [listed],
  );
  const count = new Intl.NumberFormat(locale).format(listed.length);
  return (
    <div className="gal__stack gal__stack--fill">
      <div className="gal__row">
        <Button
          onPress={() => {
            setMany((on) => !on);
            setTitles({});
            setEdited(null);
          }}
        >
          {many ? t.few : t.many}
        </Button>
        <Switch isSelected={grouped} onChange={setGrouped}>
          {t.groups}
        </Switch>
      </div>
      <div className="gal__table-frame">
        <Table
          label={r.label}
          columns={columns}
          rows={listed}
          getRowId={(row) => row.key}
          getRowLabel={(row) => row.key}
          messages={t.messages}
          selectable
          activeRowId={active}
          onRowOpen={(row) => setActive(row.key)}
          {...(grouped
            ? { groupBy: { id: 'module', key: (row: Requirement) => moduleLabel[row.module] } }
            : {})}
          defaultSort={null}
          empty={t.empty}
          footer={
            <div className="gal__table-footer">
              <span>{t.summary(count, summary.unverified, summary.suspect)}</span>
              <span className="gal__table-keys">
                <Kbd>J</Kbd> <Kbd>K</Kbd> {t.move} · <Kbd>X</Kbd> {t.select} · <Kbd>F2</Kbd>{' '}
                {t.edit}
              </span>
            </div>
          }
        />
      </div>
      <p className="gal__note" aria-live="polite">
        {many ? t.manyStatus(count) : t.fewStatus} {active ? t.opened(active) : t.openedNone}{' '}
        {edited ? t.edited(edited.key, edited.title) : t.editedNone}
      </p>
    </div>
  );
}

interface Project {
  key: string;
  name: 'sat1' | 'sol1' | 'cry1' | 'bsp1' | 'sat2';
  phase: string;
  health: 'nominal' | 'watch' | 'trouble';
  was: 'nominal' | 'watch' | 'trouble' | null;
  review: string;
  coverage: number;
  majors: number;
  load: number;
}

const PROJECTS: readonly Project[] = [
  {
    key: 'SAT1',
    name: 'sat1',
    phase: 'CDR',
    health: 'watch',
    was: 'nominal',
    review: '2026-12-10',
    coverage: 87,
    majors: 2,
    load: 108,
  },
  {
    key: 'SOL1',
    name: 'sol1',
    phase: 'PDR',
    health: 'nominal',
    was: null,
    review: '2027-01-28',
    coverage: 72,
    majors: 0,
    load: 84,
  },
  {
    key: 'CRY1',
    name: 'cry1',
    phase: 'SRR',
    health: 'trouble',
    was: 'watch',
    review: '2026-12-16',
    coverage: 41,
    majors: 3,
    load: 121,
  },
  {
    key: 'BSP1',
    name: 'bsp1',
    phase: 'QR',
    health: 'nominal',
    was: 'watch',
    review: '2027-03-03',
    coverage: 94,
    majors: 0,
    load: 76,
  },
  {
    key: 'SAT2',
    name: 'sat2',
    phase: 'SRR',
    health: 'nominal',
    was: null,
    review: '2027-04-14',
    coverage: 63,
    majors: 1,
    load: 92,
  },
];

const HEALTH_STATE: Record<Project['health'], SemanticState> = {
  nominal: 'validated',
  watch: 'at-risk',
  trouble: 'blocking',
};
const HEALTH_RANK: Record<Project['health'], number> = { nominal: 0, watch: 1, trouble: 2 };

/** Couverture : au moins 85 % atteint l'objectif, au moins 60 % est à risque, en deçà c'est bloquant. */
function coverageTone(value: number): GaugeTone {
  if (value >= 85) return 'validated';
  if (value >= 60) return 'at-risk';
  return 'blocking';
}

function PortfolioTable({ m }: { m: Messages }) {
  const t = m.tables;
  const p = t.portfolio;
  const locale = useLocale();
  const [opened, setOpened] = useState<string | null>(null);
  const date = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
    [locale],
  );
  const healthLabel = {
    nominal: p.nominal,
    watch: p.watch,
    trouble: p.trouble,
  } as const;
  const toneLabel: Record<GaugeTone, string> = {
    validated: m.measures.stateOk,
    'in-progress': m.measures.stateOk,
    'at-risk': m.measures.stateRisk,
    blocking: m.measures.stateBlocking,
  };
  const columns = useMemo<TableColumn<Project>[]>(
    () => [
      {
        id: 'project',
        header: p.project,
        accessor: (row) => p[row.name],
        fullText: (row) => `${row.key} ${p[row.name]}`,
        width: 'grow',
        cell: (row) => (
          <span className="gal__cell-inline">
            <KeyChip variant="boxed" size="sm">
              {row.key}
            </KeyChip>
            <span className="gal__cell-text">{p[row.name]}</span>
          </span>
        ),
      },
      { id: 'phase', header: p.phase, accessor: (row) => row.phase, width: 'xs' },
      {
        id: 'health',
        header: p.health,
        accessor: (row) => HEALTH_RANK[row.health],
        width: 'grow',
        cell: (row) => (
          <span className="gal__cell-inline">
            <StatePill state={HEALTH_STATE[row.health]} label={healthLabel[row.health]} />
            <span className="gal__cell-trend">
              {row.was ? (
                <>
                  <Icon
                    name={
                      HEALTH_RANK[row.health] > HEALTH_RANK[row.was] ? 'arrow-down' : 'arrow-up'
                    }
                    size="sm"
                  />
                  {p.was(healthLabel[row.was])}
                </>
              ) : (
                p.stable
              )}
            </span>
          </span>
        ),
      },
      {
        id: 'review',
        header: p.review,
        accessor: (row) => row.review,
        width: 'xl',
        cell: (row) => `${row.phase} · ${date.format(new Date(row.review))}`,
      },
      {
        id: 'coverage',
        header: p.coverage,
        accessor: (row) => row.coverage,
        width: 'xl',
        cell: (row) => {
          const tone = coverageTone(row.coverage);
          return (
            <Gauge
              label={p.coverageOf(row.key)}
              value={row.coverage}
              valueText={p.percent(row.coverage)}
              size="sm"
              layout="inline"
              showLabel={false}
              state={tone}
              stateLabel={toneLabel[tone]}
            />
          );
        },
      },
      {
        id: 'risks',
        header: p.risks,
        accessor: (row) => row.majors,
        kind: 'number',
        width: 'md',
        cell: (row) => p.majors(row.majors),
      },
      {
        id: 'load',
        header: p.load,
        accessor: (row) => row.load,
        kind: 'number',
        width: 'sm',
        cell: (row) => p.percent(row.load),
      },
    ],
    // `healthLabel` et `toneLabel` ne dépendent que de `p` et `m.measures`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p, m.measures, date],
  );
  return (
    <div className="gal__stack gal__stack--fill">
      <div className="gal__table-frame gal__table-frame--rich">
        <Table
          label={p.label}
          columns={columns}
          rows={PROJECTS}
          getRowId={(row) => row.key}
          getRowLabel={(row) => p.rowLabel(row.key)}
          messages={t.portfolioMessages}
          variant="rich"
          onRowOpen={(row) => setOpened(row.key)}
          footer={<div className="gal__table-footer">{p.summary}</div>}
        />
      </div>
      <p className="gal__note" aria-live="polite">
        {opened ? t.opened(opened) : t.openedNone}
      </p>
    </div>
  );
}

export function TableDemo({ m }: { m: Messages }) {
  return (
    <div className="gal__stack gal__stack--fill">
      <RequirementsTable m={m} />
      <PortfolioTable m={m} />
    </div>
  );
}
