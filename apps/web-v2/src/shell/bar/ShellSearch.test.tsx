// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fr } from '../../i18n/fr';
import type { ProjectData } from '../rail-model';
import { rolesOf } from '../roles';
import { ShellSearch } from './ShellSearch';

const text = fr.shell.bar.palette;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const HIT = {
  key: 'SAT1-REQ-0042',
  project: 'SAT1',
  tracker: 'SRS',
  title: 'Délai de reprise après reset watchdog',
  status: 'review',
  statusName: 'En revue',
  category: 'doing',
  values: {},
  version: 3,
  updatedAt: '2026-11-24T10:00:00.000Z',
};

const DEFINITION = {
  key: 'SRS',
  name: 'Exigences logicielles',
  fields: [],
  statuses: [
    { id: 's1', key: 'review', name: 'En revue', category: 'doing' },
    { id: 's2', key: 'validated', name: 'Validée', category: 'done' },
    { id: 's3', key: 'rejected', name: 'Rejetée', category: 'done' },
  ],
  transitions: [
    { id: 't1', name: 'Valider', fromStatusId: 's1', toStatusId: 's2' },
    {
      id: 't2',
      name: 'Rejeter',
      fromStatusId: 's1',
      toStatusId: 's3',
      conditions: [{ type: 'role', roles: ['athena-admin'] }],
    },
    { id: 't3', name: 'Rouvrir', fromStatusId: 's2', toStatusId: 's1' },
  ],
};

const PROJECT: ProjectData = {
  project: 'SAT1',
  modules: new Set(['overview', 'trackers']),
  trackers: [{ key: 'SRS', name: 'Exigences logicielles', category: 'engineering' }],
};

interface World {
  search?: (query: string) => Response;
  transitionResult?: () => Response;
}

function stubApi(world: World = {}) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ method, url, ...(body === undefined ? {} : { body }) });
      if (url.startsWith('/v1/search?'))
        return world.search
          ? world.search(decodeURIComponent(url))
          : json(200, { total: 1, hits: [HIT] });
      if (url === '/v1/projects') return json(200, [{ key: 'SAT1', name: 'Logiciel de vol' }]);
      if (url.endsWith('/artifacts/SAT1-REQ-0042') && method === 'GET')
        return json(200, {
          id: 'a',
          key: HIT.key,
          trackerKey: 'SRS',
          status: 'review',
          version: 3,
          values: {},
        });
      if (url.endsWith('/trackers/SRS')) return json(200, DEFINITION);
      if (url.endsWith('/transitions') && method === 'POST')
        return world.transitionResult ? world.transitionResult() : json(200, {});
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

interface Props {
  roles?: string[];
  protection?: string;
}

function renderSearch({ roles = ['athena-team-member'], protection = '' }: Props = {}) {
  const navigate = vi.fn();
  const openTicket = vi.fn();
  render(
    <ShellSearch
      isOpen
      onOpenChange={() => undefined}
      roles={rolesOf(roles)}
      rawRoles={roles}
      project={PROJECT}
      projectKey="SAT1"
      protection={protection}
      navigate={navigate}
      openTicket={openTicket}
    />,
  );
  return Object.assign(navigate, { openTicket });
}

const searches = (calls: { url: string }[]) =>
  calls.filter((c) => c.url.startsWith('/v1/search?')).map((c) => decodeURIComponent(c.url));

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => undefined;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('palette de la coque : tickets sur tous les projets', () => {
  it('une clé sans ses zéros : « Recherche en cours » puis le ticket, trouvé par une seule requête ATQL', async () => {
    const calls = stubApi();
    renderSearch();
    const user = userEvent.setup();
    await user.type(await screen.findByRole('combobox'), 'req-42');
    // la réponse n'est pas là : la palette le dit, elle ne conclut pas « aucun résultat »
    expect(screen.getByText(text.searching)).toBeTruthy();
    expect(screen.queryByText(/Aucun résultat pour/)).toBeNull();
    const option = await screen.findByRole('option', { name: /SAT1-\s*REQ-0042/ });
    expect(option.textContent).toContain('Délai de reprise après reset watchdog');
    expect(option.textContent).toContain('En revue');
    await waitFor(() => expect(screen.queryByText(text.searching)).toBeNull());
    expect(searches(calls)).toEqual([
      '/v1/search?q=(key ~ "req-42" OR title ~ "req-42" OR key ~ "req-0042")&limit=12',
    ]);
  });

  it('une frappe rapide ne lance qu’une recherche', async () => {
    const calls = stubApi();
    renderSearch();
    const user = userEvent.setup();
    await user.type(await screen.findByRole('combobox'), 'watchdog');
    await screen.findByRole('option', { name: /SAT1-\s*REQ-0042/ });
    expect(searches(calls)).toHaveLength(1);
  });

  it('une saisie d’un seul caractère ne cherche rien', async () => {
    const calls = stubApi();
    renderSearch();
    await userEvent.setup().type(await screen.findByRole('combobox'), 'w');
    expect(searches(calls)).toEqual([]);
    expect(screen.queryByText(text.searching)).toBeNull();
  });

  it('choisir le ticket ouvre sa fiche, adresse du contrat', async () => {
    stubApi();
    const navigate = renderSearch();
    const user = userEvent.setup();
    await user.type(await screen.findByRole('combobox'), 'SAT1-REQ-0042');
    await user.click(await screen.findByRole('option', { name: /SAT1-\s*REQ-0042/ }));
    expect(navigate).toHaveBeenCalledWith('/p/SAT1/a/SAT1-REQ-0042');
  });

  it('les projets visibles sont lus à l’ouverture et se choisissent', async () => {
    const calls = stubApi();
    const navigate = renderSearch();
    const option = await screen.findByRole('option', { name: /Logiciel de vol/ });
    expect(calls.filter((c) => c.url === '/v1/projects')).toHaveLength(1);
    await userEvent.setup().click(option);
    expect(navigate).toHaveBeenCalledWith('/p/SAT1');
  });

  it('une recherche qui échoue le dit sous la liste et garde les autres lignes', async () => {
    stubApi({ search: () => json(500, { error: 'panne' }) });
    renderSearch();
    await userEvent.setup().type(await screen.findByRole('combobox'), 'logiciel');
    expect(await screen.findByText(text.searchFailed)).toBeTruthy();
    expect(screen.getByRole('option', { name: /Logiciel de vol/ })).toBeTruthy();
  });
});

describe('palette de la coque : actions et droits', () => {
  it('le ticket du dessus offre les transitions que le rôle peut faire, et l’action les exécute avec la version lue', async () => {
    const calls = stubApi();
    renderSearch();
    const user = userEvent.setup();
    await user.type(await screen.findByRole('combobox'), 'SAT1-REQ-0042');
    // « Rejeter » est réservée à l'administrateur ; « Rouvrir » part d'un autre état
    const action = await screen.findByRole('option', {
      name: new RegExp(text.transition('SAT1-REQ-0042', 'Validée')),
    });
    expect(screen.queryByRole('option', { name: /Rejetée/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Rouvrir|En revue »/ })).toBeNull();
    await user.click(action);
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')).toMatchObject({
        url: '/v1/projects/SAT1/artifacts/SAT1-REQ-0042/transitions',
        body: { name: 'Valider', version: 3 },
      }),
    );
  });

  it('un administrateur a aussi la transition réservée à son rôle', async () => {
    stubApi();
    renderSearch({ roles: ['athena-admin'] });
    await userEvent.setup().type(await screen.findByRole('combobox'), 'SAT1-REQ-0042');
    expect(
      await screen.findByRole('option', {
        name: new RegExp(text.transition('SAT1-REQ-0042', 'Rejetée')),
      }),
    ).toBeTruthy();
  });

  it('un directeur lit sans écrire : aucune action, aucune lecture de transition', async () => {
    const calls = stubApi();
    renderSearch({ roles: ['athena-director'] });
    await userEvent.setup().type(await screen.findByRole('combobox'), 'SAT1-REQ-0042');
    await screen.findByRole('option', { name: /SAT1-\s*REQ-0042/ });
    expect(screen.queryByText(text.groups.actions)).toBeNull();
    expect(calls.some((c) => c.url.includes('/artifacts/') || c.url.includes('/trackers/'))).toBe(
      false,
    );
  });

  it('un compte `finance` seul n’appelle ni la recherche ni la liste des projets', async () => {
    const calls = stubApi();
    renderSearch({ roles: ['athena-finance'] });
    await userEvent.setup().type(await screen.findByRole('combobox'), 'watchdog');
    expect(calls).toEqual([]);
  });

  it('une transition refusée par le serveur ne casse pas la palette', async () => {
    stubApi({ transitionResult: () => json(409, { error: 'Version périmée.' }) });
    renderSearch();
    const user = userEvent.setup();
    await user.type(await screen.findByRole('combobox'), 'SAT1-REQ-0042');
    await user.click(
      await screen.findByRole('option', {
        name: new RegExp(text.transition('SAT1-REQ-0042', 'Validée')),
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
  });

  it('« Créer un ticket dans … » n’est pas offerte tant que la création n’existe pas (L30)', async () => {
    stubApi();
    renderSearch();
    await screen.findByRole('option', { name: /Logiciel de vol/ });
    expect(screen.queryByRole('option', { name: /Créer un ticket/ })).toBeNull();
    expect(screen.queryByText(text.groups.actions)).toBeNull();
  });

  it('la légende annonce le tiroir : Ctrl Entrée sur un ticket l’ouvre dans le tiroir, Entrée ouvre la page', async () => {
    stubApi();
    const navigate = renderSearch();
    const user = userEvent.setup();
    await user.type(await screen.findByRole('combobox'), 'SAT1-REQ-0042');
    expect(screen.getByText(text.footer.drawer)).toBeTruthy();
    await screen.findByRole('option', { name: /SAT1-\s*REQ-0042/ });
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(navigate.openTicket).toHaveBeenCalledWith('SAT1-REQ-0042');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Entrée ouvre la page complète du ticket, sans tiroir', async () => {
    stubApi();
    const navigate = renderSearch();
    const user = userEvent.setup();
    await user.type(await screen.findByRole('combobox'), 'SAT1-REQ-0042');
    await screen.findByRole('option', { name: /SAT1-\s*REQ-0042/ });
    await user.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledWith('/p/SAT1/a/SAT1-REQ-0042');
    expect(navigate.openTicket).not.toHaveBeenCalled();
  });
});

describe('palette de la coque : titre en lecture restreinte', () => {
  const refuse = (query: string) =>
    query.includes('title ~')
      ? json(422, { error: 'Champ non accessible : title' })
      : json(200, { total: 1, hits: [HIT] });

  it('le serveur refuse la requête qui nomme le titre : la palette relance sur la clé seule et trouve le ticket', async () => {
    const calls = stubApi({ search: refuse });
    renderSearch();
    await userEvent.setup().type(await screen.findByRole('combobox'), 'SAT1-REQ-0042');
    expect(await screen.findByRole('option', { name: /SAT1-\s*REQ-0042/ })).toBeTruthy();
    expect(screen.queryByText(text.searchFailed)).toBeNull();
    const asked = searches(calls);
    expect(asked).toHaveLength(2);
    expect(asked[0]).toContain('title ~');
    expect(asked[1]).toBe('/v1/search?q=(key ~ "SAT1-REQ-0042")&limit=12');
  });

  it('le refus est retenu : la saisie suivante ne nomme plus le titre', async () => {
    const calls = stubApi({ search: refuse });
    renderSearch();
    const user = userEvent.setup();
    const field = await screen.findByRole('combobox');
    await user.type(field, 'SAT1-REQ-0042');
    await screen.findByRole('option', { name: /SAT1-\s*REQ-0042/ });
    const before = searches(calls).length;
    await user.type(field, '{Backspace}{Backspace}');
    await waitFor(() => expect(searches(calls).length).toBeGreaterThan(before));
    expect(
      searches(calls)
        .slice(before)
        .every((q) => !q.includes('title ~')),
    ).toBe(true);
  });

  it('un 422 qui ne vise pas le titre (requête trop longue) est une panne : le titre reste cherché ensuite', async () => {
    const calls = stubApi({ search: () => json(422, { error: 'Requête trop longue' }) });
    renderSearch();
    const user = userEvent.setup();
    const field = await screen.findByRole('combobox');
    await user.type(field, 'logiciel');
    expect(await screen.findByText(text.searchFailed)).toBeTruthy();
    expect(searches(calls)).toHaveLength(1);
    expect(searches(calls)[0]).toContain('title ~');
    await user.type(field, 's');
    await waitFor(() => expect(searches(calls)).toHaveLength(2));
    expect(searches(calls)[1]).toContain('title ~');
  });

  it('le titre refusé, puis la clé seule refusée aussi : c’est une panne, dite sous la liste', async () => {
    const calls = stubApi({ search: () => json(422, { error: 'Champ non accessible : title' }) });
    renderSearch();
    await userEvent.setup().type(await screen.findByRole('combobox'), 'logiciel');
    expect(await screen.findByText(text.searchFailed)).toBeTruthy();
    expect(searches(calls)).toHaveLength(2);
    expect(searches(calls)[1]).not.toContain('title ~');
  });

  it('un autre refus (500) n’est pas relancé : c’est une panne, dite sous la liste', async () => {
    const calls = stubApi({ search: () => json(500, { error: 'panne' }) });
    renderSearch();
    await userEvent.setup().type(await screen.findByRole('combobox'), 'logiciel');
    expect(await screen.findByText(text.searchFailed)).toBeTruthy();
    expect(searches(calls)).toHaveLength(1);
  });

  it('un ticket sans projet n’a ni ligne ni appel vers /v1/projects//', async () => {
    const calls = stubApi({
      search: () => json(200, { total: 1, hits: [{ ...HIT, project: undefined }] }),
    });
    renderSearch();
    await userEvent.setup().type(await screen.findByRole('combobox'), 'watchdog');
    await waitFor(() => expect(screen.queryByText(text.searching)).toBeNull());
    expect(screen.queryByRole('option', { name: /SAT1-\s*REQ-0042/ })).toBeNull();
    expect(calls.some((c) => c.url.includes('/projects//'))).toBe(false);
  });
});

describe('palette de la coque : marquage', () => {
  it('le niveau de protection de l’instance est rappelé en tête de la fenêtre', async () => {
    stubApi();
    renderSearch({ protection: 'Diffusion restreinte' });
    const note = await screen.findByRole('note');
    expect(note.textContent).toContain('Diffusion restreinte');
    expect(note.textContent).toContain(fr.shell.markingDetail);
  });

  it('sans niveau de protection, pas de rappel', async () => {
    stubApi();
    renderSearch();
    await screen.findByRole('combobox');
    expect(screen.queryByRole('note')).toBeNull();
  });
});
