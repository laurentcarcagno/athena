import { readFileSync } from 'node:fs';
import { expect, type Page, type Route } from '@playwright/test';

/** Origine de la v2 en test : celle du BFF (`WEB_ORIGIN`), le serveur de prévisualisation la sert sur le même port. */
export const ORIGIN = `http://localhost:${process.env['E2E_V2_PORT'] ?? '3000'}`;
/** Préfixe de la v2 pendant la refonte (plan, C2). */
export const BASE = '/v2/';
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
  await page.route('**/v1/me/preferences', (route) => json(route, {}));
  await page.route('**/v1/appearance', (route) =>
    json(route, { defaultTheme: 'encre', allowedThemes: [] }),
  );
  // Ce que lit la coque (L17) : interrupteurs de l'organisation, favoris, modules et trackers d'un projet.
  await page.route('**/v1/features', (route) => json(route, {}));
  await page.route('**/v1/me/pins', (route) => json(route, { favorites: [], recents: [] }));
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
