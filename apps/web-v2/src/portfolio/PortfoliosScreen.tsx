import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, ErrorState, KeyChip, Skeleton, StatePill, TabPanel, Tabs } from '@athena/ui-v2';
import { useT } from '../i18n';
import { HEALTH_TONE, withParam } from './portfolio-model';
import { usePortfolioSummaries } from './use-portfolio';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { PortfolioFormDialog } from './PortfolioDialogs';
import { MANAGE_ROLES } from './use-portfolio-admin';
import { UsageJournalView } from './UsageJournalView';
import './portfolio.css';

const enc = encodeURIComponent;

/**
 * L'écran Portefeuilles (`/portefeuilles`, L53, phase I) : deux onglets dans l'adresse (`?onglet=`) — la liste
 * des portefeuilles que la personne peut voir (`GET /v1/portfolios/summary` — un portefeuille et ses totaux :
 * santé, avancement, retards), chaque ligne menant à la page du portefeuille ; et depuis L58 le **journal
 * d'usage** (`?onglet=journal-usage`, `UsageJournalView` : `GET /v1/portfolios/usage?days=…`, réservé à admin
 * et pmo). En L79, « Créer un portefeuille » (admin, pmo) ouvre la fenêtre de création, puis la page du
 * portefeuille créé.
 */
export function PortfoliosScreen() {
  const t = useT();
  const P = t.portfolios;
  const navigate = useNavigate();
  // `useSearchParams` n'est pas importé : il tirerait dans le paquet d'entrée un chunk de react-router dont le
  // commentaire cite une adresse externe (check-dist, comme VersionsView).
  const { search, pathname } = useLocation();
  const onglet =
    new URLSearchParams(search).get('onglet') === 'journal-usage'
      ? 'journal-usage'
      : 'portefeuilles';
  // La liste n'est lue que sur son onglet (l'onglet journal d'usage ne lit que `/v1/portfolios/usage`).
  const { state, reload } = usePortfolioSummaries(onglet === 'portefeuilles');
  const canManage = hasAny(useShell().roles, MANAGE_ROLES);
  const [creating, setCreating] = useState(false);

  return (
    <div className="ath-page ath-portfolios">
      <h1 className="ath-page__title">{t.shell.screens.portfolios}</h1>
      <p className="ath-page__lead">{P.lead}</p>
      {canManage ? (
        <div className="ath-page__actions">
          <Button variant="primary" onPress={() => setCreating(true)}>
            {t.portfolioAdmin.create}
          </Button>
          <PortfolioFormDialog
            mode="create"
            isOpen={creating}
            onOpenChange={setCreating}
            taken={state.status === 'ready' ? state.value.map((s) => s.portfolio.key) : []}
            onDone={(key) => navigate(`/portefeuilles/${enc(key)}`)}
          />
        </div>
      ) : null}
      <Tabs
        label={P.tabs.label}
        items={[
          { id: 'portefeuilles', label: P.tabs.portefeuilles },
          { id: 'journal-usage', label: P.tabs.journalUsage },
        ]}
        selectedKey={onglet}
        onSelectionChange={(id) => {
          // `?jours=` n’a de sens que sur l’onglet journal : il est retiré en revenant à la liste.
          const next = withParam(search, 'onglet', id === 'journal-usage' ? 'journal-usage' : null);
          navigate(`${pathname}${id === 'journal-usage' ? next : withParam(next, 'jours', null)}`);
        }}
      >
        <TabPanel id="portefeuilles">
          {onglet === 'portefeuilles' ? <PortfoliosList state={state} reload={reload} /> : null}
        </TabPanel>
        <TabPanel id="journal-usage">
          {onglet === 'journal-usage' ? <UsageJournalView /> : null}
        </TabPanel>
      </Tabs>
    </div>
  );
}

/** L'onglet « Portefeuilles » : la liste (`GET /v1/portfolios/summary`). */
function PortfoliosList({
  state,
  reload,
}: {
  state: ReturnType<typeof usePortfolioSummaries>['state'];
  reload: () => void;
}) {
  const t = useT();
  const P = t.portfolios;
  return (
    <>
      {state.status === 'loading' ? (
        <Skeleton label={P.loading} lines={4} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={P.loadError.title}
          retry={{ label: P.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      ) : state.value.length === 0 ? (
        <p className="ath-portfolio__empty">
          {P.empty} {P.emptyHint}
        </p>
      ) : (
        <div className="ath-portfolios__table">
          <table>
            <caption>{P.table.caption}</caption>
            <thead>
              <tr>
                <th scope="col">{P.table.columns.portfolio}</th>
                <th scope="col">{P.table.columns.description}</th>
                <th scope="col">{P.table.columns.owner}</th>
                <th scope="col">{P.table.columns.projects}</th>
                <th scope="col">{P.table.columns.health}</th>
                <th scope="col">{P.table.columns.progress}</th>
              </tr>
            </thead>
            <tbody>
              {state.value.map((s) => (
                <tr key={s.portfolio.key}>
                  <td>
                    <span className="ath-portfolios__name">
                      <KeyChip variant="boxed" size="sm">
                        {s.portfolio.key}
                      </KeyChip>
                      <Link
                        className="ath-portfolios__link"
                        to={`/portefeuilles/${enc(s.portfolio.key)}`}
                      >
                        {s.portfolio.name}
                      </Link>
                    </span>
                  </td>
                  <td>{s.portfolio.description || P.table.none}</td>
                  <td>{s.portfolio.owner ?? P.table.none}</td>
                  <td className="ath-portfolios__num">{s.totals.projects}</td>
                  <td>
                    <span className="ath-portfolios__health">
                      {(
                        [
                          ['ok', s.totals.byHealth.ok],
                          ['attention', s.totals.byHealth.attention],
                          ['critical', s.totals.byHealth.critical],
                        ] as const
                      ).map(([health, count]) => (
                        <span key={health} className="ath-portfolios__health-item">
                          <StatePill state={HEALTH_TONE[health]} label={P.healthStates[health]} />
                          <span className="ath-portfolios__num">{count}</span>
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="ath-portfolios__num">{P.percent(s.totals.progress)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
