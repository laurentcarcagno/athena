import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  ButtonLink,
  ErrorState,
  KeyChip,
  SectionNav,
  type SectionNavGroup,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { NotFound } from '../shell/ScreenSkeleton';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { PortfolioFormDialog, RemovePortfolioDialog } from './PortfolioDialogs';
import { MANAGE_ROLES } from './use-portfolio-admin';
import {
  PORTFOLIO_SECTIONS,
  reviewIdOf,
  sectionOf,
  type PortfolioSection,
} from './portfolio-model';
import { usePortfolio } from './use-portfolio';
import { SanteView } from './SanteView';
import { RoadmapView } from './RoadmapView';
import { GatesView } from './GatesView';
import { JalonsView } from './JalonsView';
import { RisquesView } from './RisquesView';
import { ActionsView } from './ActionsView';
import { AlertesView } from './AlertesView';
import { DecisionsView } from './DecisionsView';
import { InstantanesView } from './InstantanesView';
import { RevuesView } from './RevuesView';
import { ReviewDossierView } from './ReviewDossierView';
import { DependancesView } from './DependancesView';
import { ObjectifsView } from './ObjectifsView';
import { ScoringView } from './ScoringView';
import { ScenariosView } from './ScenariosView';
import { ValeurAcquiseView } from './ValeurAcquiseView';
import { DemandesView } from './DemandesView';
import './portfolio.css';

const enc = encodeURIComponent;

/**
 * L'écran Portefeuille (`/portefeuilles/:clé`, et ses sections `/portefeuilles/:clé/:s`, `…/roadmap`,
 * `…/revues/:id`, L53-L55, phase I, maquettes « Portefeuille » et « Planning » de `design/`) : l'en-tête du
 * portefeuille lu par `GET /v1/portfolios/:clé`, la navigation verticale des seize sections du contrat
 * (`urls.md`, « Portefeuille ») et le corps de la section courante. Livrées : la section Santé (la racine, L53 :
 * tableau de santé forcée avec note et tendance, filtres, alertes et risques majeurs, actions « Figer un instantané »
 * et « Préparer la revue » en L55), en L54 la Roadmap (phases, revues, versions, réel contre baseline), les Gates
 * (tableau de passage) et les Jalons (MTA), en L55 les Instantanés (liste, comparaison, rétention) et les Revues
 * (liste, préparation) avec le dossier de revue imprimable (`/portefeuilles/:clé/revues/:id`), en L56 les Risques
 * (matrice consolidée et registre), les Actions (suivi par projet et retards), le centre d'Alertes et les Décisions
 * (journal, enregistrement, application de l'avenant), et en L57 les Dépendances (matrice, liens, propagation d'un
 * retard en lecture), les Objectifs (flux objectifs → projets), le Scoring (modèle versionné et classement), les
 * Scénarios (évaluation en lecture seule, `?id=`) et la Valeur acquise, et en L58 les Demandes (conversion en
 * projet, refus — admin, pmo) ; le journal d'usage est livré sur la page Portefeuilles
 * (`?onglet=journal-usage`, L58). Une adresse qui n'est pas une section du contrat est une page introuvable.
 * En L79, l'en-tête porte « Modifier » et « Supprimer le portefeuille » pour admin et pmo.
 */
export function PortfolioScreen() {
  const t = useT();
  const { cle = '' } = useParams();
  const { pathname } = useLocation();
  const section = sectionOf(pathname, cle);
  const reviewId = reviewIdOf(pathname, cle);
  const { state, reload } = usePortfolio(cle);
  const summary = state.status === 'ready' ? state.value : null;
  // Tant que l'en-tête n'est pas lu (ou si le portefeuille est introuvable), le titre est celui de l'écran.
  const name = summary?.portfolio.name ?? t.shell.screens.portfolio;
  const navigate = useNavigate();
  const canManage = hasAny(useShell().roles, MANAGE_ROLES);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const A = t.portfolioAdmin;

  const groups = useMemo<SectionNavGroup[]>(
    () => [
      {
        id: 'sections',
        label: t.portfolio.navLabel,
        items: PORTFOLIO_SECTIONS.map((segment) => ({
          id: segment,
          label: t.shell.bar.portfolioSections[segment] ?? segment,
          href:
            segment === 'sante'
              ? `/portefeuilles/${enc(cle)}`
              : `/portefeuilles/${enc(cle)}/${segment}`,
        })),
      },
    ],
    [t.portfolio.navLabel, t.shell.bar.portfolioSections, cle],
  );

  // Une adresse qui n'est pas une section du contrat est une page introuvable (comme le fil d'Ariane).
  if (section === null) return <NotFound />;

  return (
    <div className="ath-page ath-portfolio">
      <h1 className="ath-page__title">{name}</h1>
      <p className="ath-page__lead">
        <KeyChip variant="boxed" size="sm">
          {cle}
        </KeyChip>
        {summary !== null && (summary.portfolio.description || summary.portfolio.owner)
          ? ` ${[summary.portfolio.description, summary.portfolio.owner].filter(Boolean).join(' · ')}`
          : null}
      </p>
      {canManage && summary !== null ? (
        <div className="ath-page__actions">
          <Button variant="secondary" size="sm" onPress={() => setEditing(true)}>
            {A.edit}
          </Button>
          <Button variant="secondary" size="sm" onPress={() => setRemoving(true)}>
            {A.removeAction}
          </Button>
          <PortfolioFormDialog
            mode="edit"
            isOpen={editing}
            onOpenChange={setEditing}
            portfolioKey={cle}
            current={{
              name: summary.portfolio.name,
              description: summary.portfolio.description,
              owner: summary.portfolio.owner,
            }}
            onDone={reload}
          />
          <RemovePortfolioDialog
            isOpen={removing}
            onOpenChange={setRemoving}
            portfolioKey={cle}
            name={summary.portfolio.name}
            projects={summary.portfolio.projects}
            onRemoved={() => navigate('/portefeuilles')}
          />
        </div>
      ) : null}
      {state.status === 'error' ? (
        <ErrorState
          title={t.portfolio.loadError.title}
          retry={{ label: t.portfolio.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      ) : state.status === 'ready' && state.value === null ? (
        <div className="ath-portfolio__body">
          <ErrorState
            title={t.portfolio.unknown.title(cle)}
            message={t.portfolio.unknown.body}
            headingLevel={2}
          />
          <div className="ath-page__actions">
            <ButtonLink href="/portefeuilles" variant="primary">
              {t.portfolio.unknown.back}
            </ButtonLink>
          </div>
        </div>
      ) : (
        <div className="ath-portfolio__layout">
          <SectionNav label={t.portfolio.navLabel} groups={groups} currentId={section} />
          <div className="ath-portfolio__body">
            {section === 'sante' ? (
              <SanteView clé={cle} />
            ) : section === 'roadmap' ? (
              <RoadmapView clé={cle} />
            ) : section === 'gates' ? (
              <GatesView clé={cle} name={name} />
            ) : section === 'jalons' ? (
              <JalonsView clé={cle} />
            ) : section === 'risques' ? (
              <RisquesView clé={cle} name={name} />
            ) : section === 'actions' ? (
              <ActionsView clé={cle} name={name} />
            ) : section === 'alertes' ? (
              <AlertesView clé={cle} />
            ) : section === 'decisions' ? (
              <DecisionsView clé={cle} name={name} />
            ) : section === 'instantanes' ? (
              <InstantanesView clé={cle} name={name} />
            ) : section === 'revues' ? (
              reviewId !== null ? (
                <ReviewDossierView clé={cle} id={reviewId} />
              ) : (
                <RevuesView clé={cle} name={name} />
              )
            ) : section === 'dependances' ? (
              <DependancesView clé={cle} name={name} />
            ) : section === 'objectifs' ? (
              <ObjectifsView clé={cle} name={name} />
            ) : section === 'scoring' ? (
              <ScoringView clé={cle} name={name} />
            ) : section === 'scenarios' ? (
              <ScenariosView clé={cle} name={name} />
            ) : section === 'valeur-acquise' ? (
              <ValeurAcquiseView clé={cle} name={name} />
            ) : section === 'demandes' ? (
              <DemandesView clé={cle} name={name} />
            ) : (
              <NotDelivered clé={cle} section={section} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Une section du contrat pas encore livrée : la note de squelette. */
function NotDelivered({ clé, section }: { clé: string; section: PortfolioSection }) {
  const t = useT();
  const label = t.shell.bar.portfolioSections[section] ?? section;
  return (
    <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-section-title">
      <h2 className="ath-portfolio__section-title" id="ath-portfolio-section-title">
        {label}
      </h2>
      <p className="ath-page__lead">{t.portfolio.notDelivered}</p>
    </section>
  );
}
