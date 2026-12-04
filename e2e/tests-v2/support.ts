import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, type Route } from '@playwright/test';

/** Origine de la v2 en test : celle du BFF (`WEB_ORIGIN`), le serveur de prévisualisation la sert sur le même port. */
export const ORIGIN = `http://localhost:${process.env['E2E_V2_PORT'] ?? '3000'}`;
/** Préfixe de la v2 pendant la refonte (plan, C2). */
export const BASE = '/';
/** Mode sans service (CI) : l'API est simulée dans le navigateur, les specs `live` sont ignorées. */
export const STUB = process.env['E2E_V2_MODE'] === 'stub';

/** CSP de production, lue dans `deploy/docker/headers.inc` : la seule source, celle que nginx envoie. */
export function productionCsp(): string {
  const text = readFileSync('../deploy/docker/headers.inc', 'utf8');
  const match = /add_header\s+Content-Security-Policy\s+"([^"]+)"/.exec(text);
  if (!match) throw new Error('headers.inc : la ligne Content-Security-Policy est introuvable.');
  return match[1]!;
}

/**
 * Consigne toute violation de CSP de la v2 : l'événement `securitypolicyviolation` (fenêtre de la page, hors pages d'identité) et les
 * messages de console du navigateur. Le crochet est posé avant les scripts de la page, il survit aux navigations.
 */
export async function watchCsp(page: Page): Promise<string[]> {
  const found: string[] = [];
  await page.exposeFunction('__athenaCsp', (detail: string) => found.push(detail));
  await page.addInitScript((origin) => {
    if (location.origin !== origin) return;
    document.addEventListener('securitypolicyviolation', (e) => {
      const report = (window as unknown as { __athenaCsp: (d: string) => void }).__athenaCsp;
      report(
        `${e.violatedDirective} ${e.blockedURI || 'en ligne'} (${e.sourceFile || 'page'}:${e.lineNumber})`,
      );
    });
  }, ORIGIN);
  page.on('console', (message) => {
    if (
      /Content Security Policy|Refused to (apply|load|execute|connect|frame|evaluate)/.test(
        message.text(),
      )
    )
      found.push(`console : ${message.text()}`);
  });
  return found;
}

/**
 * Erreurs de console et exceptions non rattrapées des pages de la v2. Les pages d'identité (Keycloak) ne sont pas la v2 : une erreur
 * dont la source ou la page n'est pas à l'origine de l'application est ignorée.
 */
export function watchErrors(page: Page): string[] {
  const found: string[] = [];
  page.on('console', (message) => {
    const source = message.location().url || page.url();
    // L'icône du site n'existe pas encore (le logo vient avec le lot L10) : la requête automatique du navigateur est ignorée jusque-là.
    if (source === `${ORIGIN}/favicon.ico`) return;
    if (message.type() === 'error' && source.startsWith(ORIGIN))
      found.push(`console : ${message.text()} (${source})`);
  });
  page.on('pageerror', (error) => {
    if (page.url().startsWith(ORIGIN)) found.push(`exception : ${error.message}`);
  });
  return found;
}

/** Origines jointes par le navigateur (données et blob exclus). */
export function watchOrigins(page: Page): Set<string> {
  const origins = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['data:', 'blob:', 'about:'].includes(url.protocol)) origins.add(url.origin);
  });
  return origins;
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/**
 * Simule l'API pour le mode `stub` (CI sans Keycloak) : la session, les préférences, l'apparence et ce que lit la coque.
 * Toute autre requête `/v1` est refusée en 501 et consignée dans la liste rendue : le test échoue si l'écran appelle autre chose.
 */
export async function stubApi(
  page: Page,
  options: { authenticated: boolean } = { authenticated: true },
): Promise<string[]> {
  const unexpected: string[] = [];
  const theme = themeContext();
  if (theme.set) {
    // contexte de thème de la série (L84) : posé comme pour une vraie personne, avant le premier rendu
    await page.context().addInitScript(
      ([key, value]) => {
        try {
          window.localStorage.setItem(key, value);
        } catch {
          /* stockage bloqué : le thème par défaut s'applique */
        }
      },
      [
        'athena.v2.preferences',
        JSON.stringify({ family: theme.family, mode: theme.mode, density: 'normal', locale: 'fr' }),
      ],
    );
  }
  // Playwright essaie les routes de la dernière à la première : le filet est posé en premier.
  await page.route('**/v1/**', (route) => {
    unexpected.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return json(route, { error: 'simulé' }, 501);
  });
  await page.route('**/auth/session', (route) =>
    json(
      route,
      options.authenticated
        ? {
            authenticated: true,
            csrf: 'csrf-simule',
            user: {
              id: 'u1',
              username: 'admin.dev',
              name: 'Admin Dev',
              email: null,
              roles: ['athena-admin'],
              groups: [],
            },
          }
        : { authenticated: false },
    ),
  );
  // Verrou d'édition d'un ticket (L24c) : la fiche le lit à l'ouverture ; libre par défaut (une spec qui l'essaie pose sa propre route).
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/lock$/, (route) =>
    route.request().method() === 'GET'
      ? json(route, { lock: null })
      : route.fulfill({ status: 204 }),
  );
  // Le sprint d'un ticket (L78, bloc Sprint de la fiche) : aucun par défaut (une spec qui l'essaie pose sa propre route).
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/sprint$/, (route) =>
    json(route, { sprint: null }),
  );
  await page.route('**/v1/me/preferences', (route) =>
    json(
      route,
      theme.set ? { family: theme.family, theme: theme.mode, density: 'normal', locale: 'fr' } : {},
    ),
  );
  await page.route('**/v1/appearance', (route) =>
    json(route, { defaultTheme: 'encre', allowedThemes: [] }),
  );
  // Ce que lit la coque (L17) : interrupteurs de l'organisation, favoris, modules et trackers d'un projet.
  await page.route('**/v1/features', (route) => json(route, {}));
  await page.route('**/v1/me/pins', (route) => json(route, { favorites: [], recents: [] }));
  // les visites et l’étoile « Favori » (L81) : acceptées sans corps, la liste des favoris reste vide
  await page.route('**/v1/me/pins/visit', (route) => route.fulfill({ status: 204 }));
  await page.route('**/v1/me/pins/favorite', (route) => route.fulfill({ status: 204 }));
  // les cartes des plugins (L83) : aucun plugin ne déclare de carte par défaut
  await page.route('**/v1/widgets', (route) => json(route, []));
  // la carte « À approuver » d'une disposition simulée (L37) : aucune approbation en attente par défaut
  await page.route('**/v1/me/approvals', (route) => json(route, { items: [] }));
  // la feuille de temps de Mon travail (L38) : journée de 468 min (7 h 48) par défaut
  await page.route('**/v1/ppm-settings', (route) => json(route, { workdayMinutes: 468 }));
  // La liste des projets, que le fil d'Ariane lit sur toute page de projet depuis que la vue d'ensemble est livrée (L35).
  await page.route(/\/v1\/projects(\?.*)?$/, (route) =>
    json(route, [{ key: 'ARI', name: 'Ariane' }]),
  );
  await page.route(/\/v1\/projects\/[^/]+\/modules$/, (route) =>
    json(route, { modules: ['overview', 'trackers', 'planning', 'activity', 'members'] }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/trackers$/, (route) => json(route, []));
  // Ce que lit la barre haute (L18) : notifications, flux en direct (un battement, puis la connexion se ferme et le gestionnaire la rouvre).
  await page.route(/\/v1\/me\/notifications(\?.*)?$/, (route) =>
    json(route, { unread: 0, items: [] }),
  );
  await page.route('**/v1/me/events', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: 'event: heartbeat\ndata: {}\n\n',
    }),
  );
  // Ce que lit le moteur de tableaux de bord (L35) sur `/` et `/p/:p` : disposition vide par défaut (les specs qui
  // l’exercent posent `stubDashboard` après `stubApi`, la dernière route posée gagne).
  await page.route(/\/v1\/me\/dashboard\/tabs(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') return json(route, { tabs: [{ id: '', title: null }] });
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/me\/dashboard\/catalog$/, (route) => json(route, { kinds: [] }));
  // la section Gabarits de tableau de bord de l'Administration (L40), lue sur `/admin` : liste vide par défaut
  // (les specs qui l'exercent posent `stubTemplates` après `stubApi`, la dernière route posée gagne)
  await page.route(/\/v1\/dashboard-templates(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') return json(route, { templates: [], defaults: [] });
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/me\/dashboard(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'PUT')
      return json(route, { widgets: request.postDataJSON()?.widgets ?? [], isDefault: false });
    if (request.method() === 'DELETE') return route.fulfill({ status: 204 });
    return json(route, { widgets: [], isDefault: true });
  });
  // lectures des cartes de tableau de bord (L36) : liste, graphique, activité (les specs qui les éprouvent posent leurs
  // propres routes après `stubApi` : la dernière route posée gagne)
  await page.route(/\/v1\/search\?/, (route) => json(route, { total: 0, hits: [] }));
  await page.route(/\/v1\/search\/facets\?/, (route) => {
    const url = new URL(route.request().url());
    return json(route, {
      field: url.searchParams.get('field') ?? 'status',
      total: 0,
      buckets: [],
      others: 0,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/activity(\?.*)?$/, (route) =>
    json(route, { items: [], next: null, people: [] }),
  );
  // la recherche du projet (L34 et carte « à traiter par moi » de la vue d'ensemble, L41)
  await page.route(/\/v1\/projects\/[^/]+\/search\?/, (route) =>
    json(route, { total: 0, hits: [] }),
  );
  // Ce que lit la vue d'ensemble du projet (L41) sur `/p/:p` : méta, notes de statut, KPI, avancement par tracker,
  // versions. Les specs qui l'exercent posent `stubOverview` après `stubApi` (la dernière route posée gagne).
  await page.route(/\/v1\/projects\/[^/]+\/meta$/, (route) =>
    json(route, {
      plannedStart: null,
      plannedEnd: null,
      sponsorSubject: null,
      sponsorName: null,
      description: '',
      capacityGranularity: null,
      updatedAt: null,
    }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/status-notes(\?.*)?$/, (route) => {
    if (route.request().method() === 'POST') return json(route, {}, 201);
    return json(route, []);
  });
  await page.route(/\/v1\/projects\/[^/]+\/kpis$/, (route) =>
    json(route, {
      project: {
        key: 'ARI',
        name: 'Ariane',
        createdAt: '2026-01-05T09:00:00.000Z',
        members: 18,
        managers: [],
      },
      progress: { total: 0, done: 0, inProgress: 0, todo: 0, percent: 0 },
      late: 0,
      blocked: 0,
      dueSoon: 0,
      open: 0,
      workload: [],
      velocity: { average: 0, forecast: 0, sprints: 0 },
      sprint: null,
      health: { state: 'ok', reasons: [] },
    }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/overview$/, (route) => json(route, { trackers: [] }));
  await page.route(/\/v1\/projects\/[^/]+\/roadmap$/, (route) => json(route, []));
  // Ce que lit le rapport Avancement des Rapports (L47) sur `/p/:p/rapports/avancement` : vélocité, flux cumulé,
  // répartition courante, qualité — vides par défaut (les specs qui l’exercent posent `stubReports` après `stubApi`).
  await page.route(/\/v1\/projects\/[^/]+\/velocity(\?.*)?$/, (route) =>
    json(route, { sprints: [], average: 0, forecast: 0 }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/flow(\?.*)?$/, (route) => json(route, []));
  await page.route(/\/v1\/projects\/[^/]+\/dashboard$/, (route) =>
    json(route, { byCategory: { todo: 0, in_progress: 0, done: 0 } }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/quality$/, (route) =>
    json(route, { connected: false, provider: null, measures: null }),
  );
  // Ce que lit le rapport Livraison des Rapports (L51) sur `/p/:p/rapports/livraison` : dépôts vides, pipelines
  // non configurés, DORA nul — vides par défaut (les specs qui l’exercent posent `stubLivraison` après `stubApi`).
  await page.route(/\/v1\/projects\/[^/]+\/code-repos$/, (route) => json(route, []));
  await page.route(/\/v1\/projects\/[^/]+\/pipelines$/, (route) =>
    json(route, { configured: false, successRate: null, running: false, repos: [] }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/dora(\?.*)?$/, (route) =>
    json(route, {
      windowDays: Number(new URL(route.request().url()).searchParams.get('days') ?? '30'),
      deployments: 0,
      deploymentFrequency: 0,
      leadTimeHours: null,
      changeFailureRate: null,
      mttrHours: null,
    }),
  );
  // Les noms des personnes (L86, `shell/people-names.ts`) : membres du projet et annuaire de l'organisation, vides par défaut
  // (une spec qui affiche des personnes pose ses propres routes après `stubApi`, la dernière route posée gagne).
  await page.route(/\/v1\/projects\/[^/]+\/members$/, (route) => json(route, []));
  await page.route(/\/v1\/users(\?.*)?$/, (route) => json(route, []));
  // Ce que lit le rapport Charge des Rapports (L52) sur `/p/:p/rapports/charge` : allocations vides, planifié/consommé
  // vide, finances 404 (module `ppm.finance` inactif) — vides par défaut (les specs qui l’exercent posent `stubCharge`
  // après `stubApi`, la dernière route posée gagne).
  await page.route(/\/v1\/projects\/[^/]+\/allocations$/, (route) => json(route, []));
  await page.route(/\/v1\/projects\/[^/]+\/planned-vs-consumed(\?.*)?$/, (route) =>
    json(route, { granularity: 'month', periods: [], byPerson: [] }),
  );
  await page.route(/\/v1\/finance\/projects\/[^/]+\/time-cost$/, (route) =>
    json(route, { error: 'not_found' }, 404),
  );
  // Ce que lit l'écran Finances (L60) sur `/finances` : catégories et taux vides par défaut (les specs qui
  // les exercent posent `stubFinance` après `stubApi`, la dernière route posée gagne) ; l'état « module inactif »
  // (404) de ces lectures est couvert en unitaire et en live avant amorçage.
  await page.route(/\/v1\/finance\/categories$/, (route) => json(route, []));
  await page.route(/\/v1\/finance\/rates$/, (route) => json(route, []));
  await page.route(/\/v1\/finance\/projects\/[^/]+$/, (route) =>
    json(route, { error: 'not_found' }, 404),
  );
  // Ce que lit la fiche projet imprimable (L52) sur `/p/:p/fiche` : cycle de vie et gabarit vides par défaut
  // (les specs qui l’exercent posent `stubSheet` après `stubApi`).
  await page.route(/\/v1\/projects\/[^/]+\/lifecycle$/, (route) =>
    json(route, {
      state: {
        key: 'development',
        name: 'Développement',
        category: 'active',
        position: 1,
        hidden: false,
      },
      next: [],
      history: [],
    }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/template$/, (route) =>
    json(route, {
      templateKey: null,
      version: null,
      latest: null,
      upgradable: false,
      criticality: null,
      phase: null,
      phaseCheck: null,
      phases: [],
      phaseHistory: [],
    }),
  );
  // Ce que lit la vue Gantt du planning (L44) sur `/p/:p/planning?vue=gantt` : planning vide par défaut
  // (les specs qui l'exercent posent `stubGantt` après `stubApi`, la dernière route posée gagne).
  await page.route(/\/v1\/projects\/[^/]+\/schedule\/baselines$/, (route) => json(route, []));
  await page.route(/\/v1\/projects\/[^/]+\/schedule(\?.*)?$/, (route) =>
    json(route, {
      tasks: [],
      links: [],
      projectEnd: null,
      criticalPath: [],
      moved: 0,
      baseline: null,
    }),
  );
  await page.route('**/v1/calendar', (route) =>
    json(route, { workDays: [1, 2, 3, 4, 5], holidays: [] }),
  );
  // Ce que lisent les écrans de portefeuille (L53) sur `/portefeuilles` et `/portefeuilles/:clé` : liste vide,
  // portefeuille « obs » avec tableau de santé vide, pas d'instantané précédent, aucune alerte, aucune matrice
  // de risques — vides par défaut (les specs qui les exercent posent `stubPortfolios`/`stubPortfolio` après
  // `stubApi`, la dernière route posée gagne).
  await page.route(/\/v1\/portfolios\/summary(\?.*)?$/, (route) => json(route, []));
  await page.route(/\/v1\/portfolios\/[^/]+$/, (route) =>
    json(route, {
      portfolio: { key: 'obs', name: 'Observation', description: '', owner: null, projects: 0 },
      projects: [],
      totals: {
        projects: 0,
        byHealth: { ok: 0, attention: 0, critical: 0 },
        progress: 0,
        open: 0,
        late: 0,
        blocked: 0,
      },
    }),
  );
  await page.route(/\/v1\/portfolios\/[^/]+\/health(\?.*)?$/, (route) =>
    json(route, {
      portfolio: { key: 'obs', name: 'Observation', description: '', owner: null, projects: 0 },
      rows: [],
      totals: {
        projects: 0,
        byHealth: { ok: 0, attention: 0, critical: 0 },
        gaps: 0,
        late: 0,
        blocked: 0,
        open: 0,
        progress: 0,
      },
      hiddenByState: 0,
    }),
  );
  await page.route(/\/v1\/portfolios\/[^/]+\/trend(\?.*)?$/, (route) =>
    json(route, { previous: null, series: {} }),
  );
  await page.route(/\/v1\/portfolios\/[^/]+\/alerts(\?.*)?$/, (route) =>
    json(route, { alerts: [] }),
  );
  await page.route(/\/v1\/portfolios\/[^/]+\/risks(\?.*)?$/, (route) =>
    json(route, { cells: [], top: [], total: 0 }),
  );
  // Ce que lisent les sections Roadmap, Gates et Jalons du portefeuille (L54) : roadmap vide, pas de gate,
  // pas d'historique de jalons — vides par défaut (les specs qui les exercent posent `stubRoadmap` après
  // `stubApi`, la dernière route posée gagne).
  await page.route(/\/v1\/portfolios\/[^/]+\/roadmap(\?.*)?$/, (route) =>
    json(route, {
      portfolio: { key: 'obs', name: 'Observation' },
      projects: [],
      baselines: [],
      hiddenByState: 0,
    }),
  );
  await page.route(/\/v1\/portfolios\/[^/]+\/gates(\?.*)?$/, (route) => json(route, { rows: [] }));
  await page.route(/\/v1\/portfolios\/[^/]+\/milestone-trend\/[^/]+(\?.*)?$/, (route) =>
    json(route, { series: [] }),
  );
  // Ce que lisent les sections Instantanés et Revues du portefeuille (L55) : pas d'instantané, pas de revue,
  // pas de dossier — vides par défaut (les specs qui les exercent posent `stubRevues` après `stubApi`,
  // la dernière route posée gagne). `snapshots/compare` est posé après `snapshots/:id` pour l'emporter.
  await page.route(/\/v1\/portfolios\/[^/]+\/snapshots(\?.*)?$/, (route) => json(route, []));
  // Détail et dossier vides (200, pas 404 : un 404 produirait une erreur de console comptée par `urls.spec.ts`).
  await page.route(/\/v1\/portfolios\/[^/]+\/snapshots\/[^/]+(\?.*)?$/, (route) =>
    json(route, {
      id: '00000000-0000-4000-8000-000000000000',
      kind: 'manual',
      period: null,
      label: '',
      takenAt: '2026-01-01T00:00:00.000Z',
      takenBy: '',
      projects: 0,
      lines: [],
      totals: {
        projects: 0,
        byHealth: { ok: 0, attention: 0, critical: 0 },
        late: 0,
        blocked: 0,
        open: 0,
        progress: 0,
      },
    }),
  );
  await page.route(/\/v1\/portfolios\/[^/]+\/snapshots\/compare(\?.*)?$/, (route) =>
    json(route, { from: null, to: null, changes: [] }),
  );
  await page.route(/\/v1\/portfolios\/[^/]+\/reviews(\?.*)?$/, (route) => json(route, []));
  await page.route(/\/v1\/portfolios\/[^/]+\/reviews\/[^/]+(\?.*)?$/, (route) =>
    json(route, {
      review: {
        id: '00000000-0000-4000-8000-000000000000',
        heldOn: '2026-01-01',
        state: 'draft',
        summary: '',
        snapshotId: '00000000-0000-4000-8000-000000000000',
        createdBy: '',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      portfolio: { key: 'obs', name: 'Observation' },
      snapshot: {
        id: '00000000-0000-4000-8000-000000000000',
        kind: 'manual',
        period: null,
        label: '',
        takenAt: '2026-01-01T00:00:00.000Z',
        takenBy: '',
        projects: 0,
        lines: [],
        totals: {
          projects: 0,
          byHealth: { ok: 0, attention: 0, critical: 0 },
          late: 0,
          blocked: 0,
          open: 0,
          progress: 0,
        },
      },
    }),
  );
  // Ce que lisent les sections Risques, Actions, Alertes et Décisions du portefeuille (L56) : pas de suivi
  // d'actions, pas de décision — vides par défaut (les specs qui les exercent posent `stubGouvernance` après
  // `stubApi`, la dernière route posée gagne).
  await page.route(/\/v1\/portfolios\/[^/]+\/actions(\?.*)?$/, (route) =>
    json(route, { projects: [], overdue: [] }),
  );
  await page.route(/\/v1\/portfolios\/[^/]+\/decisions(\?.*)?$/, (route) => json(route, []));
  // Ce que lisent les écrans Charge et Capacité (L59) : équipes vides, vue de capacité vide, disponibilités,
  // absences, comptes et allocations vides par défaut (les specs qui les exercent posent `stubCapacity` après
  // `stubApi`, la dernière route posée gagne).
  await page.route(/\/v1\/teams(\?.*)?$/, (route) => json(route, []));
  await page.route(/\/v1\/teams\/[^/]+\/load$/, (route) => {
    const key = new URL(route.request().url()).pathname.split('/')[3]!;
    return json(route, {
      team: { key, name: key },
      members: [],
      totals: { open: 0, late: 0, remaining: 0 },
      average: 0,
    });
  });
  await page.route(/\/v1\/teams\/[^/]+$/, (route) => {
    const key = new URL(route.request().url()).pathname.split('/')[3]!;
    return json(route, { key, name: key, description: '', members: [] });
  });
  await page.route(/\/v1\/capacity(\?.*)?$/, (route) =>
    json(route, {
      granularity: 'month',
      overloadPercent: 110,
      workdayMinutes: 468,
      periods: [],
      people: [],
      teams: [],
      bottlenecks: [],
    }),
  );
  await page.route(/\/v1\/capacity\/availability(\?.*)?$/, (route) => json(route, []));
  await page.route(/\/v1\/capacity\/absences(\?.*)?$/, (route) => json(route, []));
  await page.route(/\/v1\/users$/, (route) => json(route, []));
  await page.route(/\/v1\/projects\/[^/]+\/allocations$/, (route) => json(route, []));
  return unexpected;
}

/**
 * Ce que lit l'en-tête de la fiche ticket (L23) en plus du ticket et de son tracker : l'historique (qui, quand) et les noms de types de
 * tracker. Les deux sont facultatifs pour la fiche, mais une réponse 501 du filet de `stubApi` ferait une erreur de console.
 */
export async function stubTicketMeta(page: Page): Promise<void> {
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/history$/, (route) => json(route, []));
  await page.route(/\/v1\/tracker-types$/, (route) => json(route, []));
  // les liens et les citations de documents de la fiche (onglet Liens, bandeau « Citation suspecte ») : aucun
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/(links|doc-links)$/, (route) =>
    json(route, []),
  );
  // le code et le temps de la fiche (onglet Code, onglet Temps, blocs de la colonne des champs) : aucun
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/(code-refs|backports)$/, (route) =>
    json(route, []),
  );
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/worklog$/, (route) =>
    json(route, { rows: [] }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/code-repos$/, (route) => json(route, []));
  // la discussion de la fiche (onglet Discussion, L27) : aucun commentaire ni pièce jointe, membres et tickets citables du projet
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/comments$/, (route) =>
    json(route, []),
  );
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/attachments$/, (route) =>
    json(route, []),
  );
  await page.route(/\/v1\/projects\/[^/]+\/members$/, (route) => json(route, []));
  await page.route(/\/v1\/projects\/[^/]+\/search\?/, (route) =>
    json(route, { total: 0, hits: [] }),
  );
  // le circuit d'approbation de la fiche (onglet Approbation, L28) : aucun circuit défini par défaut
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/approval$/, (route) =>
    json(route, {
      configured: false,
      enabled: false,
      state: 'not_required',
      currentStep: null,
      steps: [],
      invalidated: null,
      canDecide: false,
    }),
  );
}

/**
 * Ce que lit la vue du tracker (L29) en plus de la coque : définition du tracker, vue d'ensemble du projet (compteurs du
 * bandeau de workflow), types de tracker, filtres enregistrés et recherche ATQL du projet. Les réponses sont modifiables
 * (`sim.hits`, `sim.filters`, `sim.def`) et les requêtes de recherche sont consignées (`sim.queries`).
 */
export async function stubTrackerView(
  page: Page,
  options: { project?: string; tracker?: string } = {},
): Promise<{
  def: Record<string, unknown>;
  hits: Record<string, unknown>[];
  filters: Record<string, unknown>[];
  queries: string[];
  writes: { method: string; url: string; body: unknown }[];
}> {
  const project = options.project ?? 'ARI';
  const tracker = options.tracker ?? 'SRS';
  const sim = {
    def: {
      key: tracker,
      name: 'Exigences logicielles',
      typeKey: 'bug',
      fields: [
        {
          id: '1',
          key: 'title',
          label: 'Titre',
          type: 'text',
          config: {},
          required: true,
          semanticRole: 'title',
        },
        {
          id: '2',
          key: 'severity',
          label: 'Sévérité',
          type: 'select',
          config: { options: ['mineure', 'majeure'] },
          required: false,
          semanticRole: null,
        },
        {
          id: '3',
          key: 'assignee',
          label: 'Responsable',
          type: 'user',
          config: {},
          required: false,
          semanticRole: 'assignee',
        },
      ],
      statuses: [
        { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
        { id: 's2', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' },
      ],
      transitions: [
        { id: 't1', name: 'Mettre en revue', fromStatusId: 's1', toStatusId: 's2' },
        { id: 't2', name: 'Reprendre', fromStatusId: 's2', toStatusId: 's1' },
      ],
    } as Record<string, unknown>,
    hits: [
      {
        key: `${project}-${tracker}-0042`,
        project,
        tracker,
        title: 'Délai de reprise après reset watchdog',
        status: 'review',
        statusName: 'En revue',
        statusColor: 'yellow',
        category: 'doing',
        values: { title: 'Délai de reprise après reset watchdog', severity: 'majeure' },
        version: 4,
        updatedAt: '2026-11-24T10:00:00.000Z',
      },
      {
        key: `${project}-${tracker}-0040`,
        project,
        tracker,
        title: 'Passage en mode survie sur perte de pointage',
        status: 'open',
        statusName: 'Ouvert',
        statusColor: 'blue',
        category: 'todo',
        values: { title: 'Passage en mode survie sur perte de pointage', severity: 'mineure' },
        version: 1,
        updatedAt: '2026-11-23T10:00:00.000Z',
      },
    ] as Record<string, unknown>[],
    filters: [] as Record<string, unknown>[],
    queries: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  const base = `/v1/projects/${project}`;
  // posées après `stubApi` : la dernière route posée gagne
  await page.route(new RegExp(`^${ORIGIN}${base}/trackers$`), (route) =>
    json(route, [
      {
        key: tracker,
        name: 'Exigences logicielles',
        description: null,
        typeKey: 'bug',
        artifacts: sim.hits.length,
        category: 'development',
      },
    ]),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/trackers/${tracker}$`), (route) =>
    json(route, sim.def),
  );
  await page.route(/\/v1\/projects\/[^/]+\/overview$/, (route) =>
    json(route, {
      trackers: [
        {
          key: tracker,
          name: 'Exigences logicielles',
          typeKey: 'bug',
          category: 'development',
          artifacts: sim.hits.length,
          mine: 0,
          lastActivity: null,
          statuses: [
            { key: 'open', name: 'Ouvert', category: 'todo', color: 'blue', count: 1 },
            { key: 'review', name: 'En revue', category: 'doing', color: 'yellow', count: 1 },
          ],
        },
      ],
    }),
  );
  await page.route('**/v1/tracker-types', (route) =>
    json(route, [
      {
        key: 'bug',
        name: 'Anomalie',
        description: '',
        category: 'development',
        defaultViews: ['tableau', 'board'],
        baseFields: [],
        builtin: true,
        modified: false,
      },
    ]),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/filters`), (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      sim.writes.push({ method: 'POST', url: request.url(), body });
      const created = {
        id: `f${sim.filters.length + 1}`,
        view: 'tableau',
        columns: null,
        isDefault: false,
        owner: 'u1',
        trackerKey: tracker,
        ...body,
      };
      sim.filters.push(created);
      return json(route, created);
    }
    if (request.method() === 'DELETE') {
      sim.writes.push({ method: 'DELETE', url: request.url(), body: null });
      return route.fulfill({ status: 204 });
    }
    if (request.method() === 'PATCH') {
      // vue par défaut du tracker (L85) : une seule par tracker, l'ancienne perd ce rang
      const body = request.postDataJSON() as { isDefault: boolean };
      sim.writes.push({ method: 'PATCH', url: request.url(), body });
      const id = decodeURIComponent(new URL(request.url()).pathname.split('/').pop() ?? '');
      for (const filter of sim.filters)
        filter['isDefault'] =
          filter['id'] === id ? body.isDefault : body.isDefault ? false : filter['isDefault'];
      return route.fulfill({ status: 204 });
    }
    return json(route, sim.filters);
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/search\\?`), (route) => {
    const url = new URL(route.request().url());
    sim.queries.push(url.searchParams.get('q') ?? '');
    return json(route, { total: sim.hits.length, totalCapped: false, hits: sim.hits });
  });
  // — création contextuelle (L30) : POST …/trackers/:t/artifacts —
  await page.route(new RegExp(`^${ORIGIN}${base}/trackers/${tracker}/artifacts$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    const body = route.request().postDataJSON() as { values?: Record<string, unknown> };
    sim.writes.push({ method: 'POST', url: route.request().url(), body });
    const key = `${project}-${tracker}-0100`;
    return json(route, {
      id: `a-${key}`,
      key,
      trackerKey: tracker,
      status: 'open',
      version: 1,
      values: body.values ?? {},
    });
  });
  // — actions de masse (L30) —
  await page.route(new RegExp(`^${ORIGIN}${base}/members$`), (route) =>
    json(route, [
      { subject: 'u1', displayName: 'Admin Dev', username: 'admin.dev' },
      { subject: 'u2', displayName: 'Bob', username: 'bob.dev' },
    ]),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/link-types$`), (route) =>
    json(route, [{ key: 'blocks', outwardLabel: 'bloque', inwardLabel: 'est bloqué par' }]),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/sprints$`), (route) =>
    json(route, [
      { id: 'sp1', name: 'Sprint 14', state: 'active' },
      { id: 'sp2', name: 'Sprint 15', state: 'planned' },
    ]),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/artifacts/[^/]+/sprint$`), (route) =>
    json(route, { sprint: null }),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/artifacts/[^/]+$`), (route) => {
    const request = route.request();
    const key = decodeURIComponent(new URL(request.url()).pathname.split('/').pop() ?? '');
    const hit = sim.hits.find((h) => h.key === key);
    if (request.method() === 'GET')
      return json(route, {
        id: `a-${key}`,
        key,
        trackerKey: tracker,
        status: (hit?.status as string) ?? 'open',
        version: (hit?.version as number) ?? 1,
        values: (hit?.values as Record<string, unknown>) ?? {},
      });
    if (request.method() === 'PATCH') {
      const body = request.postDataJSON() as { values?: Record<string, unknown>; version?: number };
      sim.writes.push({ method: 'PATCH', url: request.url(), body });
      return json(route, {
        id: `a-${key}`,
        key,
        trackerKey: tracker,
        status: (hit?.status as string) ?? 'open',
        version: ((hit?.version as number) ?? 1) + 1,
        values: { ...((hit?.values as Record<string, unknown>) ?? {}), ...(body.values ?? {}) },
      });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/artifacts/[^/]+/transitions$`), (route) => {
    const body = route.request().postDataJSON() as { name?: string; version?: number };
    sim.writes.push({ method: 'POST', url: route.request().url(), body });
    return json(route, {
      id: 'x',
      key: `${project}-${tracker}-0040`,
      trackerKey: tracker,
      status: 'review',
      version: 2,
      values: {},
    });
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/artifacts/[^/]+/links$`), (route) => {
    const body = route.request().postDataJSON() as { to?: string; type?: string };
    sim.writes.push({ method: 'POST', url: route.request().url(), body });
    return json(route, { id: `link-${sim.writes.length}` });
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/links/[^/]+$`), (route) => {
    sim.writes.push({ method: route.request().method(), url: route.request().url(), body: null });
    return route.fulfill({ status: 204 });
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/sprints/[^/]+/items$`), (route) => {
    const body = route.request().postDataJSON() as { artifact?: string };
    sim.writes.push({ method: route.request().method(), url: route.request().url(), body });
    return route.fulfill({ status: 204 });
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/sprints/[^/]+/items/[^/]+$`), (route) => {
    sim.writes.push({ method: route.request().method(), url: route.request().url(), body: null });
    return route.fulfill({ status: 204 });
  });
  return sim;
}

/**
 * Ce que lit l'écran Board (L31) en plus de la coque : la liste des boards du projet (`GET …/boards`), la vue d'un
 * board (`GET …/boards/:board`), la définition de ses trackers et le déplacement d'une carte (`POST …/move`).
 * La vue simulée a deux colonnes (« Ouvert » avec une limite WIP de 1, « Fini ») et deux cartes enrichies.
 * Les écritures sont consignées (`sim.writes`) et le nombre de lectures de la vue est compté (`sim.reads`).
 */
export async function stubBoard(
  page: Page,
  options: { project?: string; board?: string } = {},
): Promise<{
  reads: number;
  writes: { method: string; url: string; body: unknown }[];
  board: Record<string, unknown>;
  setBoard: (next: Record<string, unknown>) => void;
}> {
  const project = options.project ?? 'ARI';
  const board = options.board ?? 'kanban';
  const base = `/v1/projects/${project}`;
  const sim = {
    reads: 0,
    writes: [] as { method: string; url: string; body: unknown }[],
    board: {
      key: board,
      name: 'Sprint 14',
      unmapped: 0,
      trackers: ['SRS'],
      columns: [
        {
          name: 'Ouvert',
          statuses: ['open'],
          color: 'blue',
          wipLimit: 1,
          count: 1,
          overLimit: false,
          creatable: true,
          cards: [
            {
              key: `${project}-SRS-0040`,
              tracker: 'SRS',
              trackerName: 'Exigences logicielles',
              title: 'Passage en mode survie sur perte de pointage',
              status: 'open',
              statusName: 'Ouvert',
              statusColor: 'blue',
              assignee: 'u1',
              assigneeName: 'Admin Dev',
              version: 1,
              estimate: '3',
              estimateLabel: 'Points',
              blocked: false,
              blockedBy: null,
              suspect: true,
              mr: { ref: '412', state: 'opened', pipeline: 'success' },
              branch: null,
            },
          ],
        },
        {
          name: 'Fini',
          statuses: ['done'],
          color: 'green',
          wipLimit: null,
          count: 1,
          overLimit: false,
          creatable: false,
          cards: [
            {
              key: `${project}-SRS-0042`,
              tracker: 'SRS',
              trackerName: 'Exigences logicielles',
              title: 'Délai de reprise après reset watchdog',
              status: 'done',
              statusName: 'Fini',
              statusColor: 'green',
              assignee: null,
              assigneeName: null,
              version: 4,
              blocked: true,
              blockedBy: `${project}-SRS-0040`,
              suspect: false,
              mr: null,
              branch: { ref: 'develop', pipeline: 'failed' },
            },
          ],
        },
      ],
    } as Record<string, unknown>,
    setBoard(next: Record<string, unknown>) {
      sim.board = next;
    },
  };
  await page.route(new RegExp(`^${ORIGIN}${base}/boards$`), (route) =>
    json(route, [{ key: board, name: 'Sprint 14', trackerKeys: ['SRS'] }]),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/boards/[^/]+$`), (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      sim.reads++;
      const key = decodeURIComponent(new URL(request.url()).pathname.split('/').pop() ?? '');
      if (key === 'inconnu') return json(route, { error: 'introuvable' }, 404);
      return json(route, { ...sim.board, key });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/boards/[^/]+/cards/[^/]+/move$`), (route) => {
    const body = route.request().postDataJSON() as { column?: string; version?: number };
    sim.writes.push({ method: 'POST', url: route.request().url(), body });
    if (body.column === 'Fini' && body.version === 99)
      return json(route, { message: 'Limite WIP atteinte pour « Fini » (1).' }, 409);
    return json(route, {
      id: 'a1',
      key: 'x',
      trackerKey: 'SRS',
      status: 'done',
      version: 5,
      values: {},
    });
  });
  // la définition du tracker du board (barre de masse, L30)
  await page.route(new RegExp(`^${ORIGIN}${base}/trackers/SRS$`), (route) =>
    json(route, {
      key: 'SRS',
      name: 'Exigences logicielles',
      typeKey: 'bug',
      fields: [
        {
          id: '1',
          key: 'title',
          label: 'Titre',
          type: 'text',
          config: {},
          required: true,
          semanticRole: 'title',
        },
        {
          id: '3',
          key: 'assignee',
          label: 'Responsable',
          type: 'user',
          config: {},
          required: false,
          semanticRole: 'assignee',
        },
      ],
      statuses: [
        { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
        { id: 's2', key: 'done', name: 'Fini', category: 'done', color: 'green' },
      ],
      transitions: [{ id: 't1', name: 'Terminer', fromStatusId: 's1', toStatusId: 's2' }],
    }),
  );
  return sim;
}

/**
 * Ce que lit la vue Arbre du tracker (L32) en plus de la vue du tracker (`stubTrackerView`, dont le type passe à
 * « requirement » pour que la vue arbre soit proposée) : les niveaux de l'arbre (`GET …/trackers/:t/tree[?parent=…]`),
 * les types de lien (avec « refines » hiérarchique), les liens d'un ticket et la recherche globale de la fenêtre
 * « Rattacher à… ». Les liens hiérarchiques simulés dirigent les niveaux lus : un ticket sans parent dans le tracker
 * est une racine ; un `POST …/links` qui créerait un cycle répond 409 comme le serveur. Les écritures
 * (`POST …/links`, `DELETE …/links/:id`) sont consignées (`sim.writes`) et mettent à jour les niveaux relus ensuite.
 */
export async function stubTree(
  page: Page,
  options: { project?: string; tracker?: string } = {},
): Promise<{
  def: Record<string, unknown>;
  hits: Record<string, unknown>[];
  filters: Record<string, unknown>[];
  queries: string[];
  writes: { method: string; url: string; body: unknown }[];
  treeReads: string[];
}> {
  const project = options.project ?? 'ARI';
  const tracker = options.tracker ?? 'SRS';
  const sim = await stubTrackerView(page, { project, tracker });
  sim.def.typeKey = 'requirement';
  const base = `/v1/projects/${project}`;
  const K = (n: number) => `${project}-${tracker}-${String(n).padStart(4, '0')}`;
  const nodes: Record<string, Record<string, unknown>> = {
    [K(1)]: {
      key: K(1),
      title: 'Système de bord',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'blue',
      category: 'todo',
      suspect: false,
    },
    [K(2)]: {
      key: K(2),
      title: 'Segment sol',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'blue',
      category: 'todo',
      suspect: false,
    },
    [K(3)]: {
      key: K(3),
      title: 'Reprise après watchdog',
      status: 'review',
      statusName: 'En revue',
      statusColor: 'yellow',
      category: 'doing',
      suspect: false,
    },
    [K(4)]: {
      key: K(4),
      title: 'Télémesure CCSDS',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'blue',
      category: 'todo',
      suspect: true,
    },
  };
  // liens hiérarchiques simulés : de l'enfant vers le parent (K(3) et K(4) sont sous K(1))
  const links: { id: string; from: string; to: string }[] = [
    { id: 'l1', from: K(3), to: K(1) },
    { id: 'l0', from: K(4), to: K(1) },
  ];
  const simTree = {
    ...sim,
    treeReads: [] as string[],
  };
  const childrenOf = (parent: string | null): string[] =>
    Object.keys(nodes)
      .filter((key) =>
        parent === null
          ? !links.some((l) => l.from === key)
          : links.some((l) => l.from === key && l.to === parent),
      )
      .sort((a, b) => Number(a.split('-').pop()) - Number(b.split('-').pop()));
  const itemOf = (key: string) => ({ ...nodes[key], childCount: childrenOf(key).length });
  const reaches = (from: string, to: string): boolean =>
    links.some((l) => l.from === from && l.to === to) ||
    links.some((l) => l.from === from && reaches(l.to, to));
  // le type « requirement » propose la vue arbre
  await page.route('**/v1/tracker-types', (route) =>
    json(route, [
      {
        key: 'requirement',
        name: 'Exigence',
        description: '',
        category: 'engineering',
        defaultViews: ['tableau', 'arbre', 'matrice', 'document'],
        baseFields: [],
        builtin: true,
        modified: false,
      },
    ]),
  );
  // les niveaux de l'arbre, un par appel
  await page.route(new RegExp(`^${ORIGIN}${base}/trackers/${tracker}/tree(?:\\?.*)?$`), (route) => {
    simTree.treeReads.push(route.request().url());
    const parent = new URL(route.request().url()).searchParams.get('parent');
    const keys = childrenOf(parent);
    return json(route, { total: keys.length, items: keys.map(itemOf) });
  });
  // types de lien : « refines » hiérarchique
  await page.route(new RegExp(`^${ORIGIN}${base}/link-types$`), (route) =>
    json(route, [
      {
        key: 'blocks',
        outwardLabel: 'bloque',
        inwardLabel: 'est bloqué par',
        hierarchical: false,
        ordered: false,
        scope: 'organization',
      },
      {
        key: 'refines',
        outwardLabel: 'raffine',
        inwardLabel: 'est raffiné par',
        hierarchical: true,
        ordered: false,
        scope: 'organization',
      },
    ]),
  );
  // liens d'un ticket : lecture, création (409 si cycle), et suppression par id
  await page.route(new RegExp(`^${ORIGIN}${base}/artifacts/[^/]+/links$`), (route) => {
    const request = route.request();
    const key = decodeURIComponent(
      new URL(request.url()).pathname.split('/').slice(-2, -1)[0] ?? '',
    );
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as { to?: string; type?: string };
      sim.writes.push({ method: 'POST', url: request.url(), body });
      if (body.to && reaches(body.to, key))
        return json(
          route,
          {
            statusCode: 409,
            message: 'Ce lien créerait un cycle dans la hiérarchie.',
            details: [],
          },
          409,
        );
      const id = `l${links.length + 1}`;
      links.push({ id, from: key, to: body.to ?? '' });
      return json(route, { id });
    }
    return json(
      route,
      links
        .filter((l) => l.from === key || l.to === key)
        .map((l) => ({
          id: l.id,
          type: 'refines',
          direction: l.from === key ? 'outward' : 'inward',
          label: l.from === key ? 'raffine' : 'est raffiné par',
          other: l.from === key ? l.to : l.from,
          suspect: false,
          hierarchical: true,
          propagatesSuspect: true,
          ordered: false,
          lagDays: 0,
        })),
    );
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/links/[^/]+$`), (route) => {
    sim.writes.push({ method: route.request().method(), url: route.request().url(), body: null });
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '');
    const at = links.findIndex((l) => l.id === id);
    if (at >= 0) links.splice(at, 1);
    return route.fulfill({ status: 204 });
  });
  // recherche globale de la fenêtre « Rattacher à… » : les tickets du tracker
  await page.route(/\/v1\/search\?/, (route) =>
    json(route, {
      total: Object.keys(nodes).length,
      totalCapped: false,
      hits: Object.values(nodes).map((n) => ({ ...n, project, tracker })),
    }),
  );
  return simTree;
}

/**
 * Ce que lit l'écran Documents (L33) en plus de la coque : le module `documents` du projet, la liste des documents
 * (`GET …/docs`), l'arbre d'un document (`GET …/docs/:doc/tree`), la recherche (`GET …/docs/search?q=&doc=`), le détail
 * d'un nœud et ses citations (`GET …/docs/nodes/:uid[?source=]`), la couverture par source (`GET …/docs/:source/coverage`),
 * les trackers du projet (sélecteur de couverture) et les écritures d'administration (`POST …/docs/:source/sync` et
 * `…/writeback`), consignées dans `sim.writes`.
 */
export async function stubDocs(
  page: Page,
  options: { project?: string } = {},
): Promise<{
  writes: { method: string; url: string; body: unknown }[];
  searches: string[];
  treeReads: number;
}> {
  const project = options.project ?? 'ARI';
  const base = `/v1/projects/${project}`;
  const sim = {
    writes: [] as { method: string; url: string; body: unknown }[],
    searches: [] as string[],
    treeReads: 0,
  };
  // le module documents est actif (la coque n'accepte l'adresse que si le module est là)
  await page.route(new RegExp(`^${ORIGIN}${base}/modules$`), (route) =>
    json(route, {
      modules: ['overview', 'trackers', 'planning', 'documents', 'activity', 'members'],
    }),
  );
  // les trackers du projet, pour le sélecteur de couverture
  await page.route(new RegExp(`^${ORIGIN}${base}/trackers$`), (route) =>
    json(route, [
      {
        key: 'REQ',
        name: 'Exigences',
        description: null,
        typeKey: 'requirement',
        artifacts: 7,
        category: 'engineering',
      },
      {
        key: 'BUG',
        name: 'Bugs',
        description: null,
        typeKey: 'bug',
        artifacts: 3,
        category: 'development',
      },
    ]),
  );
  const docs = [
    {
      id: 'urd.docs-urd',
      source: 'urd',
      path: 'docs/urd.sdoc',
      title: 'Exigences utilisateur',
      nodes: 4,
      requirements: 2,
      sourceUrl: 'https://gitlab.example/urd/-/blob/main/docs/urd.sdoc',
      gitSha: 'a1b2c3d4e5f6a7b8',
      indexedAt: '2026-11-06T10:00:00.000Z',
    },
    {
      id: 'srs.docs-srs',
      source: 'srs',
      path: 'docs/srs.sdoc',
      title: 'Exigences logicielles',
      nodes: 3,
      requirements: 3,
      sourceUrl: null,
      gitSha: null,
      indexedAt: '2026-11-07T10:00:00.000Z',
    },
  ];
  const tree = {
    document: docs[0],
    truncated: false,
    nodes: [
      {
        uid: null,
        type: 'SECTION',
        title: 'Connexion',
        statement: '',
        status: '',
        depth: 0,
        parentUid: null,
        position: 0,
        citations: 0,
      },
      {
        uid: 'URD-1',
        type: 'REQUIREMENT',
        title: 'Authentification',
        statement: 'L’utilisateur doit pouvoir se connecter.',
        status: 'validé',
        depth: 1,
        parentUid: '~urd.docs-urd:0',
        position: 1,
        citations: 2,
      },
      {
        uid: 'URD-2',
        type: 'REQUIREMENT',
        title: 'Journalisation',
        statement: 'Chaque connexion est journalisée.',
        status: '',
        depth: 1,
        parentUid: '~urd.docs-urd:0',
        position: 2,
        citations: 0,
      },
      {
        uid: null,
        type: 'TEXT',
        statement: 'Un texte introductif.',
        status: '',
        depth: 1,
        parentUid: '~urd.docs-urd:0',
        position: 3,
        citations: 0,
      },
    ],
  };
  // posées après `stubApi` : la dernière route posée gagne
  await page.route(new RegExp(`^${ORIGIN}${base}/docs$`), (route) => json(route, docs));
  await page.route(new RegExp(`^${ORIGIN}${base}/docs/[^/]+/tree$`), (route) => {
    sim.treeReads++;
    return json(route, tree);
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/docs/[^/]+/coverage(?:\\?.*)?$`), (route) => {
    const source = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[5] ?? '');
    return json(
      route,
      source === 'urd'
        ? {
            requirementsWithoutArtifact: ['URD-2'],
            artifactsWithoutRequirement: ['ARI-BUG-0001'],
            covered: 1,
            total: 2,
          }
        : {
            requirementsWithoutArtifact: [],
            artifactsWithoutRequirement: [],
            covered: 3,
            total: 3,
          },
    );
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/docs/[^/]+/(sync|writeback)$`), (route) => {
    const request = route.request();
    const body = request.postDataJSON() as unknown;
    sim.writes.push({ method: request.method(), url: request.url(), body });
    if (request.url().endsWith('/sync'))
      return json(route, {
        nodes: 4,
        linksCreated: 0,
        linksSuspected: 0,
        written: 4,
        removed: 0,
        files: 1,
        sha: 'a1b2c3d4e5f6a7b8',
      });
    return json(route, {
      files: 1,
      updatedNodes: 2,
      mergeRequest: { iid: 7, webUrl: 'https://gitlab.example/mr/7' },
    });
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/docs/search`), (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') ?? '';
    sim.searches.push(
      `${q}${url.searchParams.get('doc') ? ` (doc=${url.searchParams.get('doc')})` : ''}`,
    );
    if (q === 'URD-1')
      return json(route, [
        {
          uid: 'URD-1',
          docId: 'urd.docs-urd',
          document: 'Exigences utilisateur',
          type: 'REQUIREMENT',
          title: 'Authentification',
          snippet: 'L’utilisateur doit pouvoir se connecter.',
          match: 'uid',
        },
      ]);
    return json(route, []);
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/docs/nodes/[^/]+/citations(?:\\?.*)?$`), (route) =>
    json(route, [
      {
        key: 'ARI-BUG-0001',
        tracker: 'BUG',
        title: 'Crash au démarrage',
        status: 'Ouvert',
        category: 'todo',
        suspect: false,
        origin: 'athena',
      },
      {
        key: 'ARI-REQ-0007',
        tracker: 'REQ',
        title: 'Trace horodatée',
        status: 'Fini',
        category: 'done',
        suspect: true,
        origin: 'document',
      },
    ]),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/docs/nodes/[^/]+(?:\\?.*)?$`), (route) => {
    const uid = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '');
    const node = tree.nodes.find((n) => n.uid === uid);
    if (!node) return json(route, { message: `Nœud documentaire ${uid} introuvable.` }, 404);
    return json(route, {
      ...node,
      source: 'urd',
      docId: 'urd.docs-urd',
      document: 'Exigences utilisateur',
      sourceUrl: 'https://gitlab.example/urd/-/blob/main/docs/urd.sdoc',
      parents: ['~urd.docs-urd:0'],
    });
  });
  return sim;
}

/**
 * Ce que lit l'écran Recherche (L34) en plus de la coque : la recherche globale (`GET /v1/search`), les facettes
 * (`GET /v1/search/facets`), les recherches enregistrées (`/v1/searches`, état simulé), la liste des projets et, dans un
 * projet, ses trackers et leurs définitions (périmètre de l'auto-complétion ATQL). Les requêtes de recherche sont consignées
 * (`sim.queries`), les écritures de recherches enregistrées dans `sim.writes`.
 */
export async function stubSearch(
  page: Page,
  options: { project?: string } = {},
): Promise<{
  queries: string[];
  urls: string[];
  facetCalls: string[];
  writes: { method: string; url: string; body: unknown }[];
  saved: Record<string, unknown>[];
}> {
  const project = options.project ?? 'ARI';
  const sim = {
    queries: [] as string[],
    urls: [] as string[],
    facetCalls: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
    saved: [
      {
        id: 's1',
        name: 'Mes ouverts',
        query: 'status = "open" ORDER BY updated desc',
        projects: ['ARI'],
      },
    ] as Record<string, unknown>[],
  };
  const hits = [
    {
      key: `${project}-BUG-0001`,
      project,
      tracker: 'BUG',
      title: 'Crash au démarrage',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'blue',
      category: 'todo',
      values: { title: 'Crash au démarrage' },
      version: 3,
      updatedAt: '2026-11-24T10:00:00.000Z',
    },
    {
      key: 'NOVA-TSK-0007',
      project: 'NOVA',
      tracker: 'TSK',
      title: 'Reprise après watchdog',
      status: 'review',
      statusName: 'En revue',
      statusColor: 'yellow',
      category: 'doing',
      values: { title: 'Reprise après watchdog' },
      version: 1,
      updatedAt: '2026-11-23T10:00:00.000Z',
    },
  ];
  await page.route(/\/v1\/search\?/, (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') ?? '';
    sim.queries.push(q);
    sim.urls.push(url.search);
    if (/=$|zzz/.test(q))
      return json(
        route,
        { statusCode: 422, message: 'Valeur attendue (position 8)', details: [] },
        422,
      );
    return json(route, { total: hits.length, totalCapped: false, hits });
  });
  await page.route(/\/v1\/search\/facets\?/, (route) => {
    const url = new URL(route.request().url());
    sim.facetCalls.push(url.search);
    return json(route, {
      field: url.searchParams.get('field') ?? 'status',
      total: 12,
      buckets: [
        { value: 'open', label: 'Ouvert', count: 7 },
        { value: 'review', label: 'En revue', count: 5 },
      ],
      others: 0,
    });
  });
  await page.route(new RegExp(`^${ORIGIN}/v1/searches$`), (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      sim.writes.push({ method: 'POST', url: request.url(), body });
      const created = { id: `s${sim.saved.length + 1}`, ...body };
      sim.saved.push(created);
      return json(route, created, 201);
    }
    return json(route, sim.saved);
  });
  await page.route(new RegExp(`^${ORIGIN}/v1/searches/[^/]+$`), (route) => {
    const request = route.request();
    sim.writes.push({ method: request.method(), url: request.url(), body: null });
    if (request.method() === 'DELETE') {
      const id = decodeURIComponent(new URL(request.url()).pathname.split('/').pop() ?? '');
      const at = sim.saved.findIndex((s) => s.id === id);
      if (at >= 0) sim.saved.splice(at, 1);
      return route.fulfill({ status: 204 });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`^${ORIGIN}/v1/projects$`), (route) =>
    json(route, [
      { key: project, name: 'Ariane' },
      { key: 'NOVA', name: 'Nova' },
    ]),
  );
  // recherche du projet (Core_search) et périmètre de l'auto-complétion
  const base = `/v1/projects/${project}`;
  await page.route(new RegExp(`^${ORIGIN}${base}/search\\?`), (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') ?? '';
    sim.queries.push(`[${project}] ${q}`);
    sim.urls.push(url.search);
    if (/=$|zzz/.test(q))
      return json(
        route,
        { statusCode: 422, message: 'Valeur attendue (position 8)', details: [] },
        422,
      );
    return json(route, { total: hits.length, totalCapped: false, hits });
  });
  await page.route(new RegExp(`^${ORIGIN}${base}/trackers$`), (route) =>
    json(route, [{ key: 'BUG', name: 'Bugs', typeKey: 'bug', category: 'development' }]),
  );
  await page.route(new RegExp(`^${ORIGIN}${base}/trackers/BUG$`), (route) =>
    json(route, {
      key: 'BUG',
      name: 'Bugs',
      typeKey: 'bug',
      fields: [
        {
          id: '1',
          key: 'title',
          label: 'Titre',
          type: 'text',
          config: {},
          required: true,
          semanticRole: 'title',
        },
        {
          id: '2',
          key: 'severity',
          label: 'Sévérité',
          type: 'select',
          config: { options: ['mineure', 'majeure'] },
          required: false,
          semanticRole: null,
        },
      ],
      statuses: [{ id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' }],
      transitions: [],
    }),
  );
  return sim;
}

/**
 * Ce que lit le moteur de tableaux de bord (L35) en plus de la coque, avec un état qui suit les écritures :
 * disposition de l'onglet principal (deux cartes posées) et de l'onglet `cdr`, onglets `Principal` + `cdr`,
 * catalogue du rôle, écritures (PUT/DELETE de la disposition, POST/PATCH/DELETE des onglets) consignées.
 * Posé après `stubApi` : la dernière route posée gagne.
 */
export async function stubDashboard(page: Page): Promise<{
  writes: { method: string; url: string; body: unknown }[];
  gets: string[];
}> {
  const sim = {
    writes: [] as { method: string; url: string; body: unknown }[],
    gets: [] as string[],
  };
  const tabs = [
    { id: '', title: null },
    { id: 'cdr', title: 'Préparation CDR' },
  ] as { id: string; title: string | null }[];
  const WIDGETS = [
    {
      id: 'assigned',
      kind: 'search',
      query: 'assignee = currentUser() AND category != done',
      x: 0,
      y: 0,
      w: 7,
      h: 3,
    },
    { id: 'approvals', kind: 'approvals', x: 7, y: 0, w: 5, h: 3 },
  ];
  const WIDGETS_CDR = [
    {
      id: 'late',
      kind: 'search',
      title: 'En retard',
      query: 'late() ORDER BY dueDate',
      x: 0,
      y: 0,
      w: 12,
      h: 3,
    },
  ];
  const CATALOG = {
    kinds: [
      { kind: 'search', project: false, size: 'M' },
      { kind: 'mentions', project: false, size: 'S' },
      { kind: 'health', project: true, size: 'M', h: 4 },
    ],
  };
  await page.route(/\/v1\/me\/dashboard\/tabs(\?.*)?$/, (route) => {
    const request = route.request();
    sim.gets.push(`${request.method()} ${request.url()}`);
    if (request.method() === 'GET') return json(route, { tabs });
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as { title: string };
      sim.writes.push({ method: 'POST', url: request.url(), body });
      const made = { id: 'equipe-bord', title: body.title };
      tabs.push(made);
      return json(route, made, 201);
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/me\/dashboard\/tabs\/[^/?]+(\?.*)?$/, (route) => {
    const request = route.request();
    const id = decodeURIComponent(new URL(request.url()).pathname.split('/').pop() ?? '');
    sim.writes.push({ method: request.method(), url: request.url(), body: request.postDataJSON() });
    if (request.method() === 'PATCH') {
      const title = (request.postDataJSON() as { title: string }).title;
      const at = tabs.findIndex((t) => t.id === id);
      if (at >= 0) tabs[at] = { id, title };
      return json(route, { id, title });
    }
    if (request.method() === 'DELETE') {
      const at = tabs.findIndex((t) => t.id === id);
      if (at >= 0) tabs.splice(at, 1);
      return route.fulfill({ status: 204 });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/me\/dashboard\/catalog$/, (route) => json(route, CATALOG));
  await page.route(/\/v1\/me\/dashboard(\?.*)?$/, (route) => {
    const request = route.request();
    sim.gets.push(`${request.method()} ${request.url()}`);
    if (request.method() === 'PUT') {
      const body = request.postDataJSON() as { widgets: unknown[] };
      sim.writes.push({ method: 'PUT', url: request.url(), body });
      return json(route, { widgets: body.widgets, isDefault: false });
    }
    if (request.method() === 'DELETE') {
      sim.writes.push({ method: 'DELETE', url: request.url(), body: null });
      return route.fulfill({ status: 204 });
    }
    const tab = new URL(request.url()).searchParams.get('tab');
    return json(route, { widgets: tab === 'cdr' ? WIDGETS_CDR : WIDGETS, isDefault: true });
  });
  await page.route(/\/v1\/searches$/, (route) =>
    json(route, [{ id: 's1', name: 'Mes ouverts', query: 'status = "open"', projects: ['ARI'] }]),
  );
  return sim;
}

/**
 * Pose une disposition de cartes au-dessus de celle de `stubDashboard` (la dernière route posée gagne), pour éprouver le
 * contenu des cartes (L36) : `GET /v1/me/dashboard` rend ces cartes. Les lectures de contenu (`/v1/search`, facettes,
 * activité, notifications) se posent à part, après `stubApi`.
 */
export async function stubWidgets(page: Page, widgets: Record<string, unknown>[]): Promise<void> {
  await page.route(/\/v1\/me\/dashboard(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() !== 'GET') return json(route, { error: 'méthode' }, 405);
    return json(route, { widgets, isDefault: true });
  });
}

/** Les lectures des cartes (L36) : une liste de tickets, des facettes, un fil d'activité et une mention. */
export async function stubCardData(
  page: Page,
): Promise<{ facetCalls: string[]; searchCalls: string[] }> {
  const sim = { facetCalls: [] as string[], searchCalls: [] as string[] };
  await page.route(/\/v1\/search\?/, (route) => {
    const url = new URL(route.request().url());
    sim.searchCalls.push(url.search);
    return json(route, {
      total: 2,
      totalCapped: false,
      hits: [
        {
          key: 'ARI-BUG-0001',
          project: 'ARI',
          tracker: 'BUG',
          title: 'Crash au démarrage',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: 'blue',
          category: 'todo',
          values: { echeance: '2999-12-10', title: 'Crash au démarrage' },
          version: 3,
          updatedAt: '2026-11-24T10:00:00.000Z',
        },
        {
          key: 'ARI-TSK-0007',
          project: 'ARI',
          tracker: 'TSK',
          title: 'Reprise après watchdog',
          status: 'review',
          statusName: 'En revue',
          statusColor: 'yellow',
          category: 'doing',
          values: { title: 'Reprise après watchdog' },
          version: 1,
          updatedAt: '2026-11-23T10:00:00.000Z',
        },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/search\?/, (route) => {
    const url = new URL(route.request().url());
    sim.searchCalls.push(url.search);
    return json(route, {
      total: 1,
      hits: [
        {
          key: 'ARI-BUG-0001',
          project: 'ARI',
          tracker: 'BUG',
          title: 'Crash au démarrage',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: 'blue',
          category: 'todo',
          values: { echeance: '2999-12-10', title: 'Crash au démarrage' },
          version: 3,
          updatedAt: '2026-11-24T10:00:00.000Z',
        },
      ],
    });
  });
  await page.route(/\/v1\/search\/facets\?/, (route) => {
    const url = new URL(route.request().url());
    sim.facetCalls.push(url.search);
    return json(route, {
      field: url.searchParams.get('field') ?? 'status',
      total: 12,
      buckets: [
        { value: 'open', label: 'Ouvert', count: 7 },
        { value: 'review', label: 'En revue', count: 5 },
      ],
      others: 0,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/activity(\?.*)?$/, (route) =>
    json(route, {
      items: [
        {
          id: 'r1',
          kind: 'created',
          at: '2026-11-26T10:00:00.000Z',
          key: 'ARI-BUG-0001',
          tracker: 'BUG',
          actor: 'alice',
          actorName: 'Alice',
          fields: [],
          from: null,
          to: null,
        },
      ],
      next: null,
      people: [{ subject: 'alice', name: 'Alice' }],
    }),
  );
  await page.route(/\/v1\/me\/notifications(\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('event') !== 'mention') return json(route, { unread: 0, items: [] });
    return json(route, {
      unread: 1,
      items: [
        {
          id: 'n1',
          event: 'mention',
          project: 'ARI',
          key: 'ARI-SYS-0012',
          actor: 'alice',
          actorName: 'Alice',
          payload: { commentId: 'c1' },
          read: false,
          createdAt: '2026-11-26T10:00:00.000Z',
        },
      ],
    });
  });
  // la carte « À approuver » de la disposition simulée (L37) : aucune approbation en attente
  await page.route(/\/v1\/me\/approvals(\?.*)?$/, (route) => json(route, { items: [] }));
  return sim;
}

/**
 * Les lectures des cartes de pilotage (L37) : KPI du projet, trackers, flux, vélocité, versions, pipelines, qualité,
 * phase, finances, capacité, matrice des risques, approbations, favoris, portefeuilles et état de la plateforme.
 */
export async function stubPilotData(page: Page): Promise<{ calls: string[] }> {
  const calls: string[] = [];
  const track = (route: import('@playwright/test').Route) => {
    calls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
  };
  const kpis = {
    project: {
      key: 'ARI',
      name: 'Ariane',
      createdAt: '2026-01-05T00:00:00.000Z',
      members: 6,
      managers: ['Pierre'],
    },
    progress: { total: 10, done: 4, inProgress: 3, todo: 3, percent: 40 },
    late: 1,
    blocked: 2,
    dueSoon: 3,
    open: 6,
    workload: [{ assignee: 'Ada', count: 3 }],
    velocity: { average: 5, forecast: 6, sprints: 3 },
    sprint: {
      id: 's1',
      name: 'Sprint 12',
      endsOn: '2999-12-01',
      items: 5,
      doneItems: 2,
      totalPoints: 10,
      donePoints: 4,
      percent: 40,
      daysLeft: 9,
    },
    health: { state: 'attention', reasons: ['retards'] },
  };
  await page.route(/\/v1\/me\/approvals(\?.*)?$/, (route) => {
    track(route);
    return json(route, {
      items: [{ project: 'ARI', key: 'ARI-BUG-0009', tracker: 'BUG', step: 'Revue QA' }],
    });
  });
  await page.route(/\/v1\/me\/pins$/, (route) => {
    track(route);
    return json(route, {
      favorites: [
        { id: 'p1', kind: 'project', project: 'ARI', ref: 'ARI', label: 'Ariane', favorite: true },
      ],
      recents: [
        {
          id: 'p2',
          kind: 'item',
          project: 'ARI',
          ref: 'ARI-BUG-0001',
          label: 'Crash au démarrage',
          favorite: false,
        },
      ],
    });
  });
  await page.route(/\/v1\/me\/dashboard\/portfolios$/, (route) => {
    track(route);
    return json(route, {
      portfolios: [{ key: 'spatial', name: 'Spatial', projects: ['ARI', 'LUMEN'] }],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/kpis$/, (route) => {
    track(route);
    return json(route, kpis);
  });
  await page.route(/\/v1\/projects\/[^/]+\/overview$/, (route) => {
    track(route);
    return json(route, {
      trackers: [
        {
          key: 'BUG',
          name: 'Anomalies',
          artifacts: 5,
          statuses: [
            { category: 'todo', count: 2 },
            { category: 'in_progress', count: 1 },
            { category: 'done', count: 2 },
          ],
        },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/flow\?/, (route) => {
    track(route);
    return json(route, [
      { date: '2999-11-19', todo: 4, in_progress: 1, done: 2 },
      { date: '2999-11-26', todo: 3, in_progress: 2, done: 5 },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/dashboard$/, (route) => {
    track(route);
    return json(route, {
      byCategory: { todo: 3, in_progress: 2, done: 5 },
      byTracker: [],
      distribution: null,
      recent: [],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/velocity$/, (route) => {
    track(route);
    return json(route, {
      sprints: [
        { sprint: 'S10', committed: 5, completed: 4 },
        { sprint: 'S11', committed: 6, completed: 6 },
      ],
      average: 5,
      forecast: 5,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/roadmap$/, (route) => {
    track(route);
    return json(route, [
      {
        id: 'r1',
        name: 'v1.0',
        startsOn: '2999-11-01',
        endsOn: '2999-11-10',
        state: 'released',
        items: 2,
        doneItems: 2,
        totalPoints: 4,
        donePoints: 4,
        progress: 1,
      },
      {
        id: 'r2',
        name: 'v2.0',
        startsOn: '2999-11-20',
        endsOn: '2999-12-30',
        state: 'planned',
        items: 4,
        doneItems: 1,
        totalPoints: 8,
        donePoints: 1,
        progress: 0.125,
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/pipelines$/, (route) => {
    track(route);
    return json(route, {
      configured: true,
      successRate: 80,
      running: false,
      repos: [
        {
          repo: 'ariane',
          successRate: 80,
          running: false,
          last: 'success',
          runs: [
            {
              id: 1,
              state: 'success',
              ref: 'main',
              url: 'https://gitlab.example/ariane/-/pipelines/1',
            },
            {
              id: 2,
              state: 'failed',
              ref: 'main',
              url: 'https://gitlab.example/ariane/-/pipelines/2',
            },
          ],
        },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/quality$/, (route) => {
    track(route);
    return json(route, {
      connected: true,
      provider: 'sonar',
      measures: {
        gate: 'passed',
        coverage: 91,
        bugs: 1,
        vulnerabilities: 0,
        smells: 3,
        debtMinutes: null,
        analyzedAt: null,
      },
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/template$/, (route) => {
    track(route);
    return json(route, {
      templateKey: 'space-software',
      version: 3,
      latest: 3,
      upgradable: false,
      criticality: 'high',
      phase: 'pdr',
      phaseCheck: {
        key: 'pdr',
        name: 'PDR',
        review: 'PDR',
        next: 'CDR',
        canAdvance: false,
        criteria: [
          { label: 'RID clos', stage: 'exit', manual: false, met: true },
          { label: 'Revue tenue', stage: 'exit', manual: true, met: false },
        ],
      },
      phases: [
        {
          key: 'pdr',
          name: 'PDR',
          review: 'pdr',
          offTemplate: false,
          record: { reviewPlannedOn: '2999-12-01', reviewHeldOn: null },
        },
      ],
      phaseHistory: [],
      drift: { trackersAdded: [], trackers: [], total: 0 },
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/risk-matrix$/, (route) => {
    track(route);
    return json(route, {
      cells: [{ probability: 5, impact: 4, count: 2 }],
      top: [{ key: 'ARI-RSK-0004', project: 'ARI', probability: 5, impact: 4, criticality: 20 }],
      total: 2,
    });
  });
  await page.route(/\/v1\/finance\/projects\/[^/]+$/, (route) => {
    track(route);
    const totals = {
      budget: 100000,
      committed: 80000,
      actual: 70000,
      forecast: 90000,
      eac: 95000,
      variance: -5000,
    };
    const project = decodeURIComponent(
      new URL(route.request().url()).pathname.split('/').pop() ?? '',
    );
    return json(route, {
      project,
      lines: [{ category: 'dev', ...totals }],
      totals,
      alerts: [],
      curve: [],
    });
  });
  await page.route(/\/v1\/capacity\?/, (route) => {
    track(route);
    return json(route, {
      granularity: 'week',
      overloadPercent: 100,
      workdayMinutes: 480,
      periods: [{ key: '2999-W48', from: '2999-11-24', to: '2999-11-30' }],
      people: [],
      teams: [
        {
          team: 't1',
          name: 'Plateforme',
          cells: [
            {
              period: '2999-W48',
              capacityMinutes: 2400,
              nominativeMinutes: 1800,
              genericMinutes: 0,
              freeMinutes: 600,
              level: 'overload',
            },
          ],
        },
      ],
      bottlenecks: [
        {
          team: 't1',
          name: 'Plateforme',
          period: '2999-W48',
          saturationPercent: 75,
          projects: [{ project: 'ARI', minutes: 1800 }],
        },
      ],
    });
  });
  await page.route(/\/v1\/portfolios\/[^/]+\/health$/, (route) => {
    track(route);
    return json(route, {
      portfolio: { key: 'spatial', name: 'Spatial', projects: 1 },
      rows: [
        {
          key: 'LUMEN',
          name: 'Lumen',
          health: 'attention',
          computedHealth: 'attention',
          overridden: true,
          declaredHealth: 'attention',
          declaredAt: null,
          gap: true,
          reasons: [],
          note: '',
          plannedStart: null,
          plannedEnd: null,
          sponsor: null,
          phase: null,
          nextReview: null,
          progress: 55,
          open: 3,
          late: 1,
          blocked: 0,
          dueSoon: 0,
          maxRisk: 12,
        },
      ],
      totals: {
        projects: 1,
        byHealth: { ok: 0, attention: 1, critical: 0 },
        gaps: 1,
        late: 1,
        blocked: 0,
        open: 3,
        progress: 55,
      },
      hiddenByState: 0,
    });
  });
  await page.route(/\/v1\/portfolios\/[^/]+\/gates$/, (route) => {
    track(route);
    return json(route, {
      rows: [
        {
          project: 'LUMEN',
          name: 'PDR',
          phase: 'pdr',
          phaseName: 'PDR',
          review: 'pdr',
          reviewPlannedOn: '2999-12-01',
          reviewHeldOn: null,
          decision: null,
          canAdvance: false,
          criteria: { total: 4, met: 2, manualPending: 1, automaticRemaining: 1 },
        },
      ],
    });
  });
  await page.route(/\/v1\/portfolios\/[^/]+\/decisions$/, (route) => {
    track(route);
    return json(route, [
      {
        id: 'd1',
        project: 'LUMEN',
        kind: 'scope',
        appliedAt: null,
        decidedAt: '2999-11-20',
        costDelta: 5000,
        scheduleDeltaDays: 3,
        proposedState: null,
      },
    ]);
  });
  await page.route(/\/v1\/portfolios\/[^/]+\/ranking$/, (route) => {
    track(route);
    return json(route, {
      model: null,
      requests: [
        {
          key: 'LUMEN-REQ-0042',
          project: 'LUMEN',
          title: 'Nouvelle antenne',
          score: 72,
          completeness: 90,
          incomplete: false,
          contributions: [],
          converted: null,
          decisionDays: null,
        },
      ],
    });
  });
  await page.route(/\/v1\/portfolios\/[^/]+\/risks$/, (route) => {
    track(route);
    return json(route, {
      cells: [{ probability: 4, impact: 5, count: 1 }],
      top: [
        { key: 'LUMEN-RSK-0001', project: 'LUMEN', probability: 4, impact: 5, criticality: 20 },
      ],
      total: 1,
    });
  });
  await page.route(/\/v1\/portfolios\/[^/]+\/roadmap$/, (route) => {
    track(route);
    return json(route, {
      portfolio: { key: 'spatial', name: 'Spatial' },
      projects: [
        {
          key: 'LUMEN',
          phases: [
            {
              name: 'PDR',
              review: 'pdr',
              offTemplate: false,
              reviewPlannedOn: '2999-12-01',
              reviewHeldOn: null,
              heldLate: false,
            },
          ],
          releases: [{ name: 'v1', endsOn: '2999-11-30', state: 'planned' }],
        },
      ],
      baselines: [],
      hiddenByState: 0,
    });
  });
  await page.route(/\/v1\/admin\/platform-status$/, (route) => {
    track(route);
    return json(route, {
      history: { pending: 3, oldestMinutes: 42, reconcileErrors: 1 },
      webhooks: { failed: 0, late: 0 },
      plugins: { installed: 4, disabled: 1 },
      tokens: { expiring: 0 },
    });
  });
  return { calls };
}

/** Connexion par la page d'identité (Keycloak de développement), puis retour sur la v2. */
export async function login(
  page: Page,
  path: string,
  username = 'admin.dev',
  password = 'dev-only-admin',
): Promise<void> {
  await page.goto(path);
  await page.waitForURL(/localhost:8080\/realms\/athena/);
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await page.waitForURL((url) => url.origin === ORIGIN);
}

/** La coque de la v2 est affichée (rail, zone de la page, titre de niveau 1 de l'écran) et le thème posé sur la racine. */
export async function expectStart(page: Page): Promise<void> {
  await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible();
  await expect(page.locator('main#content').getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', /.+/);
}

/**
 * Ce que lit la boîte de réception (L39), posé après `stubApi` (la dernière route posée gagne) : la liste des
 * notifications (filtrée par `event`/`unread` comme l'API), l'écriture de lecture, et les abonnements du projet ARI
 * (liste, ajout, retrait). Les lectures et écritures sont consignées.
 */
export async function stubInbox(page: Page): Promise<{
  gets: string[];
  writes: { method: string; url: string; body: unknown }[];
}> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  let notes = {
    unread: 2,
    items: [
      {
        id: 'n1',
        event: 'mention',
        project: 'ARI',
        key: 'ARI-BUG-0001',
        actor: 'ada',
        actorName: 'Ada Lovelace',
        payload: { commentId: 'c1' },
        read: false,
        createdAt: '2026-11-26T10:00:00.000Z',
      },
      {
        id: 'n2',
        event: 'transition',
        project: 'ARI',
        key: 'ARI-REQ-0042',
        actor: 'ada',
        actorName: 'Ada Lovelace',
        payload: {},
        read: false,
        createdAt: '2026-11-25T10:00:00.000Z',
      },
      {
        id: 'n3',
        event: 'weather',
        project: 'ARI',
        key: '',
        actor: '',
        actorName: '',
        payload: {},
        read: true,
        createdAt: '2026-11-24T10:00:00.000Z',
      },
    ],
  };
  let subs = [
    { id: 's1', scope: 'item', ref: 'ARI-BUG-0001', label: 'ARI-BUG-0001' },
    { id: 's2', scope: 'tracker', ref: 'BUG', label: 'BUG' },
  ] as { id: string; scope: string; ref: string; label: string }[];
  await page.route(/\/v1\/me\/notifications(\?|$)/, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    calls.gets.push(`${request.method()} ${url.pathname}${url.search}`);
    let items = notes.items;
    if (url.searchParams.get('event'))
      items = items.filter((i) => i.event === url.searchParams.get('event'));
    if (url.searchParams.get('unread') === '1') items = items.filter((i) => !i.read);
    return json(route, { unread: notes.items.filter((i) => !i.read).length, items });
  });
  // l'écriture de lecture est posée après : la dernière route posée gagne
  await page.route(/\/v1\/me\/notifications\/read$/, (route) => {
    const body = route.request().postDataJSON() as {
      ids?: string[];
      all?: boolean;
      read?: boolean;
    };
    calls.writes.push({ method: 'POST', url: route.request().url(), body });
    const read = body.read ?? true;
    notes = {
      unread: notes.items.filter((i) => i.read && !(body.all === true || body.ids?.includes(i.id)))
        .length,
      items: notes.items.map((i) =>
        body.all === true || body.ids?.includes(i.id) ? { ...i, read } : i,
      ),
    };
    return json(route, { updated: 1 });
  });
  await page.route(/\/v1\/projects\/ARI\/subscriptions$/, (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as { scope: string; ref: string };
      calls.writes.push({ method: 'POST', url: request.url(), body });
      const created = {
        id: `s${subs.length + 1}`,
        scope: body.scope,
        ref: body.ref,
        label: body.ref,
      };
      subs.push(created);
      return json(route, created, 201);
    }
    calls.gets.push(`GET ${new URL(request.url()).pathname}`);
    return json(route, subs);
  });
  await page.route(/\/v1\/subscriptions\/[^/]+$/, (route) => {
    calls.writes.push({ method: route.request().method(), url: route.request().url(), body: null });
    subs = subs.filter((s) => !route.request().url().endsWith(`/${s.id}`));
    return route.fulfill({ status: 204 });
  });
  return calls;
}

/**
 * Ce que lit l'administration des gabarits de tableaux de bord (L40), posé après `stubApi` (la dernière route posée
 * gagne) : la liste des gabarits et les défauts (`GET /v1/dashboard-templates`), les écritures (créer, dupliquer,
 * masquer, supprimer, défauts) consignées et appliquées au magasin simulé, et l'aperçu (`POST …/:key/preview`) qui
 * rend un onglet résolu. Les portefeuilles visibles (`GET /v1/me/dashboard/portfolios`) servent de cible d'aperçu.
 */
export async function stubTemplates(page: Page): Promise<{
  gets: string[];
  writes: { method: string; url: string; body: unknown }[];
}> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  let templates = [
    {
      key: 'home-essentiel',
      type: 'home',
      name: 'Essentiel',
      description: 'Le point de départ le plus simple.',
      roles: ['athena-team-member'],
      natures: [],
      projectRoles: [],
      tabs: [
        {
          name: 'Mon travail',
          widgets: [
            {
              kind: 'search',
              title: 'Mes tickets',
              query: 'assignee = currentUser() AND category != done ORDER BY dueDate',
            },
            { kind: 'approvals' },
          ],
        },
      ],
      builtin: true,
      hidden: false,
      derivedFrom: null,
    },
    {
      key: 'home-pmo',
      type: 'home',
      name: 'PMO',
      description: '',
      roles: ['athena-pmo'],
      natures: [],
      projectRoles: [],
      tabs: [
        { name: 'Portefeuilles', widgets: [{ kind: 'portfolio-tiles', repeat: 'portfolio' }] },
      ],
      builtin: true,
      hidden: true,
      derivedFrom: null,
    },
    {
      key: 'mon-gabarit',
      type: 'home',
      name: 'Mon gabarit',
      description: '',
      roles: ['athena-pm'],
      natures: [],
      projectRoles: [],
      tabs: [{ name: 'Principal', widgets: [] }],
      builtin: false,
      hidden: false,
      derivedFrom: 'home-essentiel',
    },
  ] as Record<string, unknown>[];
  let defaults = [{ type: 'home', role: 'athena-team-member', templateKey: 'home-essentiel' }];
  const previews: Record<string, unknown> = {
    'home-essentiel': {
      scope: '',
      truncated: 0,
      tabs: [
        {
          name: 'Mon travail',
          widgets: [
            {
              id: 'c1-1',
              kind: 'search',
              title: 'Mes tickets',
              query: 'assignee = currentUser() AND category != done ORDER BY dueDate',
              x: 0,
              y: 0,
              w: 6,
              h: 3,
            },
            { id: 'c1-2', kind: 'approvals', x: 6, y: 0, w: 6, h: 3 },
          ],
        },
      ],
    },
    'mon-gabarit': { scope: '', truncated: 0, tabs: [{ name: 'Principal', widgets: [] }] },
  };
  // la liste et la création (une route pour l'adresse nue)
  await page.route(/\/v1\/dashboard-templates(\?|$)/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      calls.gets.push(`GET ${new URL(request.url()).pathname}`);
      return json(route, { templates, defaults });
    }
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      calls.writes.push({ method: 'POST', url: request.url(), body });
      const made = {
        key: `t-${templates.length + 1}`,
        builtin: false,
        hidden: false,
        derivedFrom: null,
        ...body,
      };
      templates = [...templates, made];
      return json(route, made, 201);
    }
    return json(route, { error: 'méthode' }, 405);
  });
  // les routes à un segment, de la moins à la plus spécifique (la dernière posée gagne)
  await page.route(/\/v1\/dashboard-templates\/([^/]+)$/, (route) => {
    const request = route.request();
    const key = decodeURIComponent(new URL(request.url()).pathname.split('/').pop()!);
    if (request.method() === 'DELETE') {
      calls.writes.push({ method: 'DELETE', url: request.url(), body: null });
      templates = templates.filter((t) => t['key'] !== key);
      defaults = defaults.filter((d) => d.templateKey !== key);
      return route.fulfill({ status: 204 });
    }
    calls.gets.push(`GET ${new URL(request.url()).pathname}`);
    return json(
      route,
      templates.find((t) => t['key'] === key) ?? { error: 'notFound' },
      templates.some((t) => t['key'] === key) ? 200 : 404,
    );
  });
  await page.route(/\/v1\/dashboard-templates\/([^/]+)\/duplicate$/, (route) => {
    const request = route.request();
    const key = decodeURIComponent(new URL(request.url()).pathname.split('/')[3]!);
    const body = (request.postDataJSON() ?? {}) as { name?: string };
    calls.writes.push({ method: 'POST', url: request.url(), body });
    const source = templates.find((t) => t['key'] === key);
    if (!source) return json(route, { error: 'notFound', message: `Gabarit ${key}` }, 404);
    const made = {
      ...source,
      key: `${key}-copie`,
      name: (body.name ?? `${source['name']} (copie)`).slice(0, 100),
      builtin: false,
      hidden: false,
      derivedFrom: key,
    };
    templates = [...templates, made];
    return json(route, made, 201);
  });
  await page.route(/\/v1\/dashboard-templates\/([^/]+)\/hidden$/, (route) => {
    const request = route.request();
    const key = decodeURIComponent(new URL(request.url()).pathname.split('/')[3]!);
    const body = request.postDataJSON() as { hidden: boolean };
    calls.writes.push({ method: 'PUT', url: request.url(), body });
    templates = templates.map((t) => (t['key'] === key ? { ...t, hidden: body.hidden } : t));
    return json(
      route,
      templates.find((t) => t['key'] === key),
    );
  });
  await page.route(/\/v1\/dashboard-templates\/([^/]+)\/preview$/, (route) => {
    const request = route.request();
    const key = decodeURIComponent(new URL(request.url()).pathname.split('/')[3]!);
    const body = request.postDataJSON() ?? {};
    calls.writes.push({ method: 'POST', url: request.url(), body });
    if (!(key in previews))
      return json(route, { error: 'notFound', message: `Gabarit ${key}` }, 404);
    return json(route, previews[key]);
  });
  // les défauts : type × rôle (posés après, donc prioritaires sur les routes à un segment)
  await page.route(/\/v1\/dashboard-templates\/defaults\/([^/]+)\/([^/]+)$/, (route) => {
    const request = route.request();
    const parts = new URL(request.url()).pathname.split('/');
    const type = decodeURIComponent(parts[4]!);
    const role = decodeURIComponent(parts[5]!);
    if (request.method() === 'PUT') {
      const body = request.postDataJSON() as { template: string };
      calls.writes.push({ method: 'PUT', url: request.url(), body });
      defaults = [
        ...defaults.filter((d) => !(d.type === type && d.role === role)),
        { type, role, templateKey: body.template },
      ];
      return json(route, { defaults });
    }
    if (request.method() === 'DELETE') {
      calls.writes.push({ method: 'DELETE', url: request.url(), body: null });
      defaults = defaults.filter((d) => !(d.type === type && d.role === role));
      return route.fulfill({ status: 204 });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  // la cible d'aperçu d'un portefeuille
  await page.route(/\/v1\/me\/dashboard\/portfolios(\?.*)?$/, (route) =>
    json(route, { portfolios: [{ key: 'spatial', name: 'Spatial', projects: ['ARI'] }] }),
  );
  return calls;
}

/**
 * Ce que lit la vue d'ensemble du projet (L41) avec du contenu, posée après `stubApi` (la dernière route posée gagne) :
 * méta, notes de statut (la POST est consignée et ajoutée au magasin), KPI, avancement par tracker, activité, versions,
 * recherche « à traiter par moi ». Le nom du projet rendu en titre est « Ariane » (comme la liste des projets de `stubApi`).
 */
export async function stubOverview(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; writes: { method: string; url: string; body: unknown }[] }> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  let notes: Record<string, unknown>[] = [
    {
      id: 'n1',
      writtenAt: '2026-11-27T16:00:00.000Z',
      author: 'pm.dev',
      authorName: 'Pierre',
      schedule: 'ok',
      scope: 'attention',
      risk: 'ok',
      resources: null,
      cost: null,
      comment: 'CDR en bonne voie.',
    },
  ];
  const base = `/v1/projects/${project}`;
  await page.route(/\/v1\/projects\/[^/]+\/meta$/, (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      plannedStart: '2026-01-12',
      plannedEnd: '2026-03-03',
      sponsorSubject: 'u2',
      sponsorName: 'Bruno',
      description: 'Logiciel de vol du satellite d’observation.',
      capacityGranularity: null,
      updatedAt: null,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/status-notes(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      calls.writes.push({ method: 'POST', url: request.url(), body });
      const made = {
        id: `n${notes.length + 1}`,
        writtenAt: '2026-11-29T10:00:00.000Z',
        author: 'admin.dev',
        authorName: 'Admin Dev',
        ...body,
      };
      notes = [made, ...notes];
      return json(route, made, 201);
    }
    calls.gets.push(`GET ${new URL(request.url()).pathname}`);
    return json(route, notes);
  });
  await page.route(/\/v1\/projects\/[^/]+\/kpis$/, (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      project: {
        key: project,
        name: 'Ariane',
        createdAt: '2026-01-05T09:00:00.000Z',
        members: 18,
        managers: ['pm.dev'],
      },
      progress: { total: 1104, done: 412, inProgress: 300, todo: 392, percent: 37 },
      late: 6,
      blocked: 3,
      dueSoon: 9,
      open: 692,
      workload: [{ assignee: 'ada', count: 12 }],
      velocity: { average: 42, forecast: 45, sprints: 3 },
      sprint: null,
      health: { state: 'attention', reasons: ['3 tickets bloqués'] },
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/overview$/, (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      trackers: [
        {
          key: 'SYS',
          name: 'Exigences logicielles',
          typeKey: 'requirement',
          category: 'engineering',
          artifacts: 412,
          mine: 2,
          lastActivity: '2026-11-28T10:00:00.000Z',
          statuses: [
            { key: 'done', name: 'Validé', category: 'done', color: 'green', count: 256 },
            { key: 'doing', name: 'En cours', category: 'in_progress', color: 'blue', count: 58 },
            { key: 'todo', name: 'À faire', category: 'todo', color: null, count: 98 },
          ],
        },
        {
          key: 'SPR',
          name: 'Anomalies',
          typeKey: 'bug',
          category: 'development',
          artifacts: 57,
          mine: 0,
          lastActivity: null,
          statuses: [
            { key: 'done', name: 'Corrigé', category: 'done', color: 'green', count: 40 },
            { key: 'todo', name: 'Ouvert', category: 'todo', color: null, count: 17 },
          ],
        },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/activity(\?.*)?$/, (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      items: [
        {
          id: 'e1',
          kind: 'transition',
          at: '2026-11-28T10:00:00.000Z',
          key: `${project}-SYS-0012`,
          tracker: 'SYS',
          actor: 'ada',
          actorName: 'Alice',
          fields: [],
          from: 'En cours',
          to: 'Validé',
        },
        {
          id: 'e2',
          kind: 'created',
          at: '2026-11-28T08:30:00.000Z',
          key: `${project}-SPR-0057`,
          tracker: 'SPR',
          actor: 'bruno',
          actorName: 'Bruno',
          fields: [],
          from: null,
          to: null,
        },
      ],
      next: null,
      people: [{ subject: 'ada', name: 'Alice' }],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/roadmap$/, (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, [
      {
        id: 'r1',
        name: 'V2.0',
        startsOn: '2026-11-01',
        endsOn: '2027-01-22',
        state: 'planned',
        items: 41,
        doneItems: 18,
        totalPoints: 120,
        donePoints: 55,
        progress: 0.46,
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/search\?/, (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      total: 2,
      hits: [
        {
          key: `${project}-REQ-0042`,
          project,
          tracker: 'SYS',
          title: 'Délai de reprise après reset watchdog',
          status: 'review',
          statusName: 'En revue',
          statusColor: 'yellow',
          category: 'in_progress',
          values: {},
          version: 2,
          updatedAt: '2026-11-28T09:00:00.000Z',
        },
      ],
    });
  });
  return calls;
}

/**
 * Ce que lit le backlog et les sprints (L42), posé après `stubApi` (la dernière route posée gagne) : backlog ordonné,
 * liste des sprints (un actif, un planifié, un clos), vue du sprint actif et son burndown. Les écritures (`rank`,
 * `items`, `start`, `close`, création de sprint) sont consignées dans `writes`.
 */
export async function stubBacklog(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; writes: { method: string; url: string; body: unknown }[] }> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  const record = (route: Route) => {
    const request = route.request();
    if (request.method() !== 'GET')
      calls.writes.push({
        method: request.method(),
        url: new URL(request.url()).pathname,
        body: request.postDataJSON() ?? null,
      });
  };
  await page.route(/\/v1\/projects\/[^/]+\/backlog$/, (route) => {
    record(route);
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      items: [
        {
          key: `${project}-TASK-0003`,
          tracker: 'TSK',
          title: 'Préparer le banc de test',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: 'blue',
          category: 'todo',
          points: 5,
          assignee: 'alice',
          version: 2,
        },
        {
          key: `${project}-TASK-0001`,
          tracker: 'TSK',
          title: 'Corriger le reset watchdog',
          status: 'doing',
          statusName: 'En cours',
          statusColor: null,
          category: 'in_progress',
          points: 3,
          assignee: null,
          version: 7,
        },
        {
          key: `${project}-TASK-0002`,
          tracker: 'TSK',
          title: 'Documenter le protocole',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: 'blue',
          category: 'todo',
          points: null,
          assignee: 'bob',
          version: 1,
        },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/backlog\/rank$/, (route) => {
    record(route);
    return json(route, { items: [] });
  });
  await page.route(/\/v1\/projects\/[^/]+\/sprints$/, (route) => {
    record(route);
    if (route.request().method() === 'POST') return json(route, { id: 's-new' });
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, [
      {
        id: 's-active',
        name: 'Sprint 14',
        goal: 'Stabiliser le noyau',
        state: 'active',
        startsOn: '2026-11-24',
        endsOn: '2026-12-05',
      },
      {
        id: 's-next',
        name: 'Sprint 15',
        goal: '',
        state: 'planned',
        startsOn: '2026-12-08',
        endsOn: '2026-12-19',
      },
      {
        id: 's-old',
        name: 'Sprint 13',
        goal: '',
        state: 'closed',
        startsOn: '2026-11-10',
        endsOn: '2026-11-21',
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/sprints\/[^/]+$/, (route) => {
    record(route);
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      id: 's-active',
      name: 'Sprint 14',
      goal: 'Stabiliser le noyau',
      state: 'active',
      startsOn: '2026-11-24',
      endsOn: '2026-12-05',
      items: [
        {
          key: `${project}-TASK-0010`,
          status: 'done',
          statusName: 'Fini',
          done: true,
          title: 'Nettoyer le dépôt',
          points: 2,
        },
        {
          key: `${project}-TASK-0011`,
          status: 'doing',
          statusName: 'En cours',
          done: false,
          title: 'Revoir le parsing',
          points: 8,
        },
      ],
      totalPoints: 10,
      donePoints: 2,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/sprints\/[^/]+\/burndown$/, (route) => {
    record(route);
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, [
      { date: '2026-11-24', remaining: 10, ideal: 10 },
      { date: '2026-11-25', remaining: 8, ideal: 8.33 },
      { date: '2026-11-26', remaining: 8, ideal: 6.67 },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/sprints\/[^/]+\/items$/, (route) => {
    record(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/projects\/[^/]+\/sprints\/[^/]+\/items\/[^/]+$/, (route) => {
    record(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/projects\/[^/]+\/sprints\/[^/]+\/(start|close)$/, (route) => {
    record(route);
    return json(route, { completed: 1, returned: [`${project}-TASK-0011`] });
  });
  return calls;
}

/**
 * Ce que lit la vue Versions du planning (L43), posé après `stubApi` (la dernière route posée gagne) : la roadmap
 * du projet (deux versions, une publiée, une planifiée), le contenu et les notes de la version `rel-2`. Les
 * écritures (création, ajout, retrait, publication) sont consignées dans `writes`.
 */
export async function stubVersions(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; writes: { method: string; url: string; body: unknown }[] }> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  const record = (route: Route) => {
    const request = route.request();
    if (request.method() !== 'GET')
      calls.writes.push({
        method: request.method(),
        url: new URL(request.url()).pathname,
        body: request.postDataJSON() ?? null,
      });
  };
  await page.route(/\/v1\/projects\/[^/]+\/roadmap$/, (route) => {
    record(route);
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, [
      {
        id: 'rel-1',
        name: 'V1.0',
        startsOn: '2026-11-02',
        endsOn: '2026-11-28',
        state: 'released',
        items: 1,
        doneItems: 1,
        totalPoints: 3,
        donePoints: 3,
        progress: 1,
      },
      {
        id: 'rel-2',
        name: 'V2.0',
        startsOn: '2026-12-01',
        endsOn: '2027-01-22',
        state: 'planned',
        items: 2,
        doneItems: 1,
        totalPoints: 10,
        donePoints: 2,
        progress: 0.2,
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/releases$/, (route) => {
    record(route);
    if (route.request().method() === 'POST') return json(route, { id: 'rel-new' });
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/projects\/[^/]+\/releases\/[^/]+\/items$/, (route) => {
    record(route);
    if (route.request().method() === 'GET') {
      calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
      return json(route, [
        {
          key: `${project}-TASK-0010`,
          statusName: 'Fini',
          done: true,
          title: 'Nettoyer le dépôt',
          points: 2,
        },
        {
          key: `${project}-TASK-0011`,
          statusName: 'En cours',
          done: false,
          title: 'Revoir le parsing',
          points: 8,
        },
      ]);
    }
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/projects\/[^/]+\/releases\/[^/]+\/items\/[^/]+$/, (route) => {
    record(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/projects\/[^/]+\/releases\/[^/]+\/publish$/, (route) => {
    record(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/projects\/[^/]+\/releases\/[^/]+\/notes$/, (route) => {
    record(route);
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      markdown: `# Notes de version — V2.0\n\n## Tâches\n\n- ${project}-TASK-0010 — Nettoyer le dépôt\n- ${project}-TASK-0011 — Revoir le parsing _(En cours)_\n`,
    });
  });
  return calls;
}

/**
 * Simule le planning du Gantt (L44) pour le mode `stub` : `GET …/schedule[?baseline=…]`,
 * `GET …/schedule/baselines` et `GET /v1/calendar`. Les lectures sont consignées dans `gets`.
 * `tasks` permet de poser un grand nombre de tâches (virtualisation) ; avec `baseline`, la réponse
 * `…/schedule?baseline=…` porte le calque (dates figées et écart en jours ouvrés).
 */
export async function stubGantt(
  page: Page,
  project = 'ARI',
  opts: { tasks?: unknown[]; baseline?: boolean; writes?: boolean } = {},
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  const task = (over: Record<string, unknown>) => ({
    key: 'ARI-TASK-0001',
    title: 'Tâche',
    parent: null,
    summary: false,
    milestone: false,
    scheduled: true,
    start: '2026-12-01',
    end: '2026-12-08',
    plannedStart: '2026-12-01',
    plannedEnd: '2026-12-08',
    duration: 6,
    moved: false,
    slack: 2,
    critical: false,
    progress: null,
    remaining: null,
    tracker: 'TASK',
    version: 1,
    status: { key: 'open', name: 'Ouvert', category: 'todo', color: null },
    assignee: null,
    baselineStart: null,
    baselineEnd: null,
    variance: null,
    ...over,
  });
  const TASKS = opts.tasks ?? [
    task({
      key: `${project}-TASK-0100`,
      title: 'Pilote CSP sur CAN',
      summary: true,
      plannedStart: '2026-12-01',
      plannedEnd: '2026-12-18',
      duration: 14,
      slack: 0,
      critical: true,
    }),
    task({
      key: `${project}-TASK-0108`,
      title: 'Gestion des fragments',
      parent: `${project}-TASK-0100`,
      plannedStart: '2026-12-01',
      plannedEnd: '2026-12-10',
      duration: 8,
      slack: 0,
      critical: true,
      progress: 0.7,
    }),
    task({
      key: `${project}-TASK-0131`,
      title: 'Restauration du contexte NVM',
      parent: `${project}-TASK-0100`,
      plannedStart: '2026-12-03',
      plannedEnd: '2026-12-09',
      duration: 5,
      slack: 4,
      progress: 0.4,
    }),
    task({
      key: `${project}-MS-0004`,
      title: 'CDR logiciel',
      milestone: true,
      duration: 0,
      start: null,
      end: '2026-12-18',
      plannedStart: null,
      plannedEnd: '2026-12-18',
      slack: 0,
      critical: true,
    }),
    task({
      key: `${project}-TASK-0150`,
      title: 'Hors planning',
      scheduled: false,
      start: null,
      end: null,
      plannedStart: null,
      plannedEnd: null,
      duration: 0,
      slack: null,
    }),
  ];
  const withBaseline = (list: unknown[]) =>
    opts.baseline
      ? (list as Record<string, unknown>[]).map((t) => ({
          ...t,
          baselineStart: t['plannedStart'] ?? null,
          baselineEnd: t['plannedEnd'] ?? null,
          variance:
            t['key'] === `${project}-MS-0004` || t['key'] === `${project}-TASK-0108` ? 3 : 0,
        }))
      : list;
  // — écritures de l'édition (L45), consignées quand `opts.writes` —
  // Liens et tâches en mémoire : la lecture reflète les écritures, l'annulation restaure.
  let links: { id: string; from: string; to: string; lag: number }[] = [
    { id: 'l1', from: `${project}-TASK-0108`, to: `${project}-MS-0004`, lag: 0 },
  ];
  const tasksState = (TASKS as Record<string, unknown>[]).map((t) => ({ ...t }));
  let batchN = 0;
  /** Vrai si `from` → `to` créerait un cycle (mêmes liens « précède » que le serveur). */
  const wouldCycle = (from: string, to: string): boolean => {
    if (from === to) return true;
    const seen = new Set<string>();
    const stack = [to];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (cur === from) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const l of links) if (l.from === cur) stack.push(l.to);
    }
    return false;
  };
  const addDays = (iso: string, n: number) =>
    new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  if (opts.writes) {
    await page.route(/\/v1\/projects\/[^/]+\/schedule\/tasks\/[^/]+$/, (route) => {
      const req = route.request();
      const key = new URL(req.url()).pathname.split('/').pop()!;
      const body = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
      calls.writes.push(`${req.method()} ${new URL(req.url()).pathname} ${req.postData() ?? ''}`);
      const task = tasksState.find((t) => t['key'] === key);
      if (task) {
        const duration = Number(task['duration']) || 1;
        if (typeof body['start'] === 'string') {
          task['start'] = body['start'];
          task['plannedStart'] = body['start'];
          task['end'] = addDays(body['start'], duration - 1);
          task['plannedEnd'] = task['end'];
        } else if (typeof body['due'] === 'string') {
          task['end'] = body['due'];
          task['plannedEnd'] = body['due'];
        } else if (typeof body['duration'] === 'number') {
          task['duration'] = body['duration'];
          task['end'] = addDays(String(task['plannedStart']), Number(body['duration']) - 1);
          task['plannedEnd'] = task['end'];
        }
      }
      batchN += 1;
      return json(route, { moved: 2, keys: [key, `${project}-MS-0004`], batch: `b${batchN}` });
    });
    await page.route(/\/v1\/projects\/[^/]+\/schedule\/apply$/, (route) => {
      const req = route.request();
      calls.writes.push(`${req.method()} ${new URL(req.url()).pathname}`);
      batchN += 1;
      return json(route, { moved: 1, keys: [`${project}-TASK-0131`], batch: `b${batchN}` });
    });
    await page.route(/\/v1\/projects\/[^/]+\/schedule\/links\/[^/]+$/, (route) => {
      const req = route.request();
      const id = new URL(req.url()).pathname.split('/').pop()!;
      const body = JSON.parse(req.postData() ?? '{}') as { lagDays?: number };
      calls.writes.push(`${req.method()} ${new URL(req.url()).pathname} ${req.postData() ?? ''}`);
      const link = links.find((l) => l.id === id);
      if (link && typeof body['lagDays'] === 'number') link.lag = body['lagDays'];
      batchN += 1;
      return json(route, { moved: 1, keys: [], batch: `b${batchN}` });
    });
    await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/links$/, (route) => {
      const req = route.request();
      const from = new URL(req.url()).pathname.split('/').at(-2)!;
      const body = JSON.parse(req.postData() ?? '{}') as {
        to?: string;
        type?: string;
        lagDays?: number;
      };
      calls.writes.push(`${req.method()} ${new URL(req.url()).pathname} ${req.postData() ?? ''}`);
      const to = body.to ?? '';
      if (body.type === 'precedes' && wouldCycle(from, to))
        return json(
          route,
          {
            error: 'validation',
            message: 'Validation',
            details: [
              `le lien ${from} → ${to} créerait un cycle de dépendances (${to} précède déjà ${from}, directement ou non)`,
            ],
          },
          422,
        );
      const id = `l${links.length + 1}`;
      links.push({ id, from, to, lag: body.lagDays ?? 0 });
      return json(route, { id });
    });
    await page.route(/\/v1\/projects\/[^/]+\/links\/[^/]+$/, (route) => {
      const req = route.request();
      if (req.method() === 'DELETE') {
        const id = new URL(req.url()).pathname.split('/').pop()!;
        calls.writes.push(`DELETE ${new URL(req.url()).pathname}`);
        links = links.filter((l) => l.id !== id);
        return route.fulfill({ status: 204 });
      }
      return json(route, { error: 'simulé' }, 501);
    });
  }
  // Baselines du planning : la liste GET reflète les créations (L46 « Figer une baseline »).
  let scheduleBaselines: { name: string; createdAt: string; tasks: number }[] = [
    { name: 'CDR', createdAt: '2026-11-20T09:00:00.000Z', tasks: 12 },
    { name: 'PDR', createdAt: '2026-10-02T09:00:00.000Z', tasks: 9 },
  ];
  await page.route(/\/v1\/projects\/[^/]+\/schedule\/baselines$/, (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, scheduleBaselines);
  });
  // — « Figer une baseline » (L46) : POST …/baselines consigné, 409 si le nom existe déjà, 503 « sans GitLab » —
  await page.route(/\/v1\/projects\/[^/]+\/baselines$/, (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return json(route, { error: 'simulé' }, 501);
    const pathname = new URL(req.url()).pathname;
    const postData = req.postData() ?? '';
    calls.writes.push(`${req.method()} ${pathname} ${postData}`);
    const body = JSON.parse(postData || '{}') as { name?: string };
    const name = body.name ?? '';
    if (name === 'SansGitLab')
      return json(
        route,
        { error: 'unavailable', message: 'Historique GitLab non configuré.', details: [] },
        503,
      );
    if (scheduleBaselines.some((b) => b.name === name))
      return json(
        route,
        {
          error: 'conflict',
          message: 'Conflit',
          details: [`La baseline « ${name} » existe déjà.`],
        },
        409,
      );
    scheduleBaselines = [
      { name, createdAt: '2026-12-09T10:00:00.000Z', tasks: TASKS.length },
      ...scheduleBaselines,
    ];
    return json(route, {
      name,
      gitTag: `baseline/${name}`,
      gitSha: 'abc123',
      docShas: {},
      createdBy: 'u1',
      createdAt: '2026-12-09T10:00:00.000Z',
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/schedule(\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
    const baselineParam = url.searchParams.get('baseline');
    return json(route, {
      tasks: withBaseline(opts.writes ? tasksState : (TASKS as unknown[])),
      links,
      projectEnd: '2026-12-18',
      criticalPath: [`${project}-TASK-0100`, `${project}-TASK-0108`, `${project}-MS-0004`],
      moved: 0,
      baseline:
        baselineParam === null
          ? null
          : { name: baselineParam, createdAt: '2026-11-20T09:00:00.000Z' },
    });
  });
  await page.route('**/v1/calendar', (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      workDays: [1, 2, 3, 4, 5],
      holidays: [{ day: '2026-12-25', label: 'Noël' }],
    });
  });
  return calls;
}

/**
 * Ce que lit le rapport Avancement des Rapports (L47), posé après `stubApi` (la dernière route posée gagne) :
 * KPI, répartition courante, vélocité (3 sprints clos), flux cumulé (7 jours) et qualité (SonarQube relié).
 * Les lectures sont consignées (`gets`), avec la requête (`?days=…`, `?last=…`).
 */
export async function stubReports(page: Page, project = 'ARI'): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: import('@playwright/test').Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  await page.route(/\/v1\/projects\/[^/]+\/kpis$/, (route) => {
    read(route);
    return json(route, {
      project: {
        key: project,
        name: 'Ariane',
        createdAt: '2026-01-05T09:00:00.000Z',
        members: 18,
        managers: ['pm.dev'],
      },
      progress: { total: 1104, done: 412, inProgress: 300, todo: 392, percent: 37 },
      late: 6,
      blocked: 3,
      dueSoon: 9,
      open: 692,
      workload: [{ assignee: 'ada', count: 12 }],
      velocity: { average: 42, forecast: 45, sprints: 3 },
      sprint: null,
      health: { state: 'attention', reasons: ['3 tickets bloqués'] },
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/dashboard$/, (route) => {
    read(route);
    return json(route, { byCategory: { todo: 392, in_progress: 300, done: 412 } });
  });
  await page.route(/\/v1\/projects\/[^/]+\/velocity(\?.*)?$/, (route) => {
    read(route);
    return json(route, {
      sprints: [
        { sprint: 'Sprint 12', committed: 40, completed: 38 },
        { sprint: 'Sprint 13', committed: 45, completed: 42 },
        { sprint: 'Sprint 14', committed: 50, completed: 46 },
      ],
      average: 42,
      forecast: 44,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/flow(\?.*)?$/, (route) => {
    read(route);
    return json(route, [
      { date: '2026-11-23', todo: 400, in_progress: 290, done: 400 },
      { date: '2026-11-24', todo: 398, in_progress: 295, done: 402 },
      { date: '2026-11-25', todo: 395, in_progress: 300, done: 405 },
      { date: '2026-11-26', todo: 394, in_progress: 302, done: 408 },
      { date: '2026-11-27', todo: 393, in_progress: 301, done: 410 },
      { date: '2026-11-28', todo: 392, in_progress: 300, done: 412 },
      { date: '2026-11-29', todo: 392, in_progress: 300, done: 412 },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/quality$/, (route) => {
    read(route);
    return json(route, {
      connected: true,
      provider: 'SonarQube',
      measures: {
        gate: 'passed',
        coverage: 82.5,
        bugs: 3,
        vulnerabilities: 0,
        smells: 41,
        debtMinutes: 960,
        analyzedAt: '2026-11-29T06:00:00.000Z',
      },
    });
  });
  return calls;
}

/**
 * Les lectures et écritures du rapport Traçabilité (L48) sur `/p/:p/rapports/tracabilite`, pour les specs qui
 * l’exercent : le module `traceability` est activé, deux trackers (REQ, TST), deux règles de couverture (une
 * d’organisation, une de projet), une matrice REQ × TST « vérifie » (une case lien, une suspecte, des vides) et
 * un lien suspect (recherche `suspect()` + liens du ticket). Les lectures GET et les écritures POST sont consignées.
 */
export async function stubTracabilite(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; posts: { url: string; body: unknown }[] }> {
  const calls = { gets: [] as string[], posts: [] as { url: string; body: unknown }[] };
  const read = (route: import('@playwright/test').Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: import('@playwright/test').Route) => {
    const url = new URL(route.request().url());
    calls.posts.push({
      url: `${route.request().method()} ${url.pathname}`,
      body: route.request().postDataJSON(),
    });
  };
  // le module traceability est actif (la coque n’accepte l’adresse que si le module est là)
  await page.route(new RegExp(`^${ORIGIN}/v1/projects/${project}/modules$`), (route) =>
    json(route, {
      modules: ['overview', 'trackers', 'planning', 'traceability', 'activity', 'members'],
    }),
  );
  await page.route(new RegExp(`^${ORIGIN}/v1/projects/${project}/trackers$`), (route) => {
    read(route);
    return json(route, [
      { key: 'REQ', name: 'Exigences' },
      { key: 'TST', name: 'Tests' },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/link-types$/, (route) => {
    read(route);
    return json(route, [
      {
        key: 'refines',
        outwardLabel: 'raffine',
        inwardLabel: 'est raffiné par',
        hierarchical: true,
        ordered: false,
        scope: 'organization',
      },
      {
        key: 'verifies',
        outwardLabel: 'vérifie',
        inwardLabel: 'est vérifié par',
        hierarchical: false,
        ordered: false,
        scope: 'organization',
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/coverage$/, (route) => {
    read(route);
    return json(route, [
      {
        key: 'req-verifiee',
        scope: 'organization',
        name: 'Toute exigence validée est vérifiée par au moins un test',
        fromTracker: 'REQ',
        linkType: 'verifies',
        direction: 'any',
        minCount: 1,
        statuses: ['validated'],
        threshold: { target: 95, warning: 80 },
        total: 3,
        covered: 2,
        rate: 67,
        level: 'warning',
        suspect: 1,
        gaps: [{ key: `${project}-REQ-0003`, title: 'Contexte de mission en NVM' }],
        atql: {
          total: 'tracker = REQ AND status = "validated"',
          gaps: 'tracker = REQ AND status = "validated" AND notLinked("verifies")',
          suspect: 'tracker = REQ AND status = "validated" AND suspect()',
        },
        error: null,
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/matrix(\?.*)?$/, (route) => {
    read(route);
    const url = new URL(route.request().url());
    if (
      url.searchParams.get('rows') === 'REQ' &&
      url.searchParams.get('cols') === 'TST' &&
      url.searchParams.get('type') === 'verifies'
    )
      return json(route, {
        type: { key: 'verifies', outwardLabel: 'vérifie', inwardLabel: 'est vérifié par' },
        rows: [
          {
            key: `${project}-REQ-0001`,
            title: 'Mode survie sur perte de pointage',
            status: 'validated',
            statusName: 'Validé',
            statusColor: 'green',
            category: 'done',
            linked: true,
          },
          {
            key: `${project}-REQ-0002`,
            title: 'Reprise après reset watchdog',
            status: 'validated',
            statusName: 'Validé',
            statusColor: 'green',
            category: 'done',
            linked: true,
          },
          {
            key: `${project}-REQ-0003`,
            title: 'Contexte de mission en NVM',
            status: 'open',
            statusName: 'Ouvert',
            statusColor: null,
            category: 'todo',
            linked: false,
          },
        ],
        cols: [
          {
            key: `${project}-TST-0001`,
            title: 'TC-0112',
            status: 'open',
            statusName: 'Ouvert',
            statusColor: null,
            category: 'todo',
          },
          {
            key: `${project}-TST-0002`,
            title: 'TC-0115',
            status: 'open',
            statusName: 'Ouvert',
            statusColor: null,
            category: 'todo',
          },
        ],
        totalRows: 3,
        totalCols: 2,
        uncoveredRows: 1,
        links: [
          { row: `${project}-REQ-0001`, col: `${project}-TST-0001`, suspect: false },
          { row: `${project}-REQ-0002`, col: `${project}-TST-0002`, suspect: true },
        ],
      });
    return json(route, {
      type: { key: url.searchParams.get('type') ?? '', outwardLabel: 'lien', inwardLabel: 'lien' },
      rows: [],
      cols: [],
      totalRows: 0,
      totalCols: 0,
      uncoveredRows: 0,
      links: [],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/search\?/, (route) => {
    read(route);
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    return q === 'suspect()'
      ? json(route, {
          total: 1,
          totalCapped: false,
          hits: [
            {
              key: `${project}-REQ-0002`,
              project,
              tracker: 'REQ',
              title: 'Reprise après reset watchdog',
              status: 'validated',
              statusName: 'Validé',
              statusColor: 'green',
              category: 'done',
              values: {},
              version: 3,
              updatedAt: '2026-11-30T09:00:00.000Z',
            },
          ],
        })
      : json(route, { total: 0, totalCapped: false, hits: [] });
  });
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/links$/, (route) => {
    if (route.request().method() === 'POST') {
      write(route);
      return json(route, { id: 'l-cree' }, 201);
    }
    read(route);
    return json(route, [
      {
        id: 'l-suspect',
        type: 'verifies',
        direction: 'outward',
        label: 'vérifie',
        other: `${project}-TST-0002`,
        suspect: true,
        hierarchical: false,
        propagatesSuspect: true,
        ordered: false,
        lagDays: 0,
      },
      {
        id: 'l-ok',
        type: 'refines',
        direction: 'outward',
        label: 'raffine',
        other: `${project}-SYS-0012`,
        suspect: false,
        hierarchical: true,
        propagatesSuspect: true,
        ordered: false,
        lagDays: 0,
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/links\/[^/]+\/clear-suspect$/, (route) => {
    write(route);
    return route.fulfill({ status: 204 });
  });
  return calls;
}

/**
 * Les lectures et écritures du rapport Conformité (L49) sur `/p/:p/rapports/conformite`, pour les specs qui
 * l’exercent : le module `conformity` est activé, trois clauses (une couverte, une modifiée, une non applicable),
 * deux catégories de criticité (C, D), deux décisions de tailoring, le gabarit « spatial » avec sa gate en cours
 * (un critère automatique restant, un critère manuel à confirmer) et l’export CSV. Les lectures GET et les
 * écritures (import, tailoring PUT/DELETE, critère, gate) sont consignées.
 */
export async function stubConformite(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; posts: { url: string; body: unknown }[] }> {
  const calls = { gets: [] as string[], posts: [] as { url: string; body: unknown }[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.posts.push({
      url: `${route.request().method()} ${url.pathname}`,
      body: route.request().postDataJSON(),
    });
  };
  // le module conformity est actif (la coque n’accepte l’adresse que si le module est là)
  await page.route(new RegExp(`^${ORIGIN}/v1/projects/${project}/modules$`), (route) =>
    json(route, {
      modules: [
        'overview',
        'trackers',
        'planning',
        'traceability',
        'conformity',
        'activity',
        'members',
      ],
    }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/conformity\/export(\?.*)?$/, (route) => {
    read(route);
    return json(route, {
      filename: 'conformite-ari-C.csv',
      csv: '﻿reference,title,standard,applicability,justification,evidence,covered\n5.2.1,Gestion de configuration,ECSS-M-ST-10C,applicable,,ARI-DOC-0007,yes\n',
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/conformity(\?.*)?$/, (route) => {
    read(route);
    return json(route, {
      category: 'C',
      categories: ['C', 'D'],
      totals: { clauses: 3, applicable: 2, notApplicable: 1, modified: 0, covered: 1, rate: 50 },
      rows: [
        {
          key: `${project}-NORM-0001`,
          reference: '5.2.1',
          title: 'Gestion de configuration',
          standard: 'ECSS-M-ST-10C',
          applicability: 'applicable',
          justification: '',
          evidence: [
            {
              key: `${project}-DOC-0007`,
              title: 'Plan de gestion de configuration',
              tracker: 'DOC',
            },
          ],
          covered: true,
        },
        {
          key: `${project}-NORM-0002`,
          reference: '5.2.2',
          title: 'Vérification des exigences',
          standard: 'ECSS-M-ST-10C',
          applicability: 'modified',
          justification: 'Vérification par revue seulement pour la catégorie C.',
          evidence: [],
          covered: false,
        },
        {
          key: `${project}-NORM-0003`,
          reference: '5.2.9',
          title: 'Revue de conception détaillée',
          standard: 'ECSS-M-ST-10C',
          applicability: 'not_applicable',
          justification: 'Hors périmètre de la catégorie C (projet interne).',
          evidence: [],
          covered: false,
        },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/tailoring$/, (route) => {
    if (route.request().method() === 'PUT') {
      write(route);
      return json(route, route.request().postDataJSON());
    }
    read(route);
    return json(route, [
      {
        clause: '5.2.2',
        category: 'C',
        applicability: 'modified',
        justification: 'Vérification par revue seulement pour la catégorie C.',
        updatedBy: 'pm.dev',
        updatedAt: '2026-11-20T10:00:00.000Z',
      },
      {
        clause: '5.2.9',
        category: '*',
        applicability: 'not_applicable',
        justification: 'Hors périmètre (projet interne).',
        updatedBy: 'pm.dev',
        updatedAt: '2026-11-21T10:00:00.000Z',
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/tailoring\/[^/]+\/[^/]+$/, (route) => {
    write(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/projects\/[^/]+\/clauses\/import$/, (route) => {
    write(route);
    return json(route, {
      created: 1,
      updated: 1,
      unchanged: 1,
      errors: 1,
      lines: [
        { line: 1, reference: '5.2.1', status: 'unchanged', key: `${project}-NORM-0001` },
        { line: 2, reference: '5.2.2', status: 'updated', key: `${project}-NORM-0002` },
        { line: 3, reference: '5.2.10', status: 'created', key: `${project}-NORM-0004` },
        { line: 4, reference: '', status: 'error', message: 'référence manquante' },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/template\/phase\/criteria$/, (route) => {
    write(route);
    return json(route, {});
  });
  await page.route(/\/v1\/projects\/[^/]+\/template\/phase\/advance$/, (route) => {
    write(route);
    return json(route, { from: 'build', to: 'acceptance' });
  });
  await page.route(/\/v1\/projects\/[^/]+\/template$/, (route) => {
    read(route);
    return json(route, {
      templateKey: 'spatial',
      version: '1.0',
      latest: '1.0',
      upgradable: false,
      criticality: 'C',
      phase: 'build',
      phaseCheck: {
        key: 'build',
        name: 'Construction',
        review: 'gate',
        next: 'acceptance',
        record: {
          plannedStart: '2026-03-02',
          plannedEnd: '2026-06-30',
          reviewPlannedOn: '2026-06-26',
          reviewHeldOn: null,
          decision: null,
          decidedBy: null,
          decidedAt: null,
          note: '',
        },
        qaDecides: false,
        criteria: [
          {
            label: 'Toutes les exigences sont vérifiées',
            stage: 'exit',
            phase: 'build',
            manual: false,
            met: false,
            remaining: 2,
          },
          {
            label: 'Revue de sécurité tenue',
            stage: 'exit',
            phase: 'build',
            manual: true,
            met: false,
            remaining: 0,
          },
          {
            label: 'Dossier de recette rédigé',
            stage: 'entry',
            phase: 'acceptance',
            manual: true,
            met: true,
            remaining: 0,
            checkedBy: 'qa.dev',
            checkedAt: '2026-11-25T09:00:00.000Z',
            note: 'Rédigé avec l’équipe recette.',
          },
        ],
        canAdvance: false,
      },
      phases: [
        {
          key: 'init',
          name: 'Initialisation',
          review: 'kickoff',
          offTemplate: false,
          record: {
            plannedStart: '2026-01-05',
            plannedEnd: '2026-02-27',
            reviewPlannedOn: '2026-02-27',
            reviewHeldOn: '2026-02-27',
            decision: 'go',
            decidedBy: 'pm.dev',
            decidedAt: '2026-02-27T15:00:00.000Z',
            note: '',
          },
        },
        {
          key: 'build',
          name: 'Construction',
          review: 'gate',
          offTemplate: false,
          record: {
            plannedStart: '2026-03-02',
            plannedEnd: '2026-06-30',
            reviewPlannedOn: '2026-06-26',
            reviewHeldOn: null,
            decision: null,
            decidedBy: null,
            decidedAt: null,
            note: '',
          },
        },
        {
          key: 'legacy',
          name: 'Recette ancienne',
          review: '',
          offTemplate: true,
          record: {
            plannedStart: null,
            plannedEnd: null,
            reviewPlannedOn: null,
            reviewHeldOn: null,
            decision: null,
            decidedBy: null,
            decidedAt: null,
            note: '',
          },
        },
      ],
      phaseHistory: [
        {
          phase: 'build',
          field: 'planned_end',
          from: '2026-06-15',
          to: '2026-06-30',
          by: 'pm.dev',
          at: '2026-05-30T10:00:00.000Z',
        },
      ],
      drift: { trackersAdded: [], trackers: [], total: 0 },
    });
  });
  return calls;
}

/**
 * Les lectures du rapport Risques (L50) sur `/p/:p/rapports/risques`, pour les specs qui l’exercent : la matrice
 * 5 × 5 (`GET …/risk-matrix` : trois risques ouverts notés — (5,5) 25, (4,5) 20, (3,3) 9) et le registre
 * (`GET …/search?q=type = risk ORDER BY criticality DESC&…` : quatre risques dont un clos). La recherche du registre
 * est distinguée de celle de la Traçabilité (`suspect()`) : les autres requêtes passent au routeur (`route.fallback`).
 * Les lectures GET sont consignées. Le rapport n’a pas de module de projet : le garde de route laisse passer.
 */
export async function stubRisques(page: Page, project = 'ARI'): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  await page.route(/\/v1\/projects\/[^/]+\/risk-matrix$/, (route) => {
    read(route);
    return json(route, {
      cells: [
        { probability: 5, impact: 5, count: 1 },
        { probability: 4, impact: 5, count: 1 },
        { probability: 3, impact: 3, count: 1 },
      ],
      top: [
        { key: `${project}-RSK-0001`, project, probability: 5, impact: 5, criticality: 25 },
        { key: `${project}-RSK-0002`, project, probability: 4, impact: 5, criticality: 20 },
        { key: `${project}-RSK-0003`, project, probability: 3, impact: 3, criticality: 9 },
      ],
      total: 3,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/search\?/, async (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') ?? '';
    if (!q.startsWith('type = risk')) return route.fallback();
    read(route);
    return json(route, {
      total: 4,
      totalCapped: false,
      hits: [
        {
          key: `${project}-RSK-0001`,
          project,
          title: 'Panne du bus 1553',
          tracker: 'RSK',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: 'red',
          category: 'todo',
          values: { category: 'Technique' },
          version: 3,
          updatedAt: '2026-11-29T12:00:00.000Z',
          risk: { probability: 5, impact: 5, criticality: 25 },
        },
        {
          key: `${project}-RSK-0002`,
          project,
          title: 'Dérive d’horloge',
          tracker: 'RSK',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: 'red',
          category: 'in_progress',
          values: { category: 'Sûreté' },
          version: 1,
          updatedAt: '2026-11-28T09:00:00.000Z',
          risk: { probability: 4, impact: 5, criticality: 20 },
        },
        {
          key: `${project}-RSK-0003`,
          project,
          title: 'Fuite mémoire au boot',
          tracker: 'RSK',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: 'orange',
          category: 'todo',
          values: {},
          version: 2,
          updatedAt: '2026-11-27T15:00:00.000Z',
          risk: { probability: 3, impact: 3, criticality: 9 },
        },
        {
          key: `${project}-RSK-0004`,
          project,
          title: 'Risque levé',
          tracker: 'RSK',
          status: 'closed',
          statusName: 'Clos',
          statusColor: 'gray',
          category: 'done',
          values: {},
          version: 5,
          updatedAt: '2026-11-20T08:00:00.000Z',
          risk: { probability: 2, impact: 2, criticality: 4 },
        },
      ],
    });
  });
  return calls;
}

/**
 * Les lectures du rapport Activité (L50) sur `/p/:p/rapports/activite`, pour les specs qui l’exercent : le flux
 * (`GET …/activity`) avec quatre événements (création, transition, modification, commentaire), deux personnes et
 * un curseur vers une seconde page d’un événement ; `tracker`, `actor` et `kind` filtrent comme l’API, `before`
 * rend la seconde page. Le module `activity` est activé (il l’est toujours). Les lectures GET sont consignées.
 */
export async function stubActivite(page: Page, project = 'ARI'): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const page1 = [
    {
      id: 'e1',
      kind: 'created',
      at: '2026-11-29T12:00:00.000Z',
      key: `${project}-RSK-0001`,
      tracker: 'RSK',
      actor: 'u1',
      actorName: 'Alice',
      fields: [],
      from: null,
      to: null,
    },
    {
      id: 'e2',
      kind: 'transition',
      at: '2026-11-29T11:30:00.000Z',
      key: `${project}-REQ-0002`,
      tracker: 'REQ',
      actor: 'u2',
      actorName: 'Bob',
      fields: [],
      from: 'open',
      to: 'in_progress',
    },
    {
      id: 'e3',
      kind: 'updated',
      at: '2026-11-29T11:00:00.000Z',
      key: `${project}-BUG-0007`,
      tracker: 'BUG',
      actor: 'u1',
      actorName: 'Alice',
      fields: ['title', 'priority'],
      from: null,
      to: null,
    },
    {
      id: 'e4',
      kind: 'comment',
      at: '2026-11-29T10:00:00.000Z',
      key: `${project}-REQ-0002`,
      tracker: 'REQ',
      actor: 'u2',
      actorName: 'Bob',
      fields: [],
      from: null,
      to: null,
    },
  ];
  const people = [
    { subject: 'u1', name: 'Alice' },
    { subject: 'u2', name: 'Bob' },
  ];
  // le module activity est actif (comme dans stubApi, mais posé ici pour les specs qui ne passent pas par stubApi)
  await page.route(new RegExp(`^${ORIGIN}/v1/projects/${project}/modules$`), (route) =>
    json(route, {
      modules: ['overview', 'trackers', 'planning', 'activity', 'members'],
    }),
  );
  await page.route(new RegExp(`^${ORIGIN}/v1/projects/${project}/trackers$`), (route) => {
    read(route);
    return json(route, [
      { key: 'RSK', name: 'Risques' },
      { key: 'REQ', name: 'Exigences' },
      { key: 'BUG', name: 'Anomalies' },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/activity(\?.*)?$/, (route) => {
    read(route);
    const url = new URL(route.request().url());
    const q = url.searchParams;
    if (q.get('before'))
      return json(route, {
        items: [
          {
            id: 'e5',
            kind: 'created',
            at: '2026-11-28T09:00:00.000Z',
            key: `${project}-BUG-0007`,
            tracker: 'BUG',
            actor: 'u1',
            actorName: 'Alice',
            fields: [],
            from: null,
            to: null,
          },
        ],
        next: null,
        people,
      });
    const items = page1.filter(
      (i) =>
        (!q.get('tracker') || i.tracker === q.get('tracker')) &&
        (!q.get('actor') || i.actor === q.get('actor')) &&
        (!q.get('kind') || i.kind === q.get('kind')),
    );
    return json(route, {
      items,
      next: items.length > 0 ? '2026-11-29T10:00:00.000Z|e4' : null,
      people,
    });
  });
  return calls;
}

/**
 * Les lectures du rapport Livraison (L51) sur `/p/:p/rapports/livraison`, pour les specs qui l’exercent : le module
 * `code` est activé, deux dépôts reliés (`GET …/code-repos`), un dépôt de pipelines avec trois exécutions
 * (`GET …/pipelines`), les indicateurs DORA (`GET …/dora?days=…&incident=…`, la fenêtre et le tracker d’incidents
 * sont réfléchis), deux trackers (sélecteur d’incidents) et le balayage des rétroportages
 * (`GET …/search?q=ORDER BY updated DESC` puis `GET …/artifacts/:key/backports` pour chaque ticket). Les lectures
 * GET sont consignées ; la recherche est distinguée des autres recherches du projet par `route.fallback()`.
 */
export async function stubLivraison(page: Page, project = 'ARI'): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  // le module code est actif (comme dans stubApi, mais posé ici pour les specs qui ne passent pas par stubApi)
  await page.route(new RegExp(`^${ORIGIN}/v1/projects/${project}/modules$`), (route) =>
    json(route, {
      modules: ['overview', 'trackers', 'planning', 'code', 'activity', 'members'],
    }),
  );
  await page.route(/\/v1\/projects\/[^/]+\/code-repos$/, (route) => {
    read(route);
    return json(route, [
      { path: 'ariane/ariane', defaultBranch: 'main' },
      { path: 'ariane/ariane-doc', defaultBranch: 'master' },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/pipelines$/, (route) => {
    read(route);
    return json(route, {
      configured: true,
      successRate: 50,
      running: true,
      repos: [
        {
          repo: 'ariane/ariane',
          successRate: 50,
          running: true,
          last: 'running',
          runs: [
            {
              id: 12,
              state: 'running',
              status: 'running',
              ref: 'feature/ARI-REQ-0002',
              url: 'https://gitlab.example/ariane/ariane/-/pipelines/12',
              at: '2026-11-30T10:00:00.000Z',
            },
            {
              id: 11,
              state: 'success',
              status: 'success',
              ref: 'main',
              url: 'https://gitlab.example/ariane/ariane/-/pipelines/11',
              at: '2026-11-29T18:00:00.000Z',
            },
            {
              id: 10,
              state: 'failed',
              status: 'failed',
              ref: 'main',
              url: 'https://gitlab.example/ariane/ariane/-/pipelines/10',
              at: '2026-11-28T09:00:00.000Z',
            },
          ],
        },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/dora(\?.*)?$/, (route) => {
    read(route);
    const url = new URL(route.request().url());
    const days = Number(url.searchParams.get('days') ?? '30');
    const incident = url.searchParams.get('incident');
    return json(route, {
      windowDays: days,
      deployments: 6,
      deploymentFrequency: 0.2,
      leadTimeHours: 26.5,
      changeFailureRate: 0.17,
      mttrHours: incident ? 4.5 : null,
    });
  });
  await page.route(new RegExp(`^${ORIGIN}/v1/projects/${project}/trackers$`), (route) => {
    read(route);
    return json(route, [
      { key: 'REQ', name: 'Exigences' },
      { key: 'INC', name: 'Incidents' },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/search\?/, async (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') ?? '';
    if (q !== 'ORDER BY updated DESC') return route.fallback();
    read(route);
    return json(route, {
      total: 2,
      totalCapped: false,
      hits: [
        { key: `${project}-REQ-0002`, project, tracker: 'REQ' },
        { key: `${project}-BUG-0007`, project, tracker: 'BUG' },
      ],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/backports$/, (route) => {
    read(route);
    const key =
      /\/artifacts\/([^/]+)\/backports$/.exec(new URL(route.request().url()).pathname)?.[1] ?? '';
    if (key === `${project}-REQ-0002`)
      return json(route, [
        { branch: 'release/1.2', state: 'pending', mr: null, doneAt: null },
        { branch: 'release/1.1', state: 'done', mr: '42', doneAt: '2026-11-20T10:00:00.000Z' },
      ]);
    if (key === `${project}-BUG-0007`)
      return json(route, [{ branch: 'release/1.2', state: 'pending', mr: null, doneAt: null }]);
    return json(route, []);
  });
  return calls;
}

/**
 * Les lectures du rapport Charge (L52) sur `/p/:p/rapports/charge`, pour les specs qui l’exercent : deux
 * allocations (une nominative, un besoin générique), six mois de planifié/consommé (fenêtre de la page :
 * premier jour du mois courant moins deux à la fin du mois courant plus trois) et les finances du projet
 * (deux catégories, une alerte de dépassement du réel, coût du temps passé). Les lectures GET sont consignées.
 */
export async function stubCharge(page: Page, project = 'ARI'): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  // la personne de l'allocation nominative, nommée par les membres du projet (L86)
  await page.route(/\/v1\/projects\/[^/]+\/members$/, (route) =>
    json(route, [
      { subject: 'ada.dev', username: 'ada.dev', displayName: 'Ada Lovelace', role: 'member' },
    ]),
  );
  await page.route(/\/v1\/projects\/[^/]+\/allocations$/, (route) => {
    read(route);
    return json(route, [
      {
        id: 'a1',
        project,
        subject: 'ada.dev',
        team: null,
        roleLabel: null,
        from: '2026-01-05',
        to: null,
        fte: 0.5,
      },
      {
        id: 'a2',
        project,
        subject: null,
        team: 'plateforme',
        roleLabel: 'Développeur',
        from: '2026-02-01',
        to: '2026-06-30',
        fte: 2,
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/planned-vs-consumed(\?.*)?$/, (route) => {
    read(route);
    const now = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const from = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1)));
    const to = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 4, 0)));
    const months: string[] = [];
    let d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
    while (iso(d) <= to) {
      months.push(iso(d).slice(0, 7));
      d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    }
    return json(route, {
      granularity: 'month',
      periods: months.map((key, i) => ({
        key,
        plannedMinutes: 7488,
        consumedMinutes: [6240, 7200, 2880, 0, 0, 0][i] ?? 0,
      })),
      byPerson: [{ subject: 'ada.dev', name: 'Ada', consumedMinutes: 16320 }],
    });
  });
  await page.route(/\/v1\/finance\/projects\/[^/]+\/time-cost$/, (route) => {
    read(route);
    return json(route, { cost: 1224, minutes: 16320, unpricedMinutes: 0 });
  });
  await page.route(/\/v1\/finance\/projects\/[^/]+$/, (route) => {
    read(route);
    return json(route, {
      project,
      lines: [
        {
          category: 'dev',
          budget: 100000,
          committed: 60000,
          actual: 45000,
          forecast: 30000,
          eac: 75000,
          variance: 25000,
        },
        {
          category: 'licences',
          budget: 10000,
          committed: 8000,
          actual: 12000,
          forecast: 0,
          eac: 12000,
          variance: -2000,
        },
      ],
      totals: {
        budget: 110000,
        committed: 68000,
        actual: 57000,
        forecast: 30000,
        eac: 87000,
        variance: 23000,
      },
      alerts: [{ kind: 'exceeded', category: 'licences', excess: 2000 }],
      curve: [
        { period: '2026-10', actualCumulative: 45000, forecastCumulative: 75000 },
        { period: '2026-11', actualCumulative: 57000, forecastCumulative: 87000 },
      ],
    });
  });
  return calls;
}

/**
 * Les lectures de la fiche projet imprimable (L52) sur `/p/:p/fiche`, pour les specs qui l’exercent : KPI,
 * méta, dernière note de statut, cycle de vie, gabarit à deux phases et registre des risques (deux ouverts
 * notés, un fermé). Les lectures GET sont consignées.
 */
export async function stubSheet(page: Page, project = 'ARI'): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  await page.route(/\/v1\/projects\/[^/]+\/kpis$/, (route) => {
    read(route);
    return json(route, {
      project: {
        key: project,
        name: 'Ariane',
        createdAt: '2026-01-05T09:00:00.000Z',
        members: 18,
        managers: ['pm.dev'],
      },
      progress: { total: 1104, done: 412, inProgress: 300, todo: 392, percent: 37 },
      late: 6,
      blocked: 3,
      dueSoon: 9,
      open: 692,
      workload: [],
      velocity: { average: 42, forecast: 45, sprints: 3 },
      sprint: null,
      health: { state: 'attention', reasons: ['3 tickets bloqués'] },
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/meta$/, (route) => {
    read(route);
    return json(route, {
      plannedStart: '2026-01-12',
      plannedEnd: '2026-03-03',
      sponsorSubject: 'u2',
      sponsorName: 'Bruno',
      description: 'Logiciel de vol du satellite d’observation.',
      capacityGranularity: null,
      updatedAt: null,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/status-notes(\?.*)?$/, (route) => {
    read(route);
    return json(route, [
      {
        id: 'n1',
        writtenAt: '2026-11-27T16:00:00.000Z',
        author: 'pm.dev',
        authorName: 'Pierre',
        schedule: 'ok',
        scope: 'attention',
        risk: 'ok',
        resources: null,
        cost: null,
        comment: 'CDR en bonne voie.',
      },
    ]);
  });
  await page.route(/\/v1\/projects\/[^/]+\/lifecycle$/, (route) => {
    read(route);
    return json(route, {
      state: {
        key: 'development',
        name: 'Développement',
        category: 'active',
        position: 1,
        hidden: false,
      },
      next: [],
      history: [],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/template$/, (route) => {
    read(route);
    const record = {
      plannedStart: null,
      plannedEnd: null,
      reviewPlannedOn: null,
      reviewHeldOn: null,
      decision: null,
      decidedBy: null,
      decidedAt: null,
      note: '',
    };
    return json(route, {
      templateKey: 'spatial-project',
      version: '1.2.0',
      latest: '1.2.0',
      upgradable: false,
      criticality: 'C2',
      phase: 'conception',
      phaseCheck: null,
      phases: [
        {
          key: 'conception',
          name: 'Conception',
          review: 'cdr',
          offTemplate: false,
          record: { ...record, reviewPlannedOn: '2026-03-05' },
        },
        { key: 'realisation', name: 'Réalisation', review: 'cdr2', offTemplate: false, record },
      ],
      phaseHistory: [],
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/search\?/, (route) => {
    const url = new URL(route.request().url());
    if (!url.searchParams.get('q')?.startsWith('type = risk')) return route.fallback();
    read(route);
    return json(route, {
      total: 3,
      hits: [
        {
          key: `${project}-RSK-0003`,
          project,
          tracker: 'RSK',
          title: 'Retard fournisseur',
          status: 'open',
          statusName: 'Ouvert',
          category: 'todo',
          values: {},
          version: 2,
          updatedAt: '2026-11-28T10:00:00.000Z',
          risk: { probability: 4, impact: 5, criticality: 20 },
        },
        {
          key: `${project}-RSK-0001`,
          project,
          tracker: 'RSK',
          title: 'Panne alimentation',
          status: 'open',
          statusName: 'Ouvert',
          category: 'todo',
          values: {},
          version: 1,
          updatedAt: '2026-11-20T10:00:00.000Z',
          risk: { probability: 2, impact: 4, criticality: 8 },
        },
        {
          key: `${project}-RSK-0002`,
          project,
          tracker: 'RSK',
          title: 'Risque soldé',
          status: 'done',
          statusName: 'Fermé',
          category: 'done',
          values: {},
          version: 3,
          updatedAt: '2026-11-01T10:00:00.000Z',
          risk: { probability: 3, impact: 3, criticality: 9 },
        },
      ],
    });
  });
  return calls;
}

/**
 * Les lectures de la liste des portefeuilles (L53) sur `/portefeuilles`, pour les specs qui l’exercent :
 * `GET /v1/portfolios/summary` avec deux portefeuilles (santé et avancement). Les lectures GET sont consignées.
 */
export async function stubPortfolios(page: Page): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  await page.route(/\/v1\/portfolios\/summary(\?.*)?$/, (route) => {
    read(route);
    return json(route, [
      {
        portfolio: {
          key: 'obs',
          name: 'Observation',
          description: 'Satellites d’observation',
          owner: 'Pierre',
          projects: 5,
        },
        projects: [],
        totals: {
          projects: 5,
          byHealth: { ok: 3, attention: 1, critical: 1 },
          progress: 72,
          open: 75,
          late: 5,
          blocked: 4,
        },
      },
      {
        portfolio: { key: 'spatial', name: 'Spatial', description: '', owner: null, projects: 1 },
        projects: [],
        totals: {
          projects: 1,
          byHealth: { ok: 0, attention: 1, critical: 0 },
          progress: 37,
          open: 9,
          late: 0,
          blocked: 0,
        },
      },
    ]);
  });
  return calls;
}

/**
 * Les lectures de la page d’un portefeuille (L53) sur `/portefeuilles/:clé` (section Santé), pour les specs qui
 * l’exercent : en-tête (`GET /v1/portfolios/:clé`), tableau de santé (`…/health`, cinq projets comme la maquette :
 * une santé forcée avec note, phases, prochaines revues, risques maximaux), tendance (`…/trend`, instantané de
 * revue précédent avec d’autres santés pour les flèches), alertes (`…/alerts`, trois sortes) et risques
 * (`…/risks`, matrice avec deux majeurs et un élevé). Les lectures GET sont consignées.
 */
export async function stubPortfolio(page: Page, key = 'obs'): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const healthRow = (over: Record<string, unknown>) => ({
    key: 'SAT1',
    name: 'Logiciel de vol — observation',
    lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
    health: 'ok',
    computedHealth: 'ok',
    overridden: false,
    declaredHealth: null,
    gap: false,
    reasons: [],
    note: '',
    plannedStart: null,
    plannedEnd: null,
    sponsor: null,
    phase: 'cdr',
    nextReview: null,
    progress: 0,
    open: 0,
    late: 0,
    blocked: 0,
    dueSoon: 0,
    maxRisk: null,
    ...over,
  });
  await page.route(new RegExp(`\/v1\/portfolios/${key}$`), (route) => {
    read(route);
    return json(route, {
      portfolio: {
        key,
        name: 'Observation',
        description: 'Satellites d’observation',
        owner: 'Pierre',
        projects: 5,
      },
      projects: [],
      totals: {
        projects: 5,
        byHealth: { ok: 3, attention: 1, critical: 1 },
        progress: 72,
        open: 75,
        late: 5,
        blocked: 4,
      },
    });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/health(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      portfolio: {
        key,
        name: 'Observation',
        description: 'Satellites d’observation',
        owner: 'Pierre',
        projects: 5,
      },
      rows: [
        healthRow({
          key: 'SAT1',
          name: 'Logiciel de vol — observation',
          health: 'attention',
          computedHealth: 'ok',
          overridden: true,
          note: 'Forcée « à surveiller » par le PMO après la revue CDR',
          phase: 'cdr',
          nextReview: '2026-12-10',
          progress: 87,
          late: 2,
          maxRisk: 16,
        }),
        healthRow({
          key: 'SOL1',
          name: 'Segment sol — contrôle mission',
          phase: 'pdr',
          nextReview: '2027-01-28',
          progress: 72,
          open: 12,
          maxRisk: null,
        }),
        healthRow({
          key: 'CRY1',
          name: 'Boîtier de coupure SDLS',
          health: 'critical',
          computedHealth: 'critical',
          gap: true,
          reasons: ['4 tickets bloqués'],
          phase: 'srr',
          nextReview: '2026-12-16',
          progress: 41,
          open: 20,
          late: 3,
          blocked: 4,
          maxRisk: 20,
        }),
        healthRow({
          key: 'BSP1',
          name: 'BSP Linux embarqué Zynq',
          phase: 'qr',
          nextReview: '2027-03-03',
          progress: 94,
          open: 5,
        }),
        healthRow({
          key: 'SAT2',
          name: 'Charge utile — imageur',
          phase: 'srr',
          nextReview: '2027-04-14',
          progress: 63,
          open: 8,
          maxRisk: 12,
        }),
      ],
      totals: {
        projects: 5,
        byHealth: { ok: 3, attention: 1, critical: 1 },
        gaps: 1,
        late: 5,
        blocked: 4,
        open: 75,
        progress: 72,
      },
      hiddenByState: 0,
    });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/trend(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      previous: {
        id: 'snap-1',
        takenAt: '2026-11-12T09:00:00.000Z',
        kind: 'review',
        totals: {},
        lines: [
          { key: 'SAT1', health: 'ok' },
          { key: 'SOL1', health: 'ok' },
          { key: 'CRY1', health: 'attention' },
          { key: 'BSP1', health: 'attention' },
          { key: 'SAT2', health: 'ok' },
        ],
      },
      series: {},
    });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/alerts(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      alerts: [
        { kind: 'review_late', project: 'CRY1', team: null, since: '2026-11-20', value: 24 },
        { kind: 'budget_exceeded', project: 'SAT1', team: null, since: null, value: 2000 },
        { kind: 'overload', project: null, team: 'bord', since: null, value: 118 },
      ],
    });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/risks(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      cells: [
        { probability: 4, impact: 5, count: 1 },
        { probability: 4, impact: 4, count: 1 },
        { probability: 3, impact: 4, count: 1 },
        { probability: 3, impact: 3, count: 1 },
      ],
      top: [
        { key: 'CRY1-RSK-0004', project: 'CRY1', probability: 4, impact: 5, criticality: 20 },
        { key: 'SAT1-RSK-0011', project: 'SAT1', probability: 4, impact: 4, criticality: 16 },
        { key: 'SAT2-RSK-0002', project: 'SAT2', probability: 3, impact: 4, criticality: 12 },
        { key: 'SAT1-RSK-0009', project: 'SAT1', probability: 3, impact: 3, criticality: 9 },
      ],
      total: 4,
    });
  });
  return calls;
}

/**
 * Les lectures des sections Roadmap, Gates et Jalons de la page d’un portefeuille (L54), pour les specs qui les
 * exercent : roadmap consolidée (`GET /v1/portfolios/:clé/roadmap` — trois projets comme la maquette : SAT1 daté
 * avec phases, revues, versions et une baseline « Préparation CDR » (écart +3 j ouvrés, fin calculée au-delà), CRY1
 * en gate, SOL1 non planifié ; `?includeClosed=1` ajoute le projet clos SAT2, `?baseline=…` change la baseline de
 * SAT1), tableau de passage (`…/gates` — deux gates) et tendance des jalons (`…/milestone-trend/:projet` — SAT1 a
 * deux séries dont la fin prévue glisse de 14 j, les autres projets sont sans historique). Les lectures GET sont
 * consignées (avec leur requête).
 */
export async function stubRoadmap(page: Page, key = 'obs'): Promise<{ gets: string[] }> {
  const calls = { gets: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const phaseRow = (over: Record<string, unknown>) => ({
    key: 'cdr',
    name: 'CDR',
    review: 'CDR',
    offTemplate: false,
    current: true,
    plannedStart: '2026-04-03',
    plannedEnd: '2026-12-10',
    reviewPlannedOn: '2026-12-10',
    reviewHeldOn: null,
    decision: null,
    undated: false,
    heldLate: false,
    ...over,
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/roadmap(\\?.*)?$`), (route) => {
    read(route);
    const params = new URL(route.request().url()).searchParams;
    const includeClosed =
      params.get('includeClosed') === '1' || params.get('includeClosed') === 'true';
    const baseline = params.get('baseline');
    const projects = [
      {
        key: 'SAT1',
        name: 'Logiciel de vol — observation',
        lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
        plannedStart: '2026-01-12',
        plannedEnd: '2027-06-30',
        calculatedEnd: '2027-07-09',
        baseline:
          baseline === 'Avant gel'
            ? { name: 'Avant gel', end: '2027-06-19', gapDays: 9 }
            : { name: 'Préparation CDR', end: '2027-06-26', gapDays: 3 },
        phases: [
          phaseRow({
            key: 'pdr',
            name: 'PDR',
            review: 'PDR',
            current: false,
            plannedStart: '2026-01-12',
            plannedEnd: '2026-04-02',
            reviewPlannedOn: '2026-04-02',
            reviewHeldOn: '2026-04-03',
            decision: 'go',
            heldLate: true,
          }),
          phaseRow({}),
          phaseRow({
            key: 'hors',
            name: 'Hors gabarit',
            review: '',
            offTemplate: true,
            current: false,
            plannedStart: null,
            plannedEnd: null,
            reviewPlannedOn: null,
            reviewHeldOn: null,
            undated: true,
          }),
        ],
        releases: [
          { name: 'V1.4', startsOn: '2026-09-01', endsOn: '2026-09-20', state: 'released' },
          { name: 'V2.0 banc', startsOn: '2027-03-01', endsOn: '2027-03-15', state: 'planned' },
        ],
        unscheduled: false,
      },
      {
        key: 'CRY1',
        name: 'Boîtier de coupure SDLS',
        lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
        plannedStart: '2026-02-02',
        plannedEnd: '2027-01-30',
        calculatedEnd: '2027-02-20',
        baseline: null,
        phases: [
          phaseRow({
            key: 'srr',
            name: 'SRR',
            review: 'SRR',
            plannedStart: '2026-02-02',
            plannedEnd: '2026-12-16',
            reviewPlannedOn: '2026-12-16',
          }),
        ],
        releases: [],
        unscheduled: false,
      },
      {
        key: 'SOL1',
        name: 'Segment sol — contrôle mission',
        lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
        plannedStart: null,
        plannedEnd: null,
        calculatedEnd: null,
        baseline: null,
        phases: [],
        releases: [],
        unscheduled: true,
      },
    ];
    if (includeClosed)
      projects.push({
        key: 'SAT2',
        name: 'Charge utile — imageur',
        lifecycle: { key: 'completed', name: 'Terminé', category: 'closed' },
        plannedStart: '2025-01-06',
        plannedEnd: '2026-05-29',
        calculatedEnd: null,
        baseline: null,
        phases: [],
        releases: [],
        unscheduled: false,
      });
    return json(route, {
      portfolio: { key, name: 'Observation' },
      projects,
      baselines: ['Préparation CDR', 'Avant gel'],
      hiddenByState: includeClosed ? 0 : 1,
    });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/gates(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      rows: [
        {
          project: 'SAT1',
          name: 'Logiciel de vol — observation',
          phase: 'cdr',
          phaseName: 'CDR',
          review: 'CDR',
          reviewPlannedOn: '2026-12-10',
          reviewHeldOn: null,
          decision: null,
          canAdvance: false,
          criteria: { total: 5, met: 3, manualPending: 1, automaticRemaining: 1 },
        },
        {
          project: 'CRY1',
          name: 'Boîtier de coupure SDLS',
          phase: 'srr',
          phaseName: 'SRR',
          review: 'SRR',
          reviewPlannedOn: '2026-12-16',
          reviewHeldOn: '2026-12-16',
          decision: 'go',
          canAdvance: true,
          criteria: { total: 4, met: 4, manualPending: 0, automaticRemaining: 0 },
        },
      ],
    });
  });
  await page.route(
    new RegExp(`\\/v1\\/portfolios/${key}\\/milestone-trend\\/[^/]+(\\?.*)?$`),
    (route) => {
      read(route);
      const project = new URL(route.request().url()).pathname.split('/').pop()!;
      return json(
        route,
        project === 'SAT1'
          ? {
              series: [
                {
                  phase: 'cdr',
                  field: 'planned_end',
                  points: [
                    { at: '2026-09-01', planned: '2026-12-10' },
                    { at: '2026-10-15', planned: '2026-12-17' },
                    { at: '2026-11-20', planned: '2026-12-24' },
                  ],
                },
                {
                  phase: 'cdr',
                  field: 'review_planned_on',
                  points: [
                    { at: '2026-09-01', planned: '2026-12-10' },
                    { at: '2026-11-20', planned: '2026-12-10' },
                  ],
                },
              ],
            }
          : { series: [] },
      );
    },
  );
  return calls;
}

/**
 * Les lectures et écritures des sections Instantanés et Revues de la page d’un portefeuille (L55), pour les specs
 * qui les exercent : instantanés (`GET /v1/portfolios/:clé/snapshots` — trois instantanés comme la maquette : un de
 * revue, un manuel « Avant comité », un hebdomadaire « 2026-W48 » ; `…/snapshots/:id` — le détail figé avec cinq
 * lignes et ses totaux ; `…/snapshots/compare?a=…&b=…` — les écarts quand `a` est le manuel et `b` celui de revue :
 * SAT1 et CRY1 modifiés, BSP1 retiré, SOL1 inchangé ; `POST …/snapshots` — prise d’un instantané manuel ;
 * `PUT …/snapshot-retention` — écho), rétention de l’organisation (`GET /v1/ppm-settings` re-posé avec les durées),
 * revues (`GET …/reviews` — une tenue et un brouillon ; `GET …/reviews/:id` — le dossier : la revue et son instantané
 * figé ; `POST …/reviews` — création ; `PATCH …/reviews/:id` — tenue). Les lectures GET sont consignées (avec leur
 * requête), les écritures dans `writes` (méthode + adresse). Les routes sont posées dans l’ordre de priorité inverse
 * (la dernière posée gagne) : racine, puis `/:id`, puis `/compare`.
 */
export async function stubRevues(
  page: Page,
  key = 'obs',
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const line = (over: Record<string, unknown>) => ({
    key: 'SAT1',
    name: 'Logiciel de vol — observation',
    lifecycle: 'in_progress',
    health: 'ok',
    computedHealth: 'ok',
    overridden: false,
    declaredHealth: null,
    gap: false,
    phase: 'cdr',
    plannedEnd: '2027-06-30',
    nextReview: '2026-12-10',
    progress: 87,
    open: 30,
    late: 2,
    blocked: 0,
    maxRisk: null,
    ...over,
  });
  const snapshots = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'review',
      period: null,
      label: 'Revue du 12 déc.',
      takenAt: '2026-12-12T14:00:00.000Z',
      takenBy: 'Pierre',
      projects: 5,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      kind: 'manual',
      period: null,
      label: 'Avant comité',
      takenAt: '2026-11-28T09:30:00.000Z',
      takenBy: 'Pierre',
      projects: 5,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'weekly',
      period: '2026-W48',
      label: '',
      takenAt: '2026-11-24T08:00:00.000Z',
      takenBy: 'système',
      projects: 4,
    },
  ];
  const detail = {
    ...snapshots[0],
    lines: [
      line({ health: 'attention', computedHealth: 'ok', overridden: true, maxRisk: 16 }),
      line({
        key: 'SOL1',
        name: 'Segment sol — contrôle mission',
        phase: 'pdr',
        nextReview: '2027-01-28',
        plannedEnd: null,
        progress: 72,
        open: 12,
        late: 0,
      }),
      line({
        key: 'CRY1',
        name: 'Boîtier de coupure SDLS',
        health: 'critical',
        computedHealth: 'critical',
        declaredHealth: 'attention',
        gap: true,
        phase: 'srr',
        nextReview: '2026-12-16',
        plannedEnd: null,
        progress: 41,
        open: 20,
        late: 3,
        blocked: 4,
        maxRisk: 20,
      }),
      line({
        key: 'BSP1',
        name: 'BSP Linux embarqué Zynq',
        health: 'ok',
        computedHealth: 'attention',
        phase: 'qr',
        nextReview: '2027-03-03',
        plannedEnd: null,
        progress: 94,
        open: 5,
      }),
      line({
        key: 'SAT2',
        name: 'Charge utile — imageur',
        phase: 'srr',
        nextReview: '2027-04-14',
        plannedEnd: null,
        progress: 63,
        open: 8,
        maxRisk: 12,
      }),
    ],
    totals: {
      projects: 5,
      byHealth: { ok: 3, attention: 1, critical: 1 },
      late: 5,
      blocked: 4,
      open: 75,
      progress: 72,
    },
  };
  const reviews = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      heldOn: '2026-12-12',
      state: 'held',
      summary: 'CDR tenue : go avec réserves sur SAT1.',
      snapshotId: snapshots[0].id,
      createdBy: 'Pierre',
      createdAt: '2026-12-12T14:00:00.000Z',
    },
    {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      heldOn: '2027-01-15',
      state: 'draft',
      summary: '',
      snapshotId: snapshots[1].id,
      createdBy: 'Pierre',
      createdAt: '2026-12-20T10:00:00.000Z',
    },
  ];
  // Instantanés : racine (liste GET + prise POST), puis `/:id` (détail), puis `/compare` (posée après pour l'emporter).
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/snapshots$`), (route) => {
    if (route.request().method() === 'POST') {
      write(route);
      return json(
        route,
        {
          id: '44444444-4444-4444-8444-444444444444',
          kind: 'manual',
          period: null,
          label: '',
          takenAt: '2026-12-20T12:00:00.000Z',
          takenBy: 'Admin Dev',
          projects: 5,
          created: true,
        },
        201,
      );
    }
    read(route);
    return json(route, snapshots);
  });
  await page.route(
    new RegExp(`\\/v1\\/portfolios/${key}\\/snapshots\\/[^/]+(\\?.*)?$`),
    (route) => {
      read(route);
      return json(route, detail);
    },
  );
  await page.route(
    new RegExp(`\\/v1\\/portfolios/${key}\\/snapshots\\/compare(\\?.*)?$`),
    (route) => {
      read(route);
      const params = new URL(route.request().url()).searchParams;
      const a = params.get('a');
      const b = params.get('b');
      if (a === snapshots[1].id && b === snapshots[0].id)
        return json(route, {
          from: snapshots[1],
          to: snapshots[0],
          changes: [
            {
              key: 'SAT1',
              name: 'Logiciel de vol — observation',
              change: 'changed',
              health: { from: 'ok', to: 'attention' },
              phase: { from: 'cdr', to: 'cdr' },
              plannedEnd: { from: '2027-06-30', to: '2027-07-15' },
              late: { from: 0, to: 2 },
              progress: { from: 84, to: 87 },
            },
            {
              key: 'CRY1',
              name: 'Boîtier de coupure SDLS',
              change: 'changed',
              health: { from: 'attention', to: 'critical' },
              phase: { from: 'srr', to: 'srr' },
              plannedEnd: { from: null, to: null },
              late: { from: 3, to: 3 },
              progress: { from: 38, to: 41 },
            },
            {
              key: 'SOL1',
              name: 'Segment sol — contrôle mission',
              change: 'same',
              health: { from: 'ok', to: 'ok' },
              phase: { from: 'pdr', to: 'pdr' },
              plannedEnd: { from: null, to: null },
              late: { from: 0, to: 0 },
              progress: { from: 72, to: 72 },
            },
            {
              key: 'BSP1',
              name: 'BSP Linux embarqué Zynq',
              change: 'removed',
              health: { from: 'attention', to: null },
              phase: { from: 'qr', to: null },
              plannedEnd: { from: null, to: null },
              late: { from: 0, to: null },
              progress: { from: 90, to: null },
            },
          ],
        });
      return json(route, { from: snapshots[2], to: snapshots[2], changes: [] });
    },
  );
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/snapshot-retention$`), (route) => {
    write(route);
    return json(route, { weeks: 12, reviewMonths: 120 });
  });
  // La rétention de l’organisation, pour préremplir la modale (la dernière route posée gagne).
  await page.route('**/v1/ppm-settings', (route) =>
    json(route, {
      workdayMinutes: 468,
      snapshotFrequency: 'weekly',
      snapshotWeeklyRetentionWeeks: 12,
      snapshotReviewRetentionMonths: 120,
      overloadPercent: 110,
      statusNoteStaleDays: 21,
    }),
  );
  // Revues : racine (liste GET + création POST), puis `/:id` (dossier GET + tenue PATCH).
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/reviews(\\?.*)?$`), (route) => {
    if (route.request().method() === 'POST') {
      write(route);
      return json(route, reviews[1], 201);
    }
    read(route);
    return json(route, reviews);
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/reviews\\/[^/]+(\\?.*)?$`), (route) => {
    if (route.request().method() === 'PATCH') {
      write(route);
      return json(route, { ...reviews[1], state: 'held' });
    }
    read(route);
    const id = new URL(route.request().url()).pathname.split('/').pop()!;
    const review = reviews.find((r) => r.id === id) ?? reviews[0];
    return json(route, { review, portfolio: { key, name: 'Observation' }, snapshot: detail });
  });
  return calls;
}

/**
 * Ce que lisent et écrivent les sections Actions et Décisions du portefeuille (L56), posé après `stubApi` :
 * le suivi des actions (`GET …/actions` : trois projets, trois retards) et le journal des décisions
 * (`GET …/decisions[?project=&kind=]`, filtré par la requête ; `POST …/decisions` crée ; `POST …/decisions/:id/apply`
 * applique le changement chiffré). Lectures et écritures consignées (`gets` avec la requête, `writes`).
 */
export async function stubGouvernance(
  page: Page,
  key = 'obs',
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const decisions = [
    {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      project: 'CRY1',
      kind: 'change',
      rationale: 'Avenant pour recaler le fournisseur crypto',
      conditions: 'livraison du banc avant le SRR',
      owner: 'Bruno',
      dueOn: '2027-01-30',
      reviewId: null,
      costDelta: 45000,
      scheduleDeltaDays: 15,
      budgetCategory: 'opex',
      appliedAt: null,
      decidedBy: 'Pierre',
      decidedAt: '2026-12-18T10:00:00.000Z',
      proposedState: null,
    },
    {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      project: 'SAT1',
      kind: 'suspend',
      rationale: 'Suspension pendant la revue CDR',
      conditions: '',
      owner: null,
      dueOn: null,
      reviewId: null,
      costDelta: null,
      scheduleDeltaDays: null,
      budgetCategory: null,
      appliedAt: null,
      decidedBy: 'Pierre',
      decidedAt: '2026-12-12T15:00:00.000Z',
      proposedState: 'on_hold',
    },
  ];
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/actions(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      projects: [
        { project: 'CRY1', open: 4, late: 2, closed: 7 },
        { project: 'SAT1', open: 3, late: 1, closed: 12 },
        { project: 'SOL1', open: 2, late: 0, closed: 5 },
      ],
      overdue: [
        { key: 'CRY1-ACT-0007', project: 'CRY1', due: '2026-11-30', assignee: 'Léa' },
        { key: 'SAT1-ACT-0003', project: 'SAT1', due: '2026-12-05', assignee: null },
        { key: 'CRY1-ACT-0002', project: 'CRY1', due: '2026-12-10', assignee: 'Bruno' },
      ],
    });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/decisions(\\?.*)?$`), (route) => {
    if (route.request().method() === 'POST') {
      write(route);
      const body = route.request().postDataJSON() as Record<string, unknown>;
      return json(
        route,
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          project: body['project'] ?? 'SAT1',
          kind: body['kind'] ?? 'continue',
          rationale: body['rationale'] ?? '',
          conditions: body['conditions'] ?? '',
          owner: body['owner'] ?? null,
          dueOn: body['dueOn'] ?? null,
          reviewId: null,
          costDelta: body['costDelta'] ?? null,
          scheduleDeltaDays: body['scheduleDeltaDays'] ?? null,
          budgetCategory: body['budgetCategory'] ?? null,
          appliedAt: null,
          decidedBy: 'Admin Dev',
          decidedAt: '2026-12-20T12:00:00.000Z',
          proposedState:
            body['kind'] === 'suspend'
              ? 'on_hold'
              : body['kind'] === 'stop'
                ? 'cancelled'
                : body['kind'] === 'close'
                  ? 'completed'
                  : null,
        },
        201,
      );
    }
    read(route);
    const params = new URL(route.request().url()).searchParams;
    const project = params.get('project');
    const kind = params.get('kind');
    return json(
      route,
      decisions.filter(
        (d) => (project === null || d.project === project) && (kind === null || d.kind === kind),
      ),
    );
  });
  await page.route(
    new RegExp(`\\/v1\\/portfolios/${key}\\/decisions\\/[^/]+\\/apply(\\?.*)?$`),
    (route) => {
      write(route);
      const id = new URL(route.request().url()).pathname.split('/').slice(-2)[0]!;
      if (id === decisions[0]!.id)
        return json(route, { ...decisions[0], appliedAt: '2026-12-20T12:00:00.000Z' });
      return json(route, { error: 'not found' }, 404);
    },
  );
  return calls;
}

/**
 * Les lectures et écritures des sections L57 du portefeuille (dépendances, objectifs, scoring, scénarios,
 * valeur acquise) : `GET …/dependencies`, `POST /v1/dependencies`, `DELETE /v1/dependencies/:id`,
 * `POST …/dependencies/propagate`, `GET …/objectives`, `POST /v1/objectives`, `POST …/objectives/:key/projects`,
 * `GET …/ranking[?version=]`, `POST …/scoring-model`, `POST …/scores`, `GET …/scenarios`,
 * `GET …/scenarios/:id/evaluate`, `GET …/earned-value`. GET et écritures consignés.
 */
export async function stubPrioritization(
  page: Page,
  key = 'obs',
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const graph = {
    projects: ['SAT1', 'CRY1', 'SOL1'],
    links: [
      {
        id: 'aaaaaaa1-0000-4000-8000-000000000001',
        from: { key: 'SAT1-REQ-0001', project: 'SAT1' },
        to: { key: 'CRY1-REQ-0002', project: 'CRY1' },
        lagDays: 5,
        slackDays: 3,
        critical: false,
      },
      {
        id: 'aaaaaaa2-0000-4000-8000-000000000002',
        from: { key: 'SOL1-REQ-0001', project: 'SOL1' },
        to: { key: 'SAT1-REQ-0009', project: 'SAT1' },
        lagDays: 0,
        slackDays: 0,
        critical: true,
      },
      {
        id: 'aaaaaaa3-0000-4000-8000-000000000003',
        from: { key: 'CRY1-TSK-0003', project: 'CRY1' },
        to: { key: 'SOL1-REQ-0004', project: 'SOL1' },
        lagDays: -2,
        slackDays: -1,
        critical: true,
      },
    ],
    matrix: [
      { from: 'SAT1', to: 'CRY1', count: 1, critical: 0 },
      { from: 'SOL1', to: 'SAT1', count: 1, critical: 1 },
      { from: 'CRY1', to: 'SOL1', count: 1, critical: 1 },
    ],
  };
  const ranking = {
    model: {
      id: 'mmmmmmmm-0000-4000-8000-000000000001',
      version: 2,
      createdAt: '2026-11-02T09:00:00.000Z',
      criteria: [
        {
          key: 'valeur',
          label: 'Valeur métier',
          weight: 3,
          scaleMin: 0,
          scaleMax: 10,
          direction: 'higher',
        },
        { key: 'risque', label: 'Risque', weight: 2, scaleMin: 0, scaleMax: 5, direction: 'lower' },
      ],
    },
    requests: [
      {
        key: 'SAT1-DEM-0003',
        project: 'SAT1',
        title: 'Imageur multispectral',
        score: 86.67,
        completeness: 100,
        incomplete: false,
        contributions: [
          { criterion: 'valeur', points: 60 },
          { criterion: 'risque', points: 26.67 },
        ],
        converted: null,
        decisionDays: null,
      },
      {
        key: 'CRY1-DEM-0001',
        project: 'CRY1',
        title: 'Coupure redondante SDLS',
        score: 53.33,
        completeness: 100,
        incomplete: false,
        contributions: [
          { criterion: 'valeur', points: 40 },
          { criterion: 'risque', points: 13.33 },
        ],
        converted: 'converted',
        decisionDays: 12,
      },
      {
        key: 'SOL1-DEM-0002',
        project: 'SOL1',
        title: 'Station sol autonome',
        score: null,
        completeness: 0,
        incomplete: true,
        contributions: [],
        converted: 'refused',
        decisionDays: 30,
      },
    ],
  };
  const scenarios = [
    {
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Fournisseur crypto en retard',
      author: 'Pierre',
      createdAt: '2026-12-15T10:00:00.000Z',
      changeCount: 1,
    },
    {
      id: '77777777-7777-4777-8777-777777777777',
      name: 'Allocation de l’équipe bord sur CRY1',
      author: 'Admin Dev',
      createdAt: '2026-12-18T14:00:00.000Z',
      changeCount: 2,
    },
  ];
  const evaluation = {
    scenario: {
      id: scenarios[0]!.id,
      name: scenarios[0]!.name,
      author: 'Pierre',
      createdAt: '2026-12-15T10:00:00.000Z',
      changes: [{ kind: 'shift_ticket', ticket: 'CRY1-REQ-0002', shiftDays: 10 }],
    },
    result: {
      shifts: [
        {
          ticket: 'CRY1-REQ-0002',
          shiftDays: 10,
          impacts: [
            {
              key: 'SOL1-REQ-0004',
              project: 'SOL1',
              shiftDays: 10,
              newStart: '2027-01-20',
              newEnd: '2027-02-15',
            },
          ],
        },
      ],
      capacity: [
        {
          team: 'bord',
          project: 'CRY1',
          periods: [
            {
              period: '2027-01',
              capacityMinutes: 9360,
              before: 7800,
              after: 8800,
              beforeLevel: 83,
              afterLevel: 94,
            },
          ],
        },
      ],
      budget: [
        {
          project: 'CRY1',
          budget: 500000,
          eacBefore: 480000,
          varianceBefore: 20000,
          varianceAfter: 8000,
          amount: -12000,
        },
      ],
    },
  };
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/dependencies(\\?.*)?$`), (route) => {
    read(route);
    return json(route, graph);
  });
  await page.route(/\/v1\/dependencies(\?.*)?$/, (route) => {
    write(route);
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const from = String(body['from'] ?? '');
    const to = String(body['to'] ?? '');
    return json(
      route,
      {
        id: '55555555-5555-4555-8555-555555555555',
        from: { key: from, project: from.split('-')[0] ?? '' },
        to: { key: to, project: to.split('-')[0] ?? '' },
        lagDays: typeof body['lagDays'] === 'number' ? body['lagDays'] : 0,
        slackDays: null,
        critical: false,
      },
      201,
    );
  });
  await page.route(/\/v1\/dependencies\/[^/]+$/, (route) => {
    write(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/dependencies\/propagate(\?.*)?$/, (route) => {
    write(route);
    return json(route, {
      origin: 'SAT1-REQ-0001',
      shiftDays: 5,
      impacts: [
        {
          key: 'CRY1-REQ-0002',
          project: 'CRY1',
          shiftDays: 5,
          newStart: '2027-01-12',
          newEnd: '2027-02-02',
        },
        {
          key: 'SOL1-REQ-0004',
          project: 'SOL1',
          shiftDays: 2,
          newStart: '2027-01-20',
          newEnd: null,
        },
      ],
    });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/objectives(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      objectives: [
        { key: 'croissance', name: 'Croissance du segment observation' },
        { key: 'fiabilite', name: 'Fiabilité des systèmes embarqués' },
      ],
      projects: ['SAT1', 'CRY1'],
      links: [
        { objective: 'croissance', project: 'SAT1', weight: 3 },
        { objective: 'fiabilite', project: 'CRY1', weight: 2 },
        { objective: 'croissance', project: 'CRY1', weight: 1 },
      ],
      unlinked: ['SOL1'],
    });
  });
  await page.route(/\/v1\/objectives$/, (route) => {
    write(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/objectives\/[^/]+\/projects$/, (route) => {
    write(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/ranking(\\?.*)?$`), (route) => {
    read(route);
    const version = new URL(route.request().url()).searchParams.get('version');
    if (version === '1')
      return json(route, {
        model: { ...ranking.model, version: 1, criteria: ranking.model.criteria.slice(0, 1) },
        requests: ranking.requests.map((r) => ({
          ...r,
          score: r.score === null ? null : Math.round(r.score / 2),
          contributions: r.contributions.slice(0, 1),
        })),
      });
    return json(route, ranking);
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/scoring-model$`), (route) => {
    write(route);
    return json(route, { ...ranking.model, version: ranking.model.version + 1 }, 201);
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/scores$`), (route) => {
    write(route);
    return route.fulfill({ status: 204 });
  });
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/scenarios(\\?.*)?$`), (route) => {
    read(route);
    return json(route, scenarios);
  });
  await page.route(
    new RegExp(`\\/v1\\/portfolios/${key}\\/scenarios\\/[^/]+\\/evaluate(\\?.*)?$`),
    (route) => {
      read(route);
      return json(route, evaluation);
    },
  );
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/earned-value(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      rows: [
        {
          project: 'SAT1',
          name: 'Logiciel de vol — observation',
          bac: 800000,
          pv: 400000,
          ev: 696000,
          ac: 650000,
          cpi: 1.07,
          spi: 1.74,
          quadrant: 'on_track',
        },
        {
          project: 'CRY1',
          name: 'Boîtier de coupure SDLS',
          bac: 500000,
          pv: 300000,
          ev: 205000,
          ac: 260000,
          cpi: 0.79,
          spi: 0.68,
          quadrant: 'late_over_budget',
        },
        {
          project: 'SOL1',
          name: 'Segment sol — contrôle mission',
          bac: 600000,
          pv: 200000,
          ev: 144000,
          ac: 137000,
          cpi: 1.05,
          spi: 0.72,
          quadrant: 'late_under_budget',
        },
        {
          project: 'BSP1',
          name: 'BSP Linux embarqué Zynq',
          bac: 300000,
          pv: 0,
          ev: 0,
          ac: 0,
          cpi: null,
          spi: null,
          quadrant: 'unknown',
        },
      ],
    });
  });
  return calls;
}

/**
 * Demandes et journal d'usage (L58), posé après `stubApi` (la dernière route posée gagne) : le classement
 * `GET /v1/portfolios/:key/ranking` (trois demandes : une ouverte, une convertie, une refusée), les écritures
 * `POST /v1/requests/:ticket/convert` et `POST /v1/requests/:ticket/refuse` (décision rendue ; la clé de projet
 * `DEJA` répond 409 « déjà décidée » pour exercer l'échec dans la modale), et le journal d'usage
 * `GET /v1/portfolios/usage?days=…`. Lectures et écritures consignées.
 */
export async function stubDemandes(
  page: Page,
  key = 'obs',
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const ranking = {
    model: null,
    requests: [
      {
        key: 'SAT1-DEM-0003',
        project: 'SAT1',
        title: 'Imageur multispectral',
        score: 86.67,
        completeness: 100,
        incomplete: false,
        contributions: [{ criterion: 'valeur', points: 60 }],
        converted: null,
        decisionDays: null,
      },
      {
        key: 'CRY1-DEM-0001',
        project: 'CRY1',
        title: 'Coupure redondante SDLS',
        score: 53.33,
        completeness: 100,
        incomplete: false,
        contributions: [{ criterion: 'valeur', points: 40 }],
        converted: 'converted',
        decisionDays: 12,
      },
      {
        key: 'SOL1-DEM-0002',
        project: 'SOL1',
        title: 'Station sol autonome',
        score: null,
        completeness: 0,
        incomplete: true,
        contributions: [],
        converted: 'refused',
        decisionDays: 30,
      },
    ],
  };
  const usage = {
    rows: [
      { day: '2026-12-20', role: 'pmo', route: 'health', hits: 4 },
      { day: '2026-12-20', role: 'director', route: 'summary', hits: 2 },
      { day: '2026-12-20', role: 'admin', route: 'list', hits: 1 },
      { day: '2026-12-19', role: 'pmo', route: 'detail', hits: 3 },
      { day: '2026-12-19', role: 'pm', route: 'health', hits: 5 },
      { day: '2026-12-18', role: 'director', route: 'health_csv', hits: 1 },
    ],
  };
  await page.route(new RegExp(`\\/v1\\/portfolios/${key}\\/ranking(\\?.*)?$`), (route) => {
    read(route);
    return json(route, ranking);
  });
  await page.route(/\/v1\/requests\/[^/]+\/convert$/, (route) => {
    write(route);
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const ticket = new URL(route.request().url()).pathname.split('/')[3]!;
    if (body['project'] === 'DEJA')
      return json(
        route,
        { error: 'conflict', message: `La demande ${ticket} est déjà convertie.` },
        409,
      );
    return json(route, {
      ticket,
      outcome: 'converted',
      project: body['project'] ?? null,
      template: body['template'] ?? null,
      reason: '',
    });
  });
  await page.route(/\/v1\/requests\/[^/]+\/refuse$/, (route) => {
    write(route);
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const ticket = new URL(route.request().url()).pathname.split('/')[3]!;
    return json(route, {
      ticket,
      outcome: 'refused',
      project: null,
      template: null,
      reason: body['reason'] ?? '',
    });
  });
  await page.route(/\/v1\/portfolios\/usage(\?.*)?$/, (route) => {
    read(route);
    return json(route, usage);
  });
  return calls;
}

/**
 * Ce que lisent et écrivent les écrans Charge et Capacité (L59), pour les specs qui les exercent :
 * `GET /v1/teams`, `GET /v1/teams/:key`, `GET /v1/teams/:key/load`, `GET /v1/capacity?…`,
 * `GET/POST/DELETE /v1/capacity/availability`, `GET/POST/DELETE /v1/capacity/absences`, `GET /v1/users`,
 * `GET/POST/DELETE /v1/projects/:p/allocations`, `POST/PATCH/DELETE /v1/teams…`, `PUT/DELETE …/members/:subject`.
 * Les lectures GET et les écritures sont consignées. Une équipe « plateforme » avec deux membres, une charge,
 * une vue de capacité à deux périodes, une disponibilité, une absence et deux allocations (ARI).
 */
export async function stubCapacity(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const teams = [
    {
      key: 'plateforme',
      name: 'Plateforme',
      description: 'Équipe plateforme',
      members: 2,
      managers: ['Pierre'],
    },
    { key: 'segment-sol', name: 'Segment sol', description: '', members: 1, managers: [] },
  ];
  const load = {
    team: { key: 'plateforme', name: 'Plateforme' },
    members: [
      {
        subject: 'u2',
        name: 'Ada',
        role: 'member',
        open: 9,
        late: 2,
        remaining: 21,
        byProject: [
          { project: 'ARI', open: 6 },
          { project: 'NOVA', open: 3 },
        ],
      },
      {
        subject: 'u1',
        name: 'Pierre',
        role: 'manager',
        open: 3,
        late: 0,
        remaining: 5,
        byProject: [{ project: 'ARI', open: 3 }],
      },
    ],
    totals: { open: 12, late: 2, remaining: 26 },
    average: 6,
  };
  const view = {
    granularity: 'month',
    overloadPercent: 110,
    workdayMinutes: 468,
    periods: [
      { key: '2026-01', from: '2026-01-01', to: '2026-01-31' },
      { key: '2026-02', from: '2026-02-01', to: '2026-02-28' },
    ],
    people: [
      {
        subject: 'u1',
        name: 'Pierre',
        teams: ['plateforme'],
        cells: [
          {
            period: '2026-01',
            capacityMinutes: 9360,
            loadMinutes: 4680,
            level: 'normal',
            projects: [{ project: 'ARI', minutes: 4680 }],
          },
          {
            period: '2026-02',
            capacityMinutes: 9360,
            loadMinutes: 4680,
            level: 'normal',
            projects: [{ project: 'ARI', minutes: 4680 }],
          },
        ],
      },
      {
        subject: 'u2',
        name: 'Ada',
        teams: ['plateforme'],
        cells: [
          {
            period: '2026-01',
            capacityMinutes: 9360,
            loadMinutes: 2808,
            level: 'free',
            projects: [{ project: 'ARI', minutes: 2808 }],
          },
          {
            period: '2026-02',
            capacityMinutes: 9360,
            loadMinutes: 10296,
            level: 'tight',
            projects: [{ project: 'ARI', minutes: 10296 }],
          },
        ],
      },
    ],
    teams: [
      {
        team: 'plateforme',
        name: 'Plateforme',
        cells: [
          {
            period: '2026-01',
            capacityMinutes: 18720,
            nominativeMinutes: 7488,
            genericMinutes: 0,
            freeMinutes: 11232,
            level: 'free',
          },
          {
            period: '2026-02',
            capacityMinutes: 18720,
            nominativeMinutes: 10296,
            genericMinutes: 4680,
            freeMinutes: 3744,
            level: 'tight',
          },
        ],
        needs: [{ roleLabel: 'Développeur', minutes: [0, 4680] }],
      },
    ],
    bottlenecks: [
      {
        team: 'plateforme',
        name: 'Plateforme',
        period: '2026-02',
        saturationPercent: 80,
        projects: [
          { project: 'ARI', minutes: 10296 },
          { project: 'NOVA', minutes: 4680 },
        ],
      },
    ],
  };
  const availability = [
    { id: 'av1', subject: 'u1', from: '2026-02-01', to: null, ratio: 0.8, workdayMinutes: 432 },
  ];
  const absences = [
    {
      id: 'ab1',
      subject: 'u1',
      from: '2026-03-02',
      to: '2026-03-06',
      halfDay: false,
      kind: 'leave',
    },
  ];
  const users = [
    { subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' },
    { subject: 'u2', username: 'user.dev', displayName: 'User Dev' },
  ];
  const allocations = [
    {
      id: 'a1',
      project,
      subject: 'u2',
      team: null,
      roleLabel: null,
      from: '2026-01-05',
      to: null,
      fte: 0.5,
    },
    {
      id: 'a2',
      project,
      subject: null,
      team: 'plateforme',
      roleLabel: 'Développeur',
      from: '2026-02-01',
      to: '2026-06-30',
      fte: 2,
    },
  ];
  await page.route(/\/v1\/teams\/[^/]+\/load$/, (route) => {
    read(route);
    return json(route, load);
  });
  await page.route(/\/v1\/teams\/[^/]+\/members\/[^/]+$/, (route) => {
    write(route);
    return route.request().method() === 'PUT'
      ? json(route, { key: 'plateforme', name: 'Plateforme', description: '', members: [] })
      : json(route, {});
  });
  await page.route(/\/v1\/teams\/[^/]+$/, (route) => {
    const method = route.request().method();
    const url = new URL(route.request().url());
    if (method === 'GET') {
      read(route);
      const key = url.pathname.split('/')[3]!;
      return json(route, {
        key,
        name: teams.find((t) => t.key === key)?.name ?? key,
        description: '',
        members: [
          { subject: 'u1', name: 'Pierre', role: 'manager' },
          { subject: 'u2', name: 'Ada', role: 'member' },
        ],
      });
    }
    write(route);
    return method === 'DELETE'
      ? json(route, {})
      : json(route, { key: 'plateforme', name: 'Plateforme', description: '', members: [] });
  });
  await page.route(/\/v1\/teams$/, (route) => {
    if (route.request().method() === 'POST') {
      write(route);
      const body = route.request().postDataJSON() as { key?: string; name?: string };
      return json(
        route,
        { key: body['key'] ?? 'x', name: body['name'] ?? '', description: '', members: [] },
        201,
      );
    }
    read(route);
    return json(route, teams);
  });
  await page.route(/\/v1\/capacity(\?.*)?$/, (route) => {
    read(route);
    return json(route, view);
  });
  await page.route(/\/v1\/capacity\/availability(\?.*)?$/, (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      read(route);
      return json(route, availability);
    }
    write(route);
    return method === 'POST' ? json(route, availability[0], 201) : json(route, {});
  });
  await page.route(/\/v1\/capacity\/availability\/[^/]+$/, (route) => {
    write(route);
    return json(route, {});
  });
  await page.route(/\/v1\/capacity\/absences(\?.*)?$/, (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      read(route);
      return json(route, absences);
    }
    write(route);
    return method === 'POST' ? json(route, absences[0], 201) : json(route, {});
  });
  await page.route(/\/v1\/capacity\/absences\/[^/]+$/, (route) => {
    write(route);
    return json(route, {});
  });
  await page.route(/\/v1\/users$/, (route) => {
    read(route);
    return json(route, users);
  });
  await page.route(/\/v1\/projects\/[^/]+\/allocations$/, (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      read(route);
      return json(route, allocations);
    }
    write(route);
    return method === 'POST' ? json(route, allocations[0], 201) : json(route, {});
  });
  await page.route(/\/v1\/projects\/[^/]+\/allocations\/[^/]+$/, (route) => {
    write(route);
    return json(route, {});
  });
  return calls;
}

/**
 * Ce que lit et écrit l'écran Finances (`/finances?onglet=categories|taux|projet`, L60) : catégories
 * (`GET/PUT /v1/finance/categories`), taux (`GET/POST /v1/finance/rates`), comptes (`GET /v1/users`), budget
 * (`POST /v1/finance/budget`), engagements (`POST /v1/finance/commitments`) et finances du projet
 * (`GET /v1/finance/projects/:p`, qui surclasse le 404 par défaut posé par `stubApi`). Lectures et écritures
 * consignées ; à poser après `stubApi` (la dernière route posée gagne).
 */
export async function stubFinance(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const categories = [
    { key: 'dev', name: 'Développement', kind: 'internal' },
    { key: 'licences', name: 'Licences', kind: 'license' },
  ];
  const rates = [
    { subject: 'u2', roleLabel: null, hourlyRate: 75, validFrom: '2026-01-01' },
    { subject: null, roleLabel: 'Développeur', hourlyRate: 60, validFrom: '2025-06-01' },
  ];
  const users = [
    { subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' },
    { subject: 'u2', username: 'user.dev', displayName: 'User Dev' },
  ];
  const finance = {
    project,
    lines: [
      {
        category: 'dev',
        budget: 100000,
        committed: 60000,
        actual: 45000,
        forecast: 30000,
        eac: 75000,
        variance: 25000,
      },
      {
        category: 'licences',
        budget: 10000,
        committed: 8000,
        actual: 12000,
        forecast: 0,
        eac: 12000,
        variance: -2000,
      },
    ],
    totals: {
      budget: 110000,
      committed: 68000,
      actual: 57000,
      forecast: 30000,
      eac: 87000,
      variance: 23000,
    },
    alerts: [{ kind: 'exceeded', category: 'licences', excess: 2000 }],
    curve: [
      { period: '2026-10', actualCumulative: 45000, forecastCumulative: 75000 },
      { period: '2026-11', actualCumulative: 57000, forecastCumulative: 87000 },
    ],
  };
  await page.route(/\/v1\/finance\/categories$/, (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, categories);
    }
    write(route);
    return json(route, categories);
  });
  await page.route(/\/v1\/finance\/rates$/, (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, rates);
    }
    write(route);
    return json(route, {}, 201);
  });
  await page.route(/\/v1\/finance\/budget$/, (route) => {
    write(route);
    return json(route, {}, 201);
  });
  await page.route(/\/v1\/finance\/commitments$/, (route) => {
    write(route);
    return json(route, {}, 201);
  });
  // L61 : réel (POST), prévision (PUT), import CSV idempotent (POST + compte rendu) et coût du temps passé
  await page.route(/\/v1\/finance\/actuals$/, (route) => {
    write(route);
    return json(route, {}, 201);
  });
  await page.route(/\/v1\/finance\/forecasts$/, (route) => {
    write(route);
    return json(route, {}, 200);
  });
  await page.route(/\/v1\/finance\/actuals\/import$/, (route) => {
    write(route);
    return json(route, {
      batchId: 'batch-stub',
      fileName: 'reels.csv',
      rows: 2,
      imported: 1,
      rejected: [{ line: 3, reason: 'catégorie inconnue : inconnu' }],
      alreadyImported: false,
    });
  });
  await page.route(/\/v1\/finance\/projects\/[^/]+$/, (route) => {
    read(route);
    return json(route, finance);
  });
  await page.route(/\/v1\/finance\/projects\/[^/]+\/time-cost$/, (route) => {
    read(route);
    return json(route, { cost: 6375, minutes: 5100, unpricedMinutes: 480 });
  });
  await page.route(/\/v1\/users$/, (route) => {
    read(route);
    return json(route, users);
  });
  return calls;
}

/**
 * Le marquage de contrôle export d'un ticket (L62) : `GET …/export-control` (ayants droit et tickets marqués,
 * lu pour l'aperçu d'impact) et `PUT …/artifacts/:key/marking` (consigné, rend la version suivante).
 */
export async function stubMarking(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  await page.route(new RegExp(`/v1/projects/${project}/export-control$`), (route) => {
    calls.gets.push(`GET ${new URL(route.request().url()).pathname}`);
    return json(route, {
      members: [{ subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' }],
      marked: 2,
    });
  });
  await page.route(/\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/marking$/, (route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}`);
    const body = route.request().postDataJSON() as { exportControl: string | null };
    return json(route, {
      key: url.pathname.split('/').at(-2),
      exportControl: body.exportControl ?? null,
      version: 5,
    });
  });
  return calls;
}

/**
 * L'écran Paramètres du projet (L62) : membres (`GET/PUT/DELETE …/members…`), comptes (`GET /v1/users`),
 * listes d'ayants droit (`GET/PUT/DELETE …/access-lists`), contrôle export et marquage (`stubMarking`).
 * Les écritures sont consignées (`writes`) et appliquées à l'état simulé. Le tracker `BUG` est posé comme
 * tracker du projet (la dernière route posée gagne : appeler après `stubApi`).
 */
export async function stubSettings(
  page: Page,
  project = 'ARI',
): Promise<{ gets: string[]; writes: string[] }> {
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  let members = [
    {
      subject: 'u1',
      username: 'admin.dev',
      displayName: 'Admin Dev',
      email: null,
      role: 'manager',
      addedBy: 'seed',
    },
    {
      subject: 'u2',
      username: 'user.dev',
      displayName: 'User Dev',
      email: null,
      role: 'member',
      addedBy: 'u1',
    },
  ];
  const users = [
    { subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev', email: null },
    { subject: 'u2', username: 'user.dev', displayName: 'User Dev', email: null },
    { subject: 'u3', username: 'pm.dev', displayName: 'Chef Projet', email: null },
  ];
  let lists: {
    scope: string;
    tracker: string | null;
    members: { subject: string; username: string; displayName: string }[];
  }[] = [
    {
      scope: 'tracker',
      tracker: 'BUG',
      members: [{ subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' }],
    },
  ];
  const base = `/v1/projects/${project}`;
  // marquage posé d'abord : la dernière route posée gagne, ce sont les routes ci-dessous (notamment
  // `export-control`) qui doivent servir et consigner dans `calls`
  await stubMarking(page, project);
  await page.route(new RegExp(`${base}/members$`), (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, members);
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`${base}/members/[^/]+$`), (route) => {
    write(route);
    const subject = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)!);
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as { role: string };
      const known = users.find((u) => u.subject === subject);
      if (!known) return json(route, { error: 'validation', message: 'utilisateur inconnu' }, 422);
      members = [
        ...members.filter((m) => m.subject !== subject),
        {
          subject,
          username: known.username,
          displayName: known.displayName,
          email: known.email,
          role: body.role,
          addedBy: 'u1',
        },
      ];
      return json(route, members);
    }
    if (route.request().method() === 'DELETE') {
      members = members.filter((m) => m.subject !== subject);
      return route.fulfill({ status: 204 });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/users$/, (route) => {
    read(route);
    return json(route, users);
  });
  await page.route(new RegExp(`${base}/access-lists(\\?.*)?$`), (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, lists);
    }
    if (route.request().method() === 'PUT') {
      write(route);
      const body = route.request().postDataJSON() as { tracker: string | null; members: string[] };
      const tracker = body.tracker ?? null;
      lists = [
        ...lists.filter((l) => (l.tracker ?? null) !== tracker),
        {
          scope: tracker === null ? 'project' : 'tracker',
          tracker,
          members: body.members.map((s) => {
            const u = users.find((x) => x.subject === s);
            return { subject: s, username: u?.username ?? s, displayName: u?.displayName ?? s };
          }),
        },
      ];
      return json(route, body);
    }
    if (route.request().method() === 'DELETE') {
      write(route);
      const tracker = url.searchParams.get('tracker');
      lists = lists.filter((l) => (l.tracker ?? null) !== tracker);
      return route.fulfill({ status: 204 });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`${base}/export-control$`), (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, {
        members: [{ subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' }],
        marked: 2,
      });
    }
    if (route.request().method() === 'PUT') {
      write(route);
      return json(route, route.request().postDataJSON());
    }
    return json(route, { error: 'méthode' }, 405);
  });
  // le tracker BUG du projet, pour la section Accès (posée après `stubApi` : la dernière route posée gagne)
  await page.route(new RegExp(`${base}/trackers$`), (route) => {
    read(route);
    return json(route, [{ key: 'BUG', name: 'Bugs', category: null }]);
  });
  return calls;
}

/**
 * L'écran Paramètres du tracker (L63 : section Champs ; L64 : sections Statuts, Workflow, Disposition, Général,
 * Administrateurs) et la section Champs partagés du projet : définition du tracker (`GET …/trackers/:t`), liste
 * des trackers (compteur de tickets), administrateurs délégués (`GET/PUT/DELETE …/admins…`), types de champ
 * (`GET /v1/field-types`), types de tracker (`GET /v1/tracker-types`), comptes (`GET /v1/users`), champs partagés
 * du projet (`GET/PUT/DELETE …/shared-fields…`), aperçu d'impact d'un champ (`GET …/fields/:f/impact`), écritures
 * sur les champs (`POST/PATCH/DELETE …/fields…`), les statuts (`POST/PATCH …/statuses…`), les transitions
 * (`POST …/transitions`), la disposition (`PATCH …/layout`), le type (`PATCH …/type`) et le mode d'historique
 * (`PATCH …/history-mode`). Les lectures et écritures sont consignées (`gets`, `writes`) et les écritures
 * appliquées à l'état simulé. À appeler après `stubApi` (la dernière route posée gagne).
 */
export async function stubTrackerSettings(
  page: Page,
  options: { project?: string; tracker?: string } = {},
): Promise<{ gets: string[]; writes: string[] }> {
  const project = options.project ?? 'ARI';
  const tracker = options.tracker ?? 'SRS';
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const base = `/v1/projects/${project}`;
  let fields: Array<Record<string, unknown>> = [
    {
      id: '1',
      key: 'title',
      label: 'Titre',
      type: 'text',
      config: {},
      required: true,
      isContent: true,
      semanticRole: 'title',
      readRoles: null,
      writeRoles: null,
    },
    {
      id: '2',
      key: 'severity',
      label: 'Sévérité',
      type: 'select',
      config: { options: ['mineure', 'majeure'] },
      required: false,
      isContent: true,
      semanticRole: null,
      readRoles: null,
      writeRoles: ['athena-qa'],
    },
  ];
  let shared = [
    {
      key: 'severity',
      label: 'Sévérité commune',
      type: 'select',
      config: { options: ['mineure', 'majeure', 'critique'] },
      scope: 'project',
    },
    { key: 'site', label: 'Site', type: 'text', config: {}, scope: 'organization' },
  ];
  let statuses: Array<Record<string, unknown>> = [
    { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: null, position: 0 },
    {
      id: 's2',
      key: 'review',
      name: 'En revue',
      category: 'in_progress',
      color: null,
      position: 1,
    },
  ];
  let transitions: Array<Record<string, unknown>> = [
    { id: 't1', name: 'Mettre en revue', fromStatusId: 's1', toStatusId: 's2' },
  ];
  let layout: unknown = null;
  let typeKey: string | null = 'bug';
  let historyMode = 'direct';
  let admins: Array<Record<string, unknown>> = [
    { subject: 'u9', name: 'Autre Personne', grantedAt: '2026-11-20T10:00:00.000Z' },
  ];
  const def = () => ({
    key: tracker,
    name: 'Exigences logicielles',
    typeKey,
    historyMode,
    layout,
    fields,
    statuses,
    transitions,
  });
  await page.route(new RegExp(`${base}/trackers$`), (route) => {
    read(route);
    return json(route, [
      {
        key: tracker,
        name: 'Exigences logicielles',
        description: null,
        typeKey: 'bug',
        artifacts: 2,
        category: 'development',
      },
    ]);
  });
  await page.route(new RegExp(`${base}/trackers/${tracker}$`), (route) => {
    read(route);
    return json(route, def());
  });
  await page.route(new RegExp(`${base}/trackers/${tracker}/admins$`), (route) => {
    read(route);
    return json(route, admins);
  });
  await page.route(/\/v1\/tracker-types$/, (route) => {
    read(route);
    return json(route, [
      {
        key: 'bug',
        name: 'Bug',
        description: 'Défaut logiciel',
        category: 'development',
        builtin: true,
        modified: false,
      },
      {
        key: 'exigence',
        name: 'Exigence',
        description: 'Exigence du client',
        category: 'development',
        builtin: false,
        modified: true,
      },
    ]);
  });
  await page.route(/\/v1\/users$/, (route) => {
    read(route);
    return json(route, [
      { subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev', email: null },
      { subject: 'u3', username: 'pm.dev', displayName: 'Chef Projet', email: null },
    ]);
  });
  await page.route(/\/v1\/field-types$/, (route) => {
    read(route);
    return json(route, [
      'checkbox',
      'date',
      'multiselect',
      'number',
      'richtext',
      'select',
      'text',
      'user',
    ]);
  });
  await page.route(new RegExp(`${base}/shared-fields$`), (route) => {
    read(route);
    return json(route, shared);
  });
  await page.route(new RegExp(`${base}/shared-fields/[^/]+$`), (route) => {
    const key = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)!);
    if (route.request().method() === 'PUT') {
      write(route);
      const body = route.request().postDataJSON() as {
        label: string;
        type: string;
        config: Record<string, unknown>;
      };
      shared = [
        ...shared.filter((f) => !(f.scope === 'project' && f.key === key)),
        { key, label: body.label, type: body.type, config: body.config ?? {}, scope: 'project' },
      ];
      return route.fulfill({ status: 204 });
    }
    if (route.request().method() === 'DELETE') {
      write(route);
      shared = shared.filter((f) => !(f.scope === 'project' && f.key === key));
      return route.fulfill({ status: 204 });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`${base}/trackers/${tracker}/fields/[^/]+/impact$`), (route) => {
    read(route);
    const key = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-2)!);
    const f = fields.find((x) => x.key === key);
    return json(route, {
      artifacts: 2,
      withValue: f !== undefined && f.key !== 'title' ? 1 : 0,
      withoutValue: f !== undefined && f.key !== 'title' ? 1 : 2,
      isTitle: f?.semanticRole === 'title',
      canRemoveWithoutPurge: f?.semanticRole === 'title' ? false : false,
      canBecomeRequired: false,
    });
  });
  await page.route(new RegExp(`${base}/trackers/${tracker}/fields$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const body = route.request().postDataJSON() as Record<string, unknown>;
    fields = [
      ...fields,
      {
        id: String(fields.length + 1),
        key: body['key'],
        label: body['label'] ?? body['key'],
        type: body['type'] ?? 'text',
        config: body['config'] ?? {},
        required: body['required'] === true,
        isContent: body['isContent'] !== false,
        semanticRole: null,
        readRoles: (body['readRoles'] as string[] | undefined) ?? null,
        writeRoles: (body['writeRoles'] as string[] | undefined) ?? null,
      },
    ];
    return json(route, { added: body['key'] });
  });
  await page.route(new RegExp(`${base}/trackers/${tracker}/fields/[^/]+(\\?.*)?$`), (route) => {
    const url = new URL(route.request().url());
    const key = decodeURIComponent(url.pathname.split('/').at(-1)!);
    if (route.request().method() === 'PATCH') {
      write(route);
      const body = route.request().postDataJSON() as Record<string, unknown>;
      fields = fields.map((f) =>
        f.key === key
          ? {
              ...f,
              label: (body['label'] as string | undefined) ?? f.label,
              required: (body['required'] as boolean | undefined) ?? f.required,
              isContent: (body['isContent'] as boolean | undefined) ?? f.isContent,
              readRoles: 'readRoles' in body ? (body['readRoles'] as string[] | null) : f.readRoles,
              writeRoles:
                'writeRoles' in body ? (body['writeRoles'] as string[] | null) : f.writeRoles,
            }
          : f,
      );
      return route.fulfill({ status: 204 });
    }
    if (route.request().method() === 'DELETE') {
      write(route);
      fields = fields.filter((f) => f.key !== key);
      return route.fulfill({ status: 204 });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  // — écritures L64 : statuts, transitions, disposition, type, mode d'historique, administrateurs délégués —
  await page.route(new RegExp(`${base}/trackers/${tracker}/admins/[^/]+$`), (route) => {
    const subject = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)!);
    write(route);
    if (route.request().method() === 'PUT') {
      admins = [
        ...admins.filter((a) => a.subject !== subject),
        {
          subject,
          name: subject === 'u3' ? 'Chef Projet' : null,
          grantedAt: '2026-12-01T09:00:00.000Z',
        },
      ];
      return route.fulfill({ status: 204 });
    }
    if (route.request().method() === 'DELETE') {
      admins = admins.filter((a) => a.subject !== subject);
      return route.fulfill({ status: 204 });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`${base}/trackers/${tracker}/statuses$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const body = route.request().postDataJSON() as Record<string, unknown>;
    statuses = [
      ...statuses,
      {
        id: `s${statuses.length + 1}`,
        key: body['key'],
        name: body['name'],
        category: body['category'],
        color: body['color'] ?? null,
        position: statuses.length,
      },
    ];
    return json(route, { added: body['key'] });
  });
  await page.route(new RegExp(`${base}/trackers/${tracker}/statuses/[^/]+$`), (route) => {
    const key = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)!);
    if (route.request().method() !== 'PATCH') return json(route, { error: 'méthode' }, 405);
    write(route);
    const body = route.request().postDataJSON() as Record<string, unknown>;
    statuses = statuses.map((s) =>
      s.key === key
        ? {
            ...s,
            name: (body['name'] as string | undefined) ?? s.name,
            category: (body['category'] as string | undefined) ?? s.category,
            color: 'color' in body ? body['color'] : s.color,
          }
        : s,
    );
    return route.fulfill({ status: 204 });
  });
  await page.route(new RegExp(`${base}/trackers/${tracker}/transitions$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const body = route.request().postDataJSON() as {
      name: string;
      from: string | null;
      to: string;
    };
    const idOf = (key: string | null) =>
      key === null ? null : (statuses.find((s) => s.key === key)?.['id'] ?? null);
    transitions = [
      ...transitions,
      {
        id: `t${transitions.length + 1}`,
        name: body.name,
        fromStatusId: idOf(body.from),
        toStatusId: idOf(body.to),
      },
    ];
    return json(route, { added: body.name });
  });
  for (const segment of ['layout', 'type', 'history-mode'] as const) {
    await page.route(new RegExp(`${base}/trackers/${tracker}/${segment}$`), (route) => {
      if (route.request().method() !== 'PATCH') return json(route, { error: 'méthode' }, 405);
      write(route);
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if (segment === 'layout') layout = body['layout'];
      else if (segment === 'type') typeKey = (body['typeKey'] as string | null) ?? null;
      else historyMode = (body['mode'] as string) ?? historyMode;
      return route.fulfill({ status: 204 });
    });
  }
  return calls;
}

/**
 * Les quatre sections L65 de `/p/:p/parametres/:s` : boards (`GET/POST …/boards`), automatisations
 * (`GET/POST …/automations`, `POST /v1/automations/:id/:state`, `GET /v1/automations/:id/runs`), baselines
 * (`GET/POST …/baselines`, `GET …/baselines-diff[/export]`) et approbations (`GET …/approvals`,
 * `PUT …/approvals/:type/:ref/required`, `POST …/decision`). Lectures et écritures consignées (`gets`, `writes`),
 * écritures appliquées à l'état simulé. À appeler après `stubApi` (la dernière route posée gagne).
 */
export async function stubL65Settings(
  page: Page,
  options: { project?: string; baselines503?: boolean } = {},
): Promise<{ gets: string[]; writes: string[] }> {
  const project = options.project ?? 'ARI';
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const base = `/v1/projects/${project}`;
  let boards: Array<Record<string, unknown>> = [
    { key: 'kanban', name: 'Kanban', trackerKeys: ['BUG'] },
  ];
  let rules: Array<Record<string, unknown>> = [
    {
      id: 'r1',
      name: 'Bug bloquant signalé',
      enabled: true,
      trigger: 'artifact.created',
      condition: 'severity = bloquante',
      actions: [{ type: 'comment', body: 'Bug bloquant : prise en charge prioritaire demandée.' }],
    },
    {
      id: 'r2',
      name: 'Relance des tickets bloqués',
      enabled: false,
      trigger: 'schedule',
      condition: 'status = blocked',
      actions: [
        { type: 'comment', body: 'Toujours bloqué : à traiter au prochain point d’équipe.' },
      ],
    },
  ];
  let baselines: Array<Record<string, unknown>> = [
    {
      name: 'v2.0',
      gitTag: 'refs/tags/v2.0',
      gitSha: 'abcdef1234567890',
      docShas: { urd: 'sha1111111' },
      createdBy: 'u1',
      createdAt: '2026-11-20T10:00:00.000Z',
    },
    {
      name: 'v1.0',
      gitTag: 'refs/tags/v1.0',
      gitSha: '1234567890abcdef',
      docShas: { urd: 'sha0000000' },
      createdBy: 'u1',
      createdAt: '2026-10-01T09:00:00.000Z',
    },
  ];
  let approvals: Array<Record<string, unknown>> = [
    {
      type: 'release',
      ref: 'V2.0',
      id: 'rel-1',
      requiresApproval: true,
      state: 'pending',
      decisions: [],
    },
    {
      type: 'baseline',
      ref: 'v1.0',
      id: 'base-1',
      requiresApproval: false,
      state: 'not_required',
      decisions: [
        {
          approver: 'u9',
          approverName: 'Qa Dev',
          decision: 'approved',
          comment: 'vu',
          decidedAt: '2026-11-21T08:00:00.000Z',
        },
      ],
    },
  ];
  await page.route(new RegExp(`${base}/boards$`), (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, boards);
    }
    if (route.request().method() === 'POST') {
      write(route);
      const body = route.request().postDataJSON() as {
        key: string;
        name: string;
        trackerKeys: string[];
      };
      boards = [...boards, { key: body.key, name: body.name, trackerKeys: body.trackerKeys }];
      return json(route, { key: body.key });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`${base}/automations$`), (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, rules);
    }
    if (route.request().method() === 'POST') {
      write(route);
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const id = `r${rules.length + 1}`;
      rules = [...rules, { id, ...body, enabled: true }];
      return json(route, { id });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/automations\/([^/]+)\/(enable|disable)$/, (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const url = new URL(route.request().url());
    const id = decodeURIComponent(url.pathname.split('/')[3]!);
    const state = url.pathname.split('/').at(-1)!;
    rules = rules.map((r) => (r['id'] === id ? { ...r, enabled: state === 'enable' } : r));
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/automations\/([^/]+)\/runs$/, (route) => {
    read(route);
    return json(route, [
      {
        artifactKey: `${project}-BUG-0001`,
        status: 'ok',
        detail: '',
        at: '2026-11-20T10:00:00.000Z',
      },
      {
        artifactKey: `${project}-BUG-0002`,
        status: 'skipped',
        detail: 'condition non remplie',
        at: '2026-11-20T11:00:00.000Z',
      },
    ]);
  });
  await page.route(new RegExp(`${base}/baselines$`), (route) => {
    if (options.baselines503) {
      read(route);
      return json(
        route,
        { error: 'unavailable', message: 'Historique GitLab non configuré.', details: [] },
        503,
      );
    }
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, baselines);
    }
    if (route.request().method() === 'POST') {
      write(route);
      const body = route.request().postDataJSON() as { name: string };
      const created = {
        name: body.name,
        gitTag: `refs/tags/${body.name}`,
        gitSha: 'feedfacefeedface',
        docShas: {},
        createdBy: 'u1',
        createdAt: '2026-12-01T10:00:00.000Z',
      };
      baselines = [created, ...baselines];
      return json(route, created);
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`${base}/baselines-diff/export(\\?.*)?$`), (route) => {
    read(route);
    const url = new URL(route.request().url());
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    return json(route, {
      filename: `baselines-${project}-${from}-${to}.csv`,
      csv: `﻿kind,change,key,title\nitem,added,${project}-BUG-0007,\n`,
    });
  });
  await page.route(new RegExp(`${base}/baselines-diff(\\?.*)?$`), (route) => {
    read(route);
    return json(route, {
      created: [`${project}-BUG-0007`],
      modified: [`${project}-BUG-0001`],
      deleted: [],
      trackers: ['BUG'],
      docs: [
        {
          source: 'urd',
          from: 'sha0000000',
          to: 'sha1111111',
          added: [{ uid: 'URD-12', title: 'Authentification forte' }],
          modified: [],
          removed: [{ uid: 'URD-03', title: 'Ancien login' }],
        },
      ],
    });
  });
  await page.route(new RegExp(`${base}/approvals$`), (route) => {
    read(route);
    return json(route, approvals);
  });
  await page.route(new RegExp(`${base}/approvals/([^/]+)/([^/]+)/required$`), (route) => {
    if (route.request().method() !== 'PUT') return json(route, { error: 'méthode' }, 405);
    write(route);
    const url = new URL(route.request().url());
    const type = decodeURIComponent(url.pathname.split('/').at(-3)!);
    const ref = decodeURIComponent(url.pathname.split('/').at(-2)!);
    const body = route.request().postDataJSON() as { required: boolean };
    approvals = approvals.map((o) =>
      o['type'] === type && o['ref'] === ref
        ? {
            ...o,
            requiresApproval: body.required,
            state: body.required ? 'pending' : 'not_required',
          }
        : o,
    );
    return json(route, body);
  });
  await page.route(new RegExp(`${base}/approvals/([^/]+)/([^/]+)/decision$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const url = new URL(route.request().url());
    const type = decodeURIComponent(url.pathname.split('/').at(-3)!);
    const ref = decodeURIComponent(url.pathname.split('/').at(-2)!);
    const body = route.request().postDataJSON() as { decision: string; comment: string };
    approvals = approvals.map((o) =>
      o['type'] === type && o['ref'] === ref
        ? {
            ...o,
            state: body.decision,
            decisions: [
              {
                approver: 'u1',
                approverName: 'Admin Dev',
                decision: body.decision,
                comment: body.comment,
                decidedAt: '2026-12-01T10:00:00.000Z',
              },
            ],
          }
        : o,
    );
    return json(
      route,
      approvals.find((o) => o['type'] === type && o['ref'] === ref),
    );
  });
  return calls;
}

/**
 * La section L66 de `/p/:p/parametres/integrations` : dépôts (`GET/POST …/code-repos`), branchements
 * (`POST …/integrations/gitlab|history`), reconstruction (`POST …/rebuild`) et migration des clés
 * (`POST …/history/migrate-keys`). Lectures et écritures consignées (`gets`, `writes`), écritures appliquées à
 * l'état simulé. `options.repos503` fait répondre 503 « GitLab non configuré » sur `code-repos` (cas live ARI).
 * À appeler après `stubApi` (la dernière route posée gagne).
 */
export async function stubL66Settings(
  page: Page,
  options: { project?: string; repos503?: boolean } = {},
): Promise<{ gets: string[]; writes: string[] }> {
  const project = options.project ?? 'ARI';
  const calls = { gets: [] as string[], writes: [] as string[] };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push(`${route.request().method()} ${url.pathname}${url.search}`);
  };
  const base = `/v1/projects/${project}`;
  let repos: Array<Record<string, unknown>> = [
    { path: 'groupe/ariane', defaultBranch: 'main' },
    { path: 'groupe/ariane-docs', defaultBranch: 'release' },
  ];
  await page.route(new RegExp(`${base}/code-repos$`), (route) => {
    if (options.repos503) {
      read(route);
      return json(
        route,
        { error: 'unavailable', message: 'GitLab non configuré.', details: [] },
        503,
      );
    }
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, repos);
    }
    if (route.request().method() === 'POST') {
      write(route);
      const body = route.request().postDataJSON() as { path: string; defaultBranch: string };
      repos = [...repos, { path: body.path, defaultBranch: body.defaultBranch }];
      return json(route, { path: body.path, defaultBranch: body.defaultBranch });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`${base}/integrations/gitlab$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    return json(route, {
      path: `/hooks/in/gitlab/demo/${project}`,
      secret: 'glhook_simule0123456789abcdef0123456789abcdef',
    });
  });
  await page.route(new RegExp(`${base}/integrations/history$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    return json(route, {
      path: `/hooks/in/history/demo/${project}`,
      secret: 'glhook_hist0123456789abcdef0123456789abcdef',
    });
  });
  await page.route(new RegExp(`${base}/rebuild$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    return json(route, { trackers: 2, artifacts: 5 });
  });
  await page.route(new RegExp(`${base}/history/migrate-keys$`), (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    return json(route, { moved: 3, removed: 1, commit: 'abc1234def5678' });
  });
  return calls;
}

/**
 * Simule l'API des six sections d'organisation de l'Administration livrées en L67 (`/admin/:s`) : types de
 * tracker, gabarits de tracker, gabarits de projet versionnés (publication, versions, résolu, export, import,
 * montée de version d'un projet), types de lien, règles de couverture, champs partagés de l'organisation.
 * Les écritures sont consignées. Poser après `stubApi` (la dernière route posée gagne).
 */
export async function stubL67Admin(
  page: Page,
  options: { project?: string } = {},
): Promise<{ gets: string[]; writes: { method: string; url: string; body: unknown }[] }> {
  const project = options.project ?? 'ARI';
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    calls.writes.push({
      method: route.request().method(),
      url: `${url.pathname}${url.search}`,
      body: route.request().postDataJSON(),
    });
  };
  const ok204 = (route: Route) => route.fulfill({ status: 204 });

  const trackerTypes = [
    {
      key: 'bug',
      name: 'Anomalie',
      description: 'Défaut constaté.',
      category: 'development',
      defaultViews: ['tableau', 'board'],
      baseFields: [{ key: 'title', label: 'Titre', type: 'text', required: true }],
      builtin: true,
      modified: false,
    },
    {
      key: 'mon-type',
      name: 'Mon type',
      description: '',
      category: 'engineering',
      defaultViews: ['tableau'],
      baseFields: [],
      builtin: false,
      modified: false,
    },
  ];
  await page.route(/\/v1\/tracker-types(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      read(route);
      return json(route, trackerTypes);
    }
    if (request.method() === 'POST') {
      write(route);
      return json(route, { key: (request.postDataJSON() as { key: string }).key });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/tracker-types\/([^/]+)$/, (route) => {
    const request = route.request();
    if (request.method() === 'PUT') {
      write(route);
      return json(route, { key: new URL(request.url()).pathname.split('/').pop() });
    }
    if (request.method() === 'DELETE') {
      write(route);
      return ok204(route);
    }
    return json(route, { error: 'méthode' }, 405);
  });

  const trackerTemplates = [
    {
      key: 'bug',
      name: 'Bugs',
      description: '',
      builtin: true,
      modified: false,
      tracker: {
        key: 'BUG',
        name: 'Bugs',
        fields: [{ key: 'title', label: 'Titre', type: 'text' }],
        statuses: [{ key: 'open', name: 'Ouvert', category: 'todo' }],
        transitions: [],
      },
    },
    {
      key: 'tache',
      name: 'Tâches',
      description: '',
      builtin: true,
      modified: false,
      tracker: { key: 'TASK', name: 'Tâches', fields: [], statuses: [], transitions: [] },
    },
  ];
  await page.route(/\/v1\/tracker-templates(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      read(route);
      return json(route, trackerTemplates);
    }
    if (request.method() === 'POST') {
      write(route);
      return json(route, { key: (request.postDataJSON() as { key: string }).key, tracker: 'BUG' });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/tracker-templates\/([^/]+)$/, (route) => {
    const request = route.request();
    if (request.method() === 'PUT') {
      write(route);
      return json(route, { key: new URL(request.url()).pathname.split('/').pop(), tracker: 'BUG' });
    }
    if (request.method() === 'DELETE') {
      write(route);
      return ok204(route);
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(new RegExp(`\\/v1\\/projects\\/${project}\\/trackers$`), (route) => {
    read(route);
    return json(route, [{ key: 'BUG', name: 'Anomalies' }]);
  });
  await page.route(new RegExp(`\\/v1\\/projects\\/${project}\\/trackers\\/([^/]+)$`), (route) => {
    read(route);
    return json(route, {
      key: 'BUG',
      name: 'Anomalies',
      fields: [{ key: 'title', label: 'Titre', type: 'text' }],
      statuses: [],
      transitions: [],
    });
  });

  let projectTemplates = [
    {
      key: 'qualite',
      name: 'Qualité',
      description: 'Exigences et bugs.',
      builtin: true,
      modified: false,
      trackers: [{ key: 'REQ', name: 'Exigences', fields: [], statuses: [], transitions: [] }],
      parent: null,
      version: '2.0',
      status: 'published',
      versions: ['1.0', '2.0'],
    },
    {
      key: 'mon-gabarit',
      name: 'Mon gabarit',
      description: '',
      builtin: false,
      modified: false,
      trackers: [{ key: 'BUG', name: 'Bugs', fields: [], statuses: [], transitions: [] }],
      parent: null,
      version: null,
      status: 'draft',
      versions: [],
    },
  ] as Record<string, unknown>[];
  await page.route(/\/v1\/project-templates(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      read(route);
      return json(route, projectTemplates);
    }
    if (request.method() === 'POST') {
      write(route);
      const body = request.postDataJSON() as { key: string };
      projectTemplates = [
        ...projectTemplates,
        {
          ...body,
          builtin: false,
          modified: false,
          trackers: [],
          parent: null,
          version: null,
          status: 'draft',
          versions: [],
        },
      ];
      return json(route, { key: body.key, trackers: [] });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  // la route générique `…/:key` est posée AVANT les routes spécifiques : Playwright essaie de la dernière posée à la première
  await page.route(/\/v1\/project-templates\/([^/]+)$/, (route) => {
    const request = route.request();
    if (request.method() === 'PUT') {
      write(route);
      return json(route, { key: new URL(request.url()).pathname.split('/').pop(), trackers: [] });
    }
    if (request.method() === 'DELETE') {
      write(route);
      return ok204(route);
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/project-templates\/import$/, (route) => {
    write(route);
    return json(route, { key: 'importe', created: true });
  });
  await page.route(/\/v1\/project-templates\/([^/]+)\/publish$/, (route) => {
    write(route);
    const body = (route.request().postDataJSON() ?? {}) as { version?: string };
    return json(route, {
      key: new URL(route.request().url()).pathname.split('/')[3],
      version: body.version ?? '1.0',
    });
  });
  await page.route(/\/v1\/project-templates\/([^/]+)\/versions$/, (route) => {
    read(route);
    return json(route, [
      { version: '1.0', publishedBy: 'admin.dev', publishedAt: '2026-11-06T00:00:00.000Z' },
      { version: '2.0', publishedBy: 'admin.dev', publishedAt: '2026-11-07T00:00:00.000Z' },
    ]);
  });
  await page.route(/\/v1\/project-templates\/([^/]+)\/resolved$/, (route) => {
    read(route);
    return json(route, {
      trackers: [{ key: 'REQ', name: 'Exigences', fields: [], statuses: [], transitions: [] }],
      parent: null,
    });
  });
  await page.route(/\/v1\/project-templates\/([^/]+)\/export$/, (route) => {
    read(route);
    const key = new URL(route.request().url()).pathname.split('/')[3];
    return json(route, { key, yaml: `key: ${key}\nname: Exporté\n` });
  });
  await page.route(new RegExp(`\\/v1\\/projects\\/${project}\\/template$`), (route) => {
    read(route);
    return json(route, {
      templateKey: 'qualite',
      version: '1.0',
      latest: '2.0',
      upgradable: true,
      versions: ['1.0', '2.0'],
      criticality: null,
      phase: null,
      phases: [],
      phaseHistory: [],
      drift: { trackersAdded: [], trackers: [], total: 0 },
    });
  });
  await page.route(
    new RegExp(`\\/v1\\/projects\\/${project}\\/template\\/upgrade-preview$`),
    (route) => {
      write(route);
      return json(route, {
        project,
        template: 'qualite',
        from: '1.0',
        to: '2.0',
        trackers: [
          {
            key: 'REQ',
            name: 'Exigences',
            action: 'update',
            items: 3,
            fieldsAdded: [{ key: 'priority', label: 'Priorité', type: 'select', required: false }],
            fieldsRelabeled: [],
            fieldsKept: [],
            statusesAdded: [{ key: 'reviewed', name: 'Revu' }],
            statusesRenamed: [],
            statusesRemoved: [],
            transitionsAdded: ['Valider'],
          },
        ],
        rules: { added: ['req-couverte'], updated: [], keptLocal: [], retired: [] },
        phases: { added: [], removed: [], current: null, nextCurrent: null },
        blockers: [],
        warnings: [],
        itemsConcerned: 3,
      });
    },
  );
  await page.route(new RegExp(`\\/v1\\/projects\\/${project}\\/template\\/upgrade$`), (route) => {
    write(route);
    return json(route, {
      project,
      template: 'qualite',
      from: '1.0',
      to: '2.0',
      trackers: [],
      rules: { added: [], updated: [], keptLocal: [], retired: [] },
      phases: { added: [], removed: [], current: null, nextCurrent: null },
      blockers: [],
      warnings: [],
      itemsConcerned: 0,
    });
  });

  const linkTypes = [
    {
      key: 'blocks',
      outwardLabel: 'bloque',
      inwardLabel: 'est bloqué par',
      hierarchical: false,
      propagatesSuspect: true,
      ordered: false,
      pairs: [{ from: 'bug', to: 'task' }],
      builtin: true,
      modified: false,
    },
  ];
  await page.route(/\/v1\/link-types(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      read(route);
      return json(route, linkTypes);
    }
    if (request.method() === 'POST') {
      write(route);
      return json(route, { key: (request.postDataJSON() as { key: string }).key });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/link-types\/([^/]+)$/, (route) => {
    const request = route.request();
    if (request.method() === 'PUT') {
      write(route);
      return json(route, { key: new URL(request.url()).pathname.split('/').pop() });
    }
    if (request.method() === 'DELETE') {
      write(route);
      return ok204(route);
    }
    return json(route, { error: 'méthode' }, 405);
  });

  let coverageRules: Record<string, unknown>[] = [
    {
      key: 'req-couverte',
      scope: 'organization',
      name: 'Exigences couvertes',
      fromTracker: 'REQ',
      linkType: 'verified_by',
      direction: 'out',
      minCount: 1,
      statuses: ['open'],
      threshold: { target: 90, warning: 50 },
    },
  ];
  await page.route(/\/v1\/coverage-rules(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      read(route);
      return json(route, coverageRules);
    }
    if (request.method() === 'POST') {
      write(route);
      coverageRules = [
        ...coverageRules,
        { ...(request.postDataJSON() as object), scope: 'organization' },
      ];
      return json(route, { key: (request.postDataJSON() as { key: string }).key });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/coverage-rules\/([^/]+)$/, (route) => {
    const request = route.request();
    if (request.method() === 'PUT') {
      write(route);
      return json(route, { key: new URL(request.url()).pathname.split('/').pop() });
    }
    if (request.method() === 'DELETE') {
      write(route);
      coverageRules = coverageRules.filter(
        (r) => r['key'] !== new URL(request.url()).pathname.split('/').pop(),
      );
      return ok204(route);
    }
    return json(route, { error: 'méthode' }, 405);
  });

  let sharedFields: Record<string, unknown>[] = [
    {
      key: 'priorite',
      label: 'Priorité',
      type: 'select',
      config: { options: ['haute', 'basse'] },
      scope: 'organization',
    },
  ];
  await page.route(/\/v1\/shared-fields(\?.*)?$/, (route) => {
    read(route);
    return json(route, sharedFields);
  });
  await page.route(/\/v1\/shared-fields\/([^/]+)$/, (route) => {
    const request = route.request();
    const key = new URL(request.url()).pathname.split('/').pop()!;
    if (request.method() === 'PUT') {
      write(route);
      sharedFields = [
        ...sharedFields.filter((f) => f['key'] !== key),
        { ...(request.postDataJSON() as object), key, scope: 'organization' },
      ];
      return ok204(route);
    }
    if (request.method() === 'DELETE') {
      write(route);
      sharedFields = sharedFields.filter((f) => f['key'] !== key);
      return ok204(route);
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/field-types$/, (route) => {
    read(route);
    return json(route, [
      'text',
      'richtext',
      'number',
      'date',
      'select',
      'multiselect',
      'checkbox',
      'user',
    ]);
  });
  return calls;
}

/**
 * Simule l'API des cinq sections de l'Administration livrées en L68 (`/admin/:s`) : modules
 * (`GET /v1/features`, `PUT /v1/admin/features/:key`), calendrier ouvré (`GET /v1/calendar`,
 * `PUT /v1/admin/calendar`), apparence (`GET /v1/appearance`, `PUT /v1/admin/appearance`), icône de
 * marque (`GET /v1/brand`, image `GET /v1/brand/:theme/:kind`, `PUT/DELETE /v1/admin/brand/:theme/:kind`),
 * cycle de vie (`GET /v1/lifecycle`, `PUT/DELETE /v1/admin/lifecycle`) et réglages PPM
 * (`GET /v1/ppm-settings`, `PUT /v1/admin/ppm-settings`). Les écritures sont consignées.
 * Poser après `stubApi` (la dernière route posée gagne).
 */
export async function stubL68Admin(
  page: Page,
): Promise<{ gets: string[]; writes: { method: string; url: string; body: unknown }[] }> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    // `postDataJSON()` lève sur un corps non JSON (envoi d'icône de marque en octets bruts) : repli sur `postData()`.
    let body: unknown = null;
    try {
      body = route.request().postDataJSON();
    } catch {
      body = route.request().postData();
    }
    calls.writes.push({
      method: route.request().method(),
      url: `${url.pathname}${url.search}`,
      body: body ?? route.request().postData(),
    });
  };
  const ok204 = (route: Route) => route.fulfill({ status: 204 });
  // PNG 1×1 valide (servi pour l'aperçu <img> de la marque).
  const PNG_1PX = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c626001000000ffff03000006000557bfabd40000000049454e44ae426082',
    'hex',
  );

  const features: Record<string, boolean> = {
    'ppm.portfolios': true,
    'ppm.roadmap': true,
    'ppm.finance': false,
    'ppm.demand': false,
  };
  await page.route(/\/v1\/features(\?.*)?$/, (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, features);
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/admin\/features\/([^/]+)$/, (route) => {
    if (route.request().method() !== 'PUT') return json(route, { error: 'méthode' }, 405);
    write(route);
    const key = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()!);
    features[key] = (route.request().postDataJSON() as { enabled: boolean }).enabled;
    return json(route, features);
  });

  let calendar = {
    workDays: [1, 2, 3, 4, 5],
    holidays: [{ day: '2026-05-01', label: 'Fête du travail' }],
  };
  await page.route(/\/v1\/calendar(\?.*)?$/, (route) => {
    read(route);
    return json(route, calendar);
  });
  await page.route(/\/v1\/admin\/calendar$/, (route) => {
    if (route.request().method() !== 'PUT') return json(route, { error: 'méthode' }, 405);
    write(route);
    calendar = route.request().postDataJSON() as typeof calendar;
    return json(route, calendar);
  });

  let appearance = { defaultTheme: 'encre', allowedThemes: [] as string[] };
  await page.route(/\/v1\/appearance(\?.*)?$/, (route) => {
    read(route);
    return json(route, appearance);
  });
  await page.route(/\/v1\/admin\/appearance$/, (route) => {
    if (route.request().method() !== 'PUT') return json(route, { error: 'méthode' }, 405);
    write(route);
    appearance = route.request().postDataJSON() as typeof appearance;
    return json(route, appearance);
  });

  let brand = [
    {
      theme: '*',
      kind: 'mark',
      contentType: 'image/png',
      size: 1200,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  await page.route(/\/v1\/brand(\?.*)?$/, (route) => {
    read(route);
    return json(route, brand);
  });
  await page.route(/\/v1\/brand\/([^/]+)\/([^/]+)$/, (route) => {
    read(route);
    return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX });
  });
  await page.route(/\/v1\/admin\/brand\/([^/]+)\/([^/]+)(\?.*)?$/, (route) => {
    const parts = new URL(route.request().url()).pathname.split('/');
    const theme = decodeURIComponent(parts[4]!);
    const kind = decodeURIComponent(parts[5]!);
    if (route.request().method() === 'PUT') {
      write(route);
      const entry = {
        theme,
        kind,
        contentType: route.request().headers()['x-file-type'] ?? 'image/png',
        size: route.request().postData()?.length ?? 0,
        updatedAt: '2026-02-01T00:00:00.000Z',
      };
      brand = [...brand.filter((b) => !(b.theme === theme && b.kind === kind)), entry];
      return json(route, entry);
    }
    if (route.request().method() === 'DELETE') {
      write(route);
      brand = brand.filter((b) => !(b.theme === theme && b.kind === kind));
      return ok204(route);
    }
    return json(route, { error: 'méthode' }, 405);
  });

  let lifecycle = {
    customized: true,
    states: [
      { key: 'idea', name: 'Idée', category: 'pipeline', position: 0, hidden: false },
      { key: 'in_progress', name: 'En cours', category: 'active', position: 1, hidden: false },
      { key: 'on_hold', name: 'Suspendu', category: 'suspended', position: 2, hidden: true },
      { key: 'completed', name: 'Terminé', category: 'closed', position: 3, hidden: false },
      { key: 'cancelled', name: 'Annulé', category: 'cancelled', position: 4, hidden: false },
      { key: 'archived', name: 'Archivé', category: 'archived', position: 5, hidden: false },
    ],
    transitions: [
      { from: 'idea', to: 'in_progress', roles: ['pmo'] },
      { from: 'in_progress', to: 'on_hold', roles: ['manager', 'pmo'] },
    ],
  };
  await page.route(/\/v1\/lifecycle(\?.*)?$/, (route) => {
    read(route);
    return json(route, lifecycle);
  });
  await page.route(/\/v1\/admin\/lifecycle$/, (route) => {
    if (route.request().method() === 'PUT') {
      write(route);
      lifecycle = { ...(route.request().postDataJSON() as typeof lifecycle), customized: true };
      return json(route, lifecycle);
    }
    if (route.request().method() === 'DELETE') {
      write(route);
      lifecycle = { ...lifecycle, customized: false };
      return json(route, lifecycle);
    }
    return json(route, { error: 'méthode' }, 405);
  });

  let ppm = {
    workdayMinutes: 468,
    snapshotFrequency: 'weekly',
    snapshotWeeklyRetentionWeeks: 26,
    snapshotReviewRetentionMonths: null,
    overloadPercent: 110,
    statusNoteStaleDays: 30,
  };
  await page.route(/\/v1\/ppm-settings(\?.*)?$/, (route) => {
    read(route);
    return json(route, ppm);
  });
  await page.route(/\/v1\/admin\/ppm-settings$/, (route) => {
    if (route.request().method() !== 'PUT') return json(route, { error: 'méthode' }, 405);
    write(route);
    ppm = { ...ppm, ...(route.request().postDataJSON() as object) };
    return json(route, ppm);
  });

  return calls;
}

/**
 * Ce que lisent et écrivent les quatre sections de l'Administration livrées en L69 (`/admin/plugins`,
 * `/admin/webhooks` avec livraisons et rejeu, `/admin/etat-de-la-plateforme`, `/admin/rgpd`) : plugins
 * (`GET/POST /v1/plugins`, `POST …/:id/:state`, `DELETE …/:id`), types de champ (`GET /v1/field-types`), webhooks
 * (`GET/POST /v1/webhooks`, `GET …/:id/deliveries`, `POST …/deliveries/:id/replay`), état de la plateforme
 * (`GET /v1/admin/platform-status`), comptes (`GET /v1/users`) et effacement RGPD (`POST …/users/:subject/erase`).
 * Les écritures sont consignées et appliquées à l'état simulé. Poser après `stubApi` (la dernière route posée gagne).
 */
export async function stubL69Admin(
  page: Page,
): Promise<{ gets: string[]; writes: { method: string; url: string; body: unknown }[] }> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    let body: unknown = null;
    try {
      body = route.request().postDataJSON();
    } catch {
      body = route.request().postData();
    }
    calls.writes.push({
      method: route.request().method(),
      url: `${url.pathname}${url.search}`,
      body,
    });
  };
  const ok204 = (route: Route) => route.fulfill({ status: 204 });

  let plugins = [
    {
      id: 'com.exemple.couleurs',
      version: '1.2.0',
      enabled: true,
      permissions: ['storage'],
      name: 'Couleurs',
    },
  ];
  await page.route(/\/v1\/plugins(\?.*)?$/, (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, plugins);
    }
    if (route.request().method() === 'POST') {
      write(route);
      const body = route.request().postDataJSON() as {
        package: { manifest: { id: string; version: string } };
      };
      plugins = [
        ...plugins.filter((p) => p.id !== body.package.manifest.id),
        {
          id: body.package.manifest.id,
          version: body.package.manifest.version,
          enabled: true,
          permissions: ['storage'],
          name: 'Couleurs',
        },
      ];
      return json(route, { id: body.package.manifest.id, version: body.package.manifest.version });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/plugins\/([^/]+)\/(enable|disable)$/, (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const parts = new URL(route.request().url()).pathname.split('/');
    const id = decodeURIComponent(parts[3]!);
    const state = parts[4]!;
    plugins = plugins.map((p) => (p.id === id ? { ...p, enabled: state === 'enable' } : p));
    return ok204(route);
  });
  await page.route(/\/v1\/plugins\/([^/?]+)(\?.*)?$/, (route) => {
    if (route.request().method() !== 'DELETE') return json(route, { error: 'méthode' }, 405);
    write(route);
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[3]!);
    plugins = plugins.filter((p) => p.id !== id);
    return ok204(route);
  });
  await page.route(/\/v1\/field-types(\?.*)?$/, (route) => {
    read(route);
    return json(route, [
      'text',
      'richtext',
      'number',
      'date',
      'select',
      'multiselect',
      'checkbox',
      'user',
      'hex-color',
    ]);
  });

  let webhooks = [
    {
      id: 'w1',
      url: 'https://hooks.example/athena',
      eventTypes: ['artifact.*'],
      active: true,
      description: 'Prod',
    },
  ];
  let deliveries = [
    {
      id: 'd1',
      eventType: 'artifact.created',
      status: 'failed',
      attempts: 6,
      lastStatus: 500,
      lastError: 'timeout',
    },
    {
      id: 'd2',
      eventType: 'artifact.updated',
      status: 'delivered',
      attempts: 1,
      lastStatus: 200,
      lastError: null,
    },
  ];
  await page.route(/\/v1\/webhooks(\?.*)?$/, (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, webhooks);
    }
    if (route.request().method() === 'POST') {
      write(route);
      const body = route.request().postDataJSON() as {
        url: string;
        eventTypes: string[];
        description?: string;
      };
      const endpoint = {
        id: 'w2',
        url: body.url,
        eventTypes: body.eventTypes,
        active: true,
        description: body.description ?? '',
      };
      webhooks = [...webhooks, endpoint];
      return json(route, { endpoint, secret: 'whsec_stub' });
    }
    return json(route, { error: 'méthode' }, 405);
  });
  await page.route(/\/v1\/webhooks\/([^/]+)\/deliveries$/, (route) => {
    read(route);
    return json(route, deliveries);
  });
  await page.route(/\/v1\/webhooks\/deliveries\/([^/]+)\/replay$/, (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[4]!);
    deliveries = deliveries.map((d) =>
      d.id === id ? { ...d, status: 'pending', attempts: 0, lastError: null } : d,
    );
    return ok204(route);
  });

  await page.route(/\/v1\/admin\/platform-status$/, (route) => {
    read(route);
    return json(route, {
      history: { pending: 2, oldestMinutes: 12, reconcileErrors: 0 },
      webhooks: { failed: 1, late: 3 },
      plugins: { installed: 1, disabled: 0 },
      tokens: { expiring: 2 },
    });
  });

  await page.route(/\/v1\/users(\?.*)?$/, (route) => {
    read(route);
    return json(route, [
      {
        subject: 'sub-1',
        username: 'jean.dupont',
        displayName: 'Jean Dupont',
        email: 'jean@exemple.fr',
      },
      { subject: 'sub-2', username: 'admin.dev', displayName: 'Admin Dev', email: null },
    ]);
  });
  await page.route(/\/v1\/admin\/users\/([^/]+)\/erase$/, (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    return json(route, {
      pseudonym: 'effacé-abc123',
      deleted: { user_pin: 2, notification: 5 },
      tokensRevoked: 1,
    });
  });

  return calls;
}

/**
 * Ce que lisent et écrivent les deux livrables L69 des Paramètres du projet : la source entrante
 * (`POST /v1/projects/:p/inbound-sources`) et l'import Jira/Tuleap (`POST /v1/projects/:p/import`, simulation
 * `dryRun` puis appliqué). Les écritures sont consignées et appliquées à l'état simulé.
 * Poser après `stubApi` (la dernière route posée gagne).
 */
export async function stubL69Settings(
  page: Page,
): Promise<{ gets: string[]; writes: { method: string; url: string; body: unknown }[] }> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    let body: unknown = null;
    try {
      body = route.request().postDataJSON();
    } catch {
      body = route.request().postData();
    }
    calls.writes.push({
      method: route.request().method(),
      url: `${url.pathname}${url.search}`,
      body,
    });
  };
  await page.route(/\/v1\/projects\/([^/]+)\/inbound-sources$/, (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const project = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[3]!);
    const body = route.request().postDataJSON() as { name: string };
    return json(route, {
      secret: 'inb_stub',
      path: `/hooks/in/source/org/${project}/${body.name}`,
    });
  });
  await page.route(/\/v1\/projects\/([^/]+)\/import$/, (route) => {
    if (route.request().method() !== 'POST') return json(route, { error: 'méthode' }, 405);
    write(route);
    const body = route.request().postDataJSON() as { dryRun: boolean };
    return json(route, {
      dryRun: body.dryRun,
      total: 1,
      created: body.dryRun ? 0 : 1,
      skipped: 0,
      linked: 0,
      errors: [],
      warnings: [],
      unmappedStatuses: [],
      parseErrors: [],
    });
  });
  return calls;
}

/**
 * L'écran Profil (`/profil`, lot L70) : préférences du compte (`GET/PUT /v1/me/preferences`), favoris
 * (`GET /v1/me/pins`, `PUT …/order`), notifications par événement (`GET/PUT /v1/me/notification-prefs[/{event}]`),
 * résumé par courriel (`GET/PUT /v1/me/notification-digest`) et jetons d'accès (`GET/POST /v1/me/tokens`,
 * `DELETE …/{id}`). Les écritures sont consignées et appliquées à l'état simulé. Appelé après `stubApi`
 * (ses routes, enregistrées plus tard, priment).
 */
export async function stubL70Profile(
  page: Page,
): Promise<{ gets: string[]; writes: { method: string; url: string; body: unknown }[] }> {
  const calls = {
    gets: [] as string[],
    writes: [] as { method: string; url: string; body: unknown }[],
  };
  const read = (route: Route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`GET ${url.pathname}${url.search}`);
  };
  const write = (route: Route) => {
    const url = new URL(route.request().url());
    let body: unknown = null;
    try {
      body = route.request().postDataJSON();
    } catch {
      body = route.request().postData();
    }
    calls.writes.push({
      method: route.request().method(),
      url: `${url.pathname}${url.search}`,
      body,
    });
  };
  const ok204 = (route: Route) => route.fulfill({ status: 204 });

  let preferences: Record<string, unknown> = {
    home: 'work',
    locale: 'fr',
    theme: 'system',
    density: 'normal',
    family: 'encre',
  };
  await page.route(/\/v1\/me\/preferences$/, (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, preferences);
    }
    write(route);
    preferences = { ...preferences, ...(route.request().postDataJSON() as object) };
    return json(route, preferences);
  });

  const FAV_A = '11111111-1111-4111-8111-111111111111';
  const FAV_B = '22222222-2222-4222-8222-222222222222';
  let pins = {
    favorites: [
      {
        id: FAV_A,
        kind: 'project',
        project: 'ARI',
        ref: 'ARI',
        label: 'Projet ARI',
        favorite: true,
      },
      {
        id: FAV_B,
        kind: 'tracker',
        project: 'ARI',
        ref: 'BUG',
        label: 'Tracker BUG',
        favorite: true,
      },
    ],
    recents: [],
  };
  await page.route(/\/v1\/me\/pins\/order$/, (route) => {
    write(route);
    const ids = (route.request().postDataJSON() as { ids: string[] }).ids;
    pins = {
      ...pins,
      favorites: [...pins.favorites].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)),
    };
    return ok204(route);
  });
  await page.route(/\/v1\/me\/pins$/, (route) => {
    read(route);
    return json(route, pins);
  });

  let prefs: Record<string, boolean> = {
    transition: true,
    mention: false,
    suspect: true,
    comment: true,
    approval: true,
    weather: true,
    decision: true,
  };
  await page.route(/\/v1\/me\/notification-prefs\/([a-z]+)$/, (route) => {
    write(route);
    const event = new URL(route.request().url()).pathname.split('/').pop()!;
    prefs = { ...prefs, [event]: (route.request().postDataJSON() as { enabled: boolean }).enabled };
    return json(route, { event, enabled: prefs[event] });
  });
  await page.route(/\/v1\/me\/notification-prefs$/, (route) => {
    read(route);
    return json(route, prefs);
  });

  let digest = { enabled: true, hour: 8, timezone: 'UTC', locale: 'fr', available: true };
  await page.route(/\/v1\/me\/notification-digest$/, (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, digest);
    }
    write(route);
    digest = { ...digest, ...(route.request().postDataJSON() as object) };
    return json(route, digest);
  });

  let tokens = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'CI nocturne',
      scope: 'write',
      prefix: 'athp_abc12345',
      expiresAt: '2027-06-01T00:00:00.000Z',
      lastUsedAt: null,
      revokedAt: null,
      createdAt: '2026-05-01T00:00:00.000Z',
    },
  ];
  await page.route(/\/v1\/me\/tokens\/([^/]+)$/, (route) => {
    write(route);
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()!);
    tokens = tokens.map((t) => (t.id === id ? { ...t, revokedAt: '2026-12-02T00:00:00.000Z' } : t));
    return ok204(route);
  });
  await page.route(/\/v1\/me\/tokens$/, (route) => {
    if (route.request().method() === 'GET') {
      read(route);
      return json(route, tokens);
    }
    write(route);
    const body = route.request().postDataJSON() as { name: string; scope: string };
    const view = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      name: body.name,
      scope: body.scope,
      prefix: 'athp_new12345',
      expiresAt: '2027-01-01T00:00:00.000Z',
      lastUsedAt: null,
      revokedAt: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    tokens = [view, ...tokens];
    return json(route, { token: 'athp_secretsecretsecret', view }, 201);
  });
  return calls;
}

/**
 * Contexte de thème d'une série e2e (L84) : `E2E_V2_THEME=famille:mode` (`encre:dark`, `encre-contraste:light`…), lu par
 * `stubApi` (stockage local et préférences du compte) ; sans variable, le thème par défaut (encre, clair).
 */
export function themeContext(): {
  set: boolean;
  family: 'encre' | 'encre-contraste';
  mode: 'light' | 'dark';
  label: string;
} {
  const [rawFamily, rawMode] = (process.env['E2E_V2_THEME'] ?? '').split(':');
  const family = rawFamily === 'encre-contraste' ? 'encre-contraste' : 'encre';
  const mode = rawMode === 'dark' ? 'dark' : 'light';
  return {
    set: Boolean(process.env['E2E_V2_THEME']),
    family,
    mode,
    label: `${family === 'encre' ? 'encre' : 'contraste'}-${mode === 'dark' ? 'sombre' : 'clair'}`,
  };
}

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
let axeSource: string | null = null;

/**
 * Les violations axe-core (WCAG 2.0 à 2.2, A et AA, contrastes compris) de la page dans son état courant. La région
 * d'annonce de React Aria (`[data-live-announcer]`, masquée) est écartée : un bouton `isPending` y annonce son libellé
 * par `<div role="img" aria-labelledby>`, référence qui devient vide quand le bouton disparaît avec sa fenêtre (L84).
 */
export async function axeViolations(page: Page): Promise<string[]> {
  axeSource ??= readFileSync(join(process.cwd(), 'node_modules/axe-core/axe.min.js'), 'utf8');
  await page.evaluate(axeSource);
  return page.evaluate(async (tags) => {
    const result = await (
      window as unknown as {
        axe: {
          run: (
            c: { include: Document[]; exclude: string[][] },
            o: unknown,
          ) => Promise<{
            violations: Array<{
              id: string;
              nodes: Array<{ target: string[]; html: string; failureSummary?: string }>;
            }>;
          }>;
        };
      }
    ).axe.run(
      { include: [document], exclude: [['[data-live-announcer]']] },
      { runOnly: { type: 'tag', values: tags } },
    );
    return result.violations.map(
      (v) =>
        `${v.id} : ${v.nodes
          .slice(0, 3)
          .map(
            (n) =>
              `${n.target.join(' ')} ${n.html.slice(0, 200)} (${(n.failureSummary ?? '').split('\n').slice(1, 2).join('').trim()})`,
          )
          .join(' ; ')}`,
    );
  }, AXE_TAGS);
}

/**
 * Contrôle d'étape des écrans de la phase L (L84) : axe sans violation sur l'état courant (fenêtre ouverte, aperçu affiché)
 * et, avec `CAPTURES_LOT=<lot>` (`CAPTURES_L84=1` vaut `L84`), une capture dans
 * `docs/refonte-ihm/captures/<lot>/<contexte>-<nom>.png` (contexte de `E2E_V2_THEME`). Le thème posé est vérifié sur la racine.
 * Mode `stub` seulement.
 */
export async function atStep(page: Page, name: string): Promise<void> {
  if (!STUB) return;
  const theme = themeContext();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme.family);
  await expect(page.locator('html')).toHaveAttribute('data-mode', theme.mode);
  await page.evaluate(() => document.fonts.ready);
  const found = await axeViolations(page);
  expect(found, `axe ${theme.label} ${name} : ${found.join(' | ')}`).toEqual([]);
  const lot = process.env['CAPTURES_LOT'] ?? (process.env['CAPTURES_L84'] ? 'L84' : '');
  if (!/^L\d+$/.test(lot)) return;
  const out = join(process.cwd(), '..', 'docs', 'refonte-ihm', 'captures', lot);
  mkdirSync(out, { recursive: true });
  await page.screenshot({
    path: join(out, `${theme.label}-${name}.png`),
    animations: 'disabled',
    caret: 'hide',
    mask: [page.locator('time')],
  });
}
