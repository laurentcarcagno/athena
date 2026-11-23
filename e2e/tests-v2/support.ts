import { readFileSync } from 'node:fs';
import { expect, type Page, type Route } from '@playwright/test';

/** Origine de la v2 en test : celle du BFF (`WEB_ORIGIN`), le serveur de prévisualisation la sert sur le même port. */
export const ORIGIN = 'http://localhost:3000';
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
      report(`${e.violatedDirective} ${e.blockedURI || 'en ligne'} (${e.sourceFile || 'page'}:${e.lineNumber})`);
    });
  }, ORIGIN);
  page.on('console', (message) => {
    if (/Content Security Policy|Refused to (apply|load|execute|connect|frame|evaluate)/.test(message.text()))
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
    if (message.type() === 'error' && source.startsWith(ORIGIN)) found.push(`console : ${message.text()} (${source})`);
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
 * Simule l'API pour le mode `stub` (CI sans Keycloak) : la session, les préférences et l'apparence que lit l'écran de démarrage.
 * Toute autre requête `/v1` est refusée en 501 et consignée dans la liste rendue : le test échoue si l'écran appelle autre chose.
 */
export async function stubApi(page: Page, options: { authenticated: boolean } = { authenticated: true }): Promise<string[]> {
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
            user: { id: 'u1', username: 'admin.dev', name: 'Admin Dev', email: null, roles: ['athena-admin'], groups: [] },
          }
        : { authenticated: false },
    ),
  );
  await page.route('**/v1/me/preferences', (route) => json(route, {}));
  await page.route('**/v1/appearance', (route) => json(route, { defaultTheme: 'encre', allowedThemes: [] }));
  return unexpected;
}

/** Connexion par la page d'identité (Keycloak de développement), puis retour sur la v2. */
export async function login(page: Page, path: string, username = 'admin.dev', password = 'dev-only-admin'): Promise<void> {
  await page.goto(path);
  await page.waitForURL(/localhost:8080\/realms\/athena/);
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await page.waitForURL((url) => url.origin === ORIGIN);
}

/** L'écran de démarrage de la v2 est affiché (titre de niveau 1 et thème posé sur la racine). */
export async function expectStart(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: /Nouvelle interface d’Athena/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', /.+/);
}
