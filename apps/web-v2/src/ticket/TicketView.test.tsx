// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Artifact, TrackerDefinition } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShortcutsProvider } from '../shell/keys/registry';
import { reloadSettings } from '../shell/keys/settings';
import { notify } from '../shell/toasts';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion, createToastQueue, showToast } from '@athena/ui-v2';
import { registerFieldType } from './field-types';
import { TicketView } from './TicketView';
import { LOCK_RELEASE_DELAY_MS } from './use-ticket-lock';
import { resetTrackerTypes } from './use-ticket-meta';

vi.mock('../shell/toasts', () => ({ notify: vi.fn(), toastQueue: {} }));

const t = fr.ticket;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const status = (key: string, name: string, color: string) => ({
  id: `s-${key}`,
  key,
  name,
  category: 'doing',
  color,
});

const TRACKER: TrackerDefinition = {
  key: 'SRS',
  name: 'Exigences logicielles',
  typeKey: 'requirement',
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
      key: 'description',
      label: 'Description',
      type: 'richtext',
      config: {},
      required: false,
      semanticRole: null,
    },
    {
      id: '3',
      key: 'priority',
      label: 'Priorité',
      type: 'select',
      config: { options: ['Basse', 'Haute'] },
      required: false,
      semanticRole: null,
    },
    {
      id: '4',
      key: 'points',
      label: 'Points',
      type: 'number',
      config: {},
      required: false,
      semanticRole: null,
    },
    {
      id: '5',
      key: 'due',
      label: 'Échéance',
      type: 'date',
      config: {},
      required: false,
      semanticRole: null,
    },
    {
      id: '6',
      key: 'owner',
      label: 'Responsable',
      type: 'user',
      config: {},
      required: false,
      semanticRole: null,
    },
    {
      id: '7',
      key: 'critical',
      label: 'Critique',
      type: 'checkbox',
      config: {},
      required: false,
      semanticRole: null,
    },
    {
      id: '8',
      key: 'reason',
      label: 'Motif',
      type: 'text',
      config: { visibleWhen: { field: 'priority', in: ['Haute'] } },
      required: false,
      semanticRole: null,
    },
    {
      id: '9',
      key: 'tags',
      label: 'Étiquettes',
      type: 'multiselect',
      config: { options: ['a', 'b'] },
      required: false,
      semanticRole: null,
    },
  ],
  layout: {
    sections: [
      { title: 'Texte', fields: [{ key: 'description', span: 3 }] },
      {
        title: 'Suivi',
        fields: [
          { key: 'owner', span: 1 },
          { key: 'priority', span: 1 },
          { key: 'points', span: 1 },
          { key: 'due', span: 1 },
          { key: 'critical', span: 1 },
          { key: 'reason', span: 1 },
          { key: 'tags', span: 1 },
        ],
      },
    ],
  },
  statuses: [
    status('draft', 'Brouillon', 'gray'),
    status('review', 'En revue', 'yellow'),
    status('done', 'Validée', 'green'),
  ],
  transitions: [
    { id: 't1', name: 'Valider', fromStatusId: 's-review', toStatusId: 's-done' },
    { id: 't2', name: 'Renvoyer en brouillon', fromStatusId: 's-review', toStatusId: 's-draft' },
  ],
};

const ARTIFACT: Artifact = {
  id: 'a1',
  key: 'SAT1-REQ-0042',
  trackerKey: 'SRS',
  status: 'review',
  version: 4,
  values: {
    title: 'Délai de reprise après reset watchdog',
    description: 'Le logiciel **doit** reprendre en moins de 2 s.',
    priority: 'Haute',
    points: 3.5,
    due: '2026-11-25',
    owner: 'u-1',
    critical: true,
    reason: 'Sécurité',
    tags: ['a', 'b'],
  },
  userNames: { 'u-1': 'Laurent C.' },
};

/** Le verrou d'édition vu par la fausse API : `held` est ce que dit `GET …/lock`, et `PUT`, `DELETE` et la reprise le font évoluer. */
interface LockWorld {
  held?: { holder: string; holderName: string; since: string; expiresAt: string } | null;
  /** Remplace la réponse d'un `PUT …/lock` (prise ou renouvellement). */
  put?: () => Response | Promise<Response>;
  /** Remplace la réponse d'une reprise forcée. */
  takeover?: () => Response | Promise<Response>;
}

const ME = 'u-ada';
const lockView = (holder: string, holderName: string, at = '2026-11-26T10:00:00.000Z') => ({
  holder,
  holderName,
  since: at,
  expiresAt: '2026-11-26T10:05:00.000Z',
  mine: holder === ME,
});
const lockedBody = (holderName = 'Alice Martin', holder = 'u-alice') => ({
  error: 'locked',
  message: `Le ticket SAT1-REQ-0042 est en cours de modification par ${holderName}.`,
  details: [],
  lock: {
    key: 'SAT1-REQ-0042',
    holder,
    holderName,
    since: '2026-11-26T10:00:00.000Z',
    expiresAt: '2026-11-26T10:05:00.000Z',
  },
});

interface World {
  roles?: string[];
  lock?: LockWorld;
  artifact?: Artifact;
  /** Réponse d'un PATCH ; par défaut le serveur applique les valeurs et passe à la version suivante. */
  patch?: (body: {
    values: Record<string, unknown>;
    version: number;
  }) => Response | Promise<Response>;
  transition?: (body: { name: string; version: number }) => Response | Promise<Response>;
  /** Ce que lit `GET` du ticket (la version du serveur, qui peut avoir pris de l'avance). */
  server?: () => Artifact;
  history?: unknown;
  link?: (body: { to: string; type: string }) => Response | Promise<Response>;
  /** Pour essayer un validateur `required_fields`. */
  tracker?: TrackerDefinition;
  /** Les membres du projet (`GET …/members`) ; par défaut deux personnes. */
  members?: () => Response | Promise<Response>;
  /** Les types de lien du projet. */
  linkTypes?: unknown[];
  /** Ce que rend `GET …/links` (les liens du ticket) ; par défaut aucun. */
  links?: unknown;
  /** Ce que rend `GET …/doc-links` (les citations de documents) ; par défaut aucune. */
  docLinks?: unknown;
  /** Retient la réponse de `GET …/links` tant que la promesse rendue n'est pas tenue (latence réseau réelle). */
  linksGate?: () => Promise<void> | undefined;
  /** `GET …/links` et `GET …/doc-links` répondent 500. */
  linksFail?: boolean;
  docLinksFail?: boolean;
  /** Les tickets reliés (`GET …/artifacts/:clé`) et leurs trackers (`GET …/trackers/:clé`). */
  artifacts?: Record<string, Artifact | number>;
  trackers?: Record<string, TrackerDefinition>;
  /** Réponse d'un retrait de lien, d'un acquittement de lien ou d'une citation. */
  write?: (method: string, url: string) => Response | Promise<Response>;
  /** `GET …/export-control` (L62) : ayants droit du contrôle export et tickets marqués. */
  exportControl?: unknown;
  /** `GET …/artifacts/:clé/sprint` (L78) : le sprint du ticket, lu à chaque appel ; sans lui, 404 (bloc absent). */
  sprint?: () => unknown;
  /** `GET …/sprints` (L78) : les sprints du projet. */
  sprints?: unknown[];
  /** Retrait ou ajout d'un ticket à un sprint (L78) ; par défaut 204. */
  sprintWrite?: (method: string, url: string) => Response | Promise<Response>;
  /** `GET …/docs` et `GET …/docs/search` (L78) : documents du projet et résultats de recherche. */
  docs?: unknown[];
  docHits?: unknown[];
  /** `POST …/doc-links` (L78) ; par défaut 204. */
  citation?: (body: { source: string; uid: string }) => Response | Promise<Response>;
}

function stubApi(world: World = {}) {
  const calls: { method: string; url: string; body?: any }[] = [];
  let current = world.artifact ?? ARTIFACT;
  let held = world.lock?.held ?? null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url, ...(body ? { body } : {}) });
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: ME,
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: world.roles ?? ['athena-team-member'],
            groups: [],
          },
        });
      if (/\/lock$/.test(url)) {
        if (method === 'GET')
          return json(200, {
            lock: held ? lockView(held.holder, held.holderName, held.since) : null,
          });
        if (method === 'DELETE') {
          if (held?.holder === ME) held = null;
          return new Response(null, { status: 204 });
        }
        if (world.lock?.put) return world.lock.put();
        if (held && held.holder !== ME) return json(423, lockedBody(held.holderName, held.holder));
        held = {
          holder: ME,
          holderName: 'Ada',
          since: '2026-11-26T10:00:00.000Z',
          expiresAt: '2026-11-26T10:05:00.000Z',
        };
        return json(200, { lock: lockView(ME, 'Ada') });
      }
      if (/\/lock\/takeover$/.test(url)) {
        if (world.lock?.takeover) return world.lock.takeover();
        held = {
          holder: ME,
          holderName: 'Ada',
          since: '2026-11-26T10:00:00.000Z',
          expiresAt: '2026-11-26T10:05:00.000Z',
        };
        return json(200, { lock: lockView(ME, 'Ada'), previousHolder: 'u-alice' });
      }
      if (/\/trackers\/SRS$/.test(url)) return json(200, world.tracker ?? TRACKER);
      const trackerKey = /\/trackers\/([^/]+)$/.exec(url)?.[1];
      if (trackerKey && world.trackers?.[trackerKey]) return json(200, world.trackers[trackerKey]);
      const neighborKey = /\/artifacts\/([^/]+)$/.exec(url)?.[1];
      const neighbor = neighborKey ? world.artifacts?.[neighborKey] : undefined;
      if (neighbor !== undefined && method === 'GET')
        return typeof neighbor === 'number' ? json(neighbor, { error: 'x' }) : json(200, neighbor);
      // le sprint du ticket et les documents à citer (L78)
      if (/\/artifacts\/[^/]+\/sprint$/.test(url))
        return world.sprint ? json(200, world.sprint()) : json(404, { error: 'inconnu' });
      if (url === '/v1/projects/SAT1/sprints') return json(200, world.sprints ?? []);
      if (/\/sprints\/[^/]+\/items(\/[^/]+)?$/.test(url))
        return world.sprintWrite
          ? world.sprintWrite(method, url)
          : new Response(null, { status: 204 });
      if (url === '/v1/projects/SAT1/docs') return json(200, world.docs ?? []);
      if (url.startsWith('/v1/projects/SAT1/docs/search?')) return json(200, world.docHits ?? []);
      if (url.endsWith('/doc-links') && method === 'POST')
        return world.citation ? world.citation(body) : new Response(null, { status: 204 });
      if (
        world.write &&
        (method === 'DELETE' || /\/clear-suspect$|\/acknowledge$/.test(url)) &&
        !/\/lock$/.test(url)
      )
        return world.write(method, url);
      if (
        /\/(clear-suspect|acknowledge)$/.test(url) ||
        (method === 'DELETE' && /\/links\//.test(url))
      )
        return new Response(null, { status: 204 });
      if (/\/artifacts\/[^/]+$/.test(url) && method === 'GET')
        return json(200, world.server?.() ?? current);
      if (/\/artifacts\/[^/]+$/.test(url) && method === 'PATCH') {
        if (world.patch) return world.patch(body);
        current = {
          ...current,
          values: { ...current.values, ...body.values },
          version: current.version + 1,
        };
        return json(200, current);
      }
      if (url.endsWith('/transitions') && method === 'POST') {
        if (world.transition) return world.transition(body);
        const to = body.name === 'Valider' ? 'done' : 'draft';
        current = { ...current, status: to, version: current.version + 1 };
        return json(200, current);
      }
      if (url.endsWith('/history'))
        return json(
          200,
          world.history ?? [
            {
              version: 4,
              diff: {},
              gitSha: null,
              at: new Date(Date.now() - 2 * 3600_000).toISOString(),
              actor: 'Laurent C.',
            },
            { version: 1, diff: {}, gitSha: null, at: '2026-10-01T08:00:00Z', actor: 'Chloé R.' },
          ],
        );
      if (url === '/v1/tracker-types') return json(200, [{ key: 'requirement', name: 'Exigence' }]);
      if (url === '/v1/projects/SAT1/members')
        return world.members
          ? world.members()
          : json(200, [
              { subject: 'u-1', username: 'laurent', displayName: 'Laurent C.', role: 'manager' },
              { subject: 'u-2', username: 'chloe', displayName: 'Chloé R.', role: 'member' },
            ]);
      if (url === '/v1/projects/SAT1/link-types')
        return json(
          200,
          world.linkTypes ?? [
            { key: 'blocks', outwardLabel: 'bloque', inwardLabel: 'est bloqué par' },
            { key: 'relates', outwardLabel: 'est lié à', inwardLabel: 'est lié à' },
          ],
        );
      if (url.startsWith('/v1/search?'))
        return json(200, {
          total: 2,
          hits: [
            {
              key: 'SAT1-REQ-0007',
              project: 'SAT1',
              tracker: 'SRS',
              title: 'Reprise à froid',
              status: 'review',
              statusName: 'En revue',
              category: 'doing',
              values: {},
              version: 1,
              updatedAt: '',
            },
            {
              key: 'SAT1-REQ-0042',
              project: 'SAT1',
              tracker: 'SRS',
              title: 'Lui-même',
              status: 'review',
              statusName: 'En revue',
              category: 'doing',
              values: {},
              version: 1,
              updatedAt: '',
            },
          ],
        });
      if (url.endsWith('/links') && method === 'POST')
        return world.link ? world.link(body) : json(200, { id: 'l1' });
      if (url.endsWith('/links') && method === 'GET') await world.linksGate?.();
      if (url.endsWith('/links') && method === 'GET')
        return world.linksFail
          ? json(500, { error: 'boom', message: 'Panne.' })
          : json(200, world.links ?? []);
      if (url.endsWith('/doc-links') && method === 'GET')
        return world.docLinksFail
          ? json(500, { error: 'boom', message: 'Panne.' })
          : json(200, world.docLinks ?? []);
      // le contrôle export du projet (L62) : ayants droit et tickets marqués
      if (url.endsWith('/export-control') && method === 'GET')
        return json(
          200,
          world.exportControl ?? {
            members: [{ subject: ME, username: 'ada', displayName: 'Ada' }],
            marked: 2,
          },
        );
      // le marquage du ticket (L62) : la version passe à la suivante
      if (url.endsWith('/marking') && method === 'PUT')
        return json(200, {
          key: 'SAT1-REQ-0042',
          exportControl: body.exportControl,
          version: current.version + 1,
        });
      // la discussion (L27) : commentaires et pièces jointes vides, tickets citables du projet
      if (url.endsWith('/comments') && method === 'GET') return json(200, []);
      if (url.endsWith('/attachments') && method === 'GET') return json(200, []);
      if (url.startsWith('/v1/projects/SAT1/search?')) return json(200, { total: 0, hits: [] });
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function mount(
  mode: 'page' | 'drawer' = 'page',
  artifact: Artifact = ARTIFACT,
  tracker: TrackerDefinition = TRACKER,
  onOpen?: (href: string) => void,
) {
  return render(
    <SessionProvider>
      <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
        <TicketView
          project="SAT1"
          artifact={artifact}
          tracker={tracker}
          mode={mode}
          {...(onOpen ? { onOpen } : {})}
        />
      </ShortcutsProvider>
    </SessionProvider>,
  );
}

/** La région qui annonce l'enregistrement : la seule `status` de la fiche qui porte ce style (d'autres régions peuvent exister autour). */
const saveRegion = () => document.querySelector('.ath-ticket__save') as HTMLElement;
const patches = (calls: ReturnType<typeof stubApi>) => calls.filter((c) => c.method === 'PATCH');

beforeEach(() => {
  vi.mocked(notify).mockClear();
  localStorage.clear();
  reloadSettings();
  resetTrackerTypes();
});
afterEach(() => vi.unstubAllGlobals());

describe('en-tête de la fiche', () => {
  it('clé à copier, type, version, dernière modification, auteur, protection, titre, statut', async () => {
    stubApi();
    // `userEvent.setup()` pose son propre presse-papiers : il se prépare avant l'espion
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    mount();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Délai de reprise après reset watchdog',
    );
    await waitFor(() =>
      expect(
        screen.getByText((text) =>
          text
            .replace(/\s/g, ' ')
            .includes(
              'Exigence · version 4 · modifiée il y a 2 h par Laurent C. · créée par Chloé R.',
            ),
        ),
      ).toBeTruthy(),
    );
    expect(screen.getByText('Non protégé')).toBeTruthy();
    expect(screen.getByText('En revue')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: t.copyKey('SAT1-REQ-0042') }));
    expect(writeText).toHaveBeenCalledWith('SAT1-REQ-0042');
  });

  it('une protection de contrôle à l’export s’écrit dans la pastille', async () => {
    stubApi();
    mount('page', { ...ARTIFACT, exportControl: 'ITAR' });
    expect(
      (await screen.findByText('ITAR')).closest('[data-level]')?.getAttribute('data-level'),
    ).toBe('ITAR');
  });

  it('marquage (L62) : un administrateur marque le ticket — aperçu d’impact avant validation, PUT consigné, pastille à jour', async () => {
    const calls = stubApi({ roles: ['athena-admin'] });
    const user = userEvent.setup();
    mount();
    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('button', { name: t.marking.button }));
    await user.click(await screen.findByRole('menuitem', { name: 'ITAR' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: t.marking.dialog.title('SAT1-REQ-0042'),
    });
    // aperçu d'impact affiché avant le bouton « Valider » (règle de la phase J)
    expect(within(dialog).getByText(t.marking.impact.title)).toBeTruthy();
    expect(
      within(dialog).getByText(
        /passe de « Non protégé » à « ITAR » ; la version du ticket augmente de 1/,
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText(t.marking.impact.readers(1))).toBeTruthy();
    expect(within(dialog).getByText(t.marking.impact.audit)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: t.marking.dialog.confirm }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'PUT' &&
            c.url.endsWith('/artifacts/SAT1-REQ-0042/marking') &&
            c.body?.exportControl === 'ITAR',
        ),
      ).toBe(true),
    );
    // la pastille de l'en-tête passe à ITAR sans attendre le flux
    await waitFor(() =>
      expect(document.querySelector('.ath-ticket__protection')?.getAttribute('data-level')).toBe(
        'ITAR',
      ),
    );
  });

  it('marquage (L62) : retirer le marquage d’un ticket marqué, PUT à null consigné', async () => {
    const calls = stubApi({ roles: ['athena-pm', 'athena-team-member'] });
    const user = userEvent.setup();
    mount('page', { ...ARTIFACT, exportControl: 'EAR' });
    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('button', { name: 'EAR' }));
    await user.click(await screen.findByRole('menuitem', { name: t.marking.unmark }));
    const dialog = await screen.findByRole('alertdialog', {
      name: t.marking.dialog.title('SAT1-REQ-0042'),
    });
    expect(within(dialog).getByText(t.marking.impact.unmarkNote)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: t.marking.dialog.confirm }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.method === 'PUT' && c.url.endsWith('/marking') && c.body?.exportControl === null,
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(screen.getByText('Non protégé')).toBeTruthy());
  });

  it('marquage (L62) : un membre d’équipe ne voit pas le menu', async () => {
    stubApi({ roles: ['athena-team-member'] });
    mount();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: t.marking.button })).toBeNull();
  });

  it('transitions visibles depuis le statut courant, Lier, chronomètre et analyse d’impact', async () => {
    stubApi();
    mount();
    const group = await screen.findByRole('group', { name: t.transitions.label });
    // la touche `T` est écrite sur la première seulement
    const names = within(group)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(names[0]).toMatch(/^Valider/);
    expect(names[1]).toBe('Renvoyer en brouillon');
    expect(screen.getByRole('button', { name: new RegExp(t.actions.link) })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.actions.timerStart })).toBeTruthy();
    // l'analyse d'impact n'a pas d'API (B-13) : elle n'est pas offerte
    expect(screen.queryByRole('button', { name: /impact/i })).toBeNull();
  });

  it('un rôle en lecture seule (directeur) ne voit ni transition, ni action, ni bouton de modification', async () => {
    stubApi({ roles: ['athena-director'] });
    mount();
    await screen.findByRole('heading', { level: 1 });
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: t.transitions.label })).toBeNull(),
    );
    expect(screen.queryByRole('button', { name: t.actions.timerStart })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /^Modifier/ })).toHaveLength(0);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('dans le tiroir, le titre est un titre de niveau 2', async () => {
    stubApi();
    mount('drawer');
    expect(
      (await screen.findByRole('heading', { level: 2, name: /Délai de reprise/ })).textContent,
    ).toContain('Délai');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });
});

describe('champs selon la disposition du tracker', () => {
  it('sections dans l’ordre, valeurs mises en forme, champ conditionnel selon les valeurs', async () => {
    stubApi();
    mount();
    const aside = await screen.findByRole('complementary', { name: t.infoLabel });
    expect(within(aside).getByRole('heading', { level: 2, name: 'Suivi' })).toBeTruthy();
    const labels = [...aside.querySelectorAll('.ath-ticket__fields dt')].map((n) => n.textContent);
    expect(labels).toEqual([
      'Responsable',
      'Priorité',
      'Points',
      'Échéance',
      'Critique',
      'Motif',
      'Étiquettes',
    ]);
    expect(within(aside).getByText('Laurent C.')).toBeTruthy();
    expect(within(aside).getByRole('button', { name: new RegExp('^3,5, ') })).toBeTruthy();
    expect(within(aside).getByText('a, b')).toBeTruthy();
    // le texte riche est le corps de la fiche, sous son titre
    expect(screen.getByRole('heading', { level: 2, name: 'Description' })).toBeTruthy();
    expect(screen.getByText('doit').tagName).toBe('STRONG');
  });

  it('un champ dont la condition n’est pas remplie disparaît', async () => {
    stubApi();
    mount('page', { ...ARTIFACT, values: { ...ARTIFACT.values, priority: 'Basse' } });
    const aside = await screen.findByRole('complementary', { name: t.infoLabel });
    expect([...aside.querySelectorAll('dt')].map((n) => n.textContent)).not.toContain('Motif');
  });
});

describe('édition en place', () => {
  it('le titre s’enregistre à Entrée : affiché tout de suite, envoyé avec la version lue, annoncé', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: 'Délai de reprise après reset watchdog',
      }),
    );
    const input = screen.getByRole('textbox', { name: 'Titre' });
    await user.clear(input);
    await user.type(input, 'Nouveau titre{Enter}');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nouveau titre');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body).toEqual({ values: { title: 'Nouveau titre' }, version: 4 });
    await waitFor(() => expect(saveRegion().textContent).toMatch(/^Enregistré à \d\d:\d\d\.$/));
    // le focus revient au titre
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Nouveau titre'));
    expect(document.activeElement?.tagName).toBe('BUTTON');
  });

  it('Échap annule : rien n’est envoyé', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: 'Délai de reprise après reset watchdog',
      }),
    );
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), ' modifié{Escape}');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Délai de reprise après reset watchdog',
    );
    expect(patches(calls)).toHaveLength(0);
  });

  it('la perte du focus enregistre aussi', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    const points = await screen.findByRole('button', { name: new RegExp('^3,5, ') });
    await user.click(points);
    const input = screen.getByRole('textbox', { name: 'Points' });
    await user.clear(input);
    await user.type(input, '8,25');
    await user.tab();
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ points: 8.25 });
  });

  it('un nombre illisible n’est pas envoyé : le champ le dit et reste ouvert', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp('^3,5, ') }));
    const input = screen.getByRole('textbox', { name: 'Points' });
    await user.clear(input);
    await user.type(input, 'abc{Enter}');
    expect(await screen.findByText(t.fields.invalidNumber)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Points' })).toBeTruthy();
    expect(patches(calls)).toHaveLength(0);
  });

  it('vider un champ facultatif l’envoie à `null` (le champ est retiré)', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp('^3,5, ') }));
    await user.clear(screen.getByRole('textbox', { name: 'Points' }));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ points: null });
  });

  it('un choix s’enregistre dès qu’il est fait', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Priorité/ }));
    await user.click(await screen.findByRole('option', { name: 'Basse' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ priority: 'Basse' });
  });

  it('une case à cocher s’enregistre dès qu’elle est cochée', async () => {
    const calls = stubApi();
    mount();
    await userEvent.setup().click(await screen.findByRole('checkbox', { name: 'Critique' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ critical: false });
  });

  it('le texte riche se modifie dans une zone de texte, Ctrl Entrée enregistre', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: t.fields.edit('Description') }));
    const area = screen.getByRole('textbox', { name: 'Description' });
    await user.clear(area);
    await user.type(area, 'Ligne un{Enter}Ligne deux{Control>}{Enter}{/Control}');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ description: 'Ligne un\nLigne deux' });
  });

  it('plusieurs modifications de suite : un envoi à la fois, la seconde part avec la version rendue par la première', async () => {
    let release: (r: Response) => void = () => undefined;
    let first = true;
    const calls = stubApi({
      patch: (body) => {
        if (first) {
          first = false;
          return new Promise<Response>((resolve) => (release = resolve));
        }
        return json(200, {
          ...ARTIFACT,
          values: { ...ARTIFACT.values, ...body.values },
          version: 6,
        });
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Critique' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    // l'envoi est en cours : la valeur est déjà affichée (optimiste) et la région dit « Enregistrement… »
    expect((screen.getByRole('checkbox', { name: 'Critique' }) as HTMLInputElement).checked).toBe(
      false,
    );
    expect(saveRegion().textContent).toBe(t.save.saving);
    await user.click(screen.getByRole('button', { name: new RegExp('^3,5, ') }));
    const input = screen.getByRole('textbox', { name: 'Points' });
    await user.clear(input);
    await user.type(input, '9{Enter}');
    expect(patches(calls)).toHaveLength(1);
    await act(async () =>
      release(
        json(200, { ...ARTIFACT, values: { ...ARTIFACT.values, critical: false }, version: 5 }),
      ),
    );
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1]!.body).toEqual({ values: { points: 9 }, version: 5 });
  });
});

describe('refus, panne et conflit', () => {
  it('un refus du serveur remet l’ancienne valeur et dit pourquoi, pour ce champ', async () => {
    stubApi({
      patch: () => json(422, { message: 'Validation', details: ['valeur inférieure à 10'] }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp('^3,5, ') }));
    const input = screen.getByRole('textbox', { name: 'Points' });
    await user.clear(input);
    await user.type(input, '2{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(t.fields.refused('Points', '').trim().slice(0, 20));
    expect(alert.textContent).toContain('valeur inférieure à 10');
    expect(screen.getByRole('button', { name: new RegExp('^3,5, ') })).toBeTruthy();
  });

  it('une panne garde la saisie en attente et propose de réessayer', async () => {
    let down = true;
    const calls = stubApi({
      patch: (body) =>
        down
          ? json(503, { message: 'Service indisponible' })
          : json(200, { ...ARTIFACT, values: { ...ARTIFACT.values, ...body.values }, version: 5 }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Critique' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Service indisponible');
    // la saisie n'est pas perdue : la case montre ce qui a été fait
    expect((screen.getByRole('checkbox', { name: 'Critique' }) as HTMLInputElement).checked).toBe(
      false,
    );
    down = false;
    await user.click(within(alert).getByRole('button', { name: t.save.retry }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(patches(calls)).toHaveLength(2);
    expect(patches(calls)[1]!.body.version).toBe(4);
  });

  const conflictWorld = () => {
    const server: Artifact = {
      ...ARTIFACT,
      version: 5,
      values: { ...ARTIFACT.values, priority: 'Basse', points: 13 },
    };
    return {
      server,
      world: {
        patch: (body: { values: Record<string, unknown>; version: number }) =>
          body.version === 4
            ? json(409, { message: 'Version attendue 4, version courante 5.' })
            : json(200, { ...server, values: { ...server.values, ...body.values }, version: 6 }),
        server: () => server,
      } satisfies World,
    };
  };

  it('conflit : la saisie est gardée et affichée, la personne choisit ; « Appliquer ma saisie » renvoie sur la version du serveur', async () => {
    const { world } = conflictWorld();
    const calls = stubApi(world);
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp('^3,5, ') }));
    const input = screen.getByRole('textbox', { name: 'Points' });
    await user.clear(input);
    await user.type(input, '8{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(t.conflict.title);
    expect(alert.textContent).toContain(t.conflict.message(5));
    // la saisie reste à l'écran, les modifications des autres ne l'ont pas écrasée
    expect(screen.getByRole('button', { name: new RegExp('^8, ') })).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: t.conflict.mine }));
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1]!.body).toEqual({ values: { points: 8 }, version: 5 });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    // le reste vient du serveur : la priorité changée par l'autre personne est là
    expect(screen.getByRole('button', { name: /Priorité/ }).textContent).toContain('Basse');
  });

  it('conflit : « Garder la version du serveur » abandonne la saisie, sans nouvel envoi', async () => {
    const { world } = conflictWorld();
    const calls = stubApi(world);
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp('^3,5, ') }));
    const input = screen.getByRole('textbox', { name: 'Points' });
    await user.clear(input);
    await user.type(input, '8{Enter}');
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: t.conflict.theirs }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByRole('button', { name: new RegExp('^13, ') })).toBeTruthy();
    expect(patches(calls)).toHaveLength(1);
  });
});

describe('transitions', () => {
  it('une transition part avec la version à jour, le statut et la version changent, le résultat est annoncé', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Valider/ }));
    await waitFor(() => expect(screen.getByText('Validée')).toBeTruthy());
    const post = calls.find((c) => c.method === 'POST' && c.url.endsWith('/transitions'));
    expect(post?.body).toEqual({ name: 'Valider', version: 4 });
    expect(saveRegion().textContent).toBe(t.transitions.done('Valider', 'Validée'));
    // depuis « Validée », plus de transition à offrir
    expect(screen.queryByRole('group', { name: t.transitions.label })).toBeNull();
  });

  it('une transition refusée (validateur, rôle) dit pourquoi et laisse le statut', async () => {
    stubApi({
      transition: () => json(422, { message: 'Validation', details: ['approbation requise'] }),
    });
    mount();
    await userEvent.setup().click(await screen.findByRole('button', { name: /^Valider/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('« Valider »');
    expect(alert.textContent).toContain('approbation requise');
    expect(screen.getByText('En revue')).toBeTruthy();
  });

  it('une modification en attente part avant la transition (la version est celle de l’enregistrement)', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Critique' }));
    await user.click(screen.getByRole('button', { name: /^Valider/ }));
    await waitFor(() => expect(screen.getByText('Validée')).toBeTruthy());
    const order = calls
      .filter((c) => c.method === 'PATCH' || c.method === 'POST')
      .map((c) => c.method);
    expect(order).toEqual(['PATCH', 'POST']);
    expect(
      calls.find((c) => c.method === 'POST' && c.url.endsWith('/transitions'))?.body.version,
    ).toBe(5);
  });
});

describe('accessibilité', () => {
  it('la fiche en page n’a pas de violation axe', async () => {
    stubApi();
    const { container } = mount();
    await screen.findByRole('heading', { level: 1 });
    await screen.findByText('Exigence · version 4', { exact: false });
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
});

describe('refus champ par champ et validateur connu', () => {
  it('un refus ne s’écrit que sur le champ en cause', async () => {
    stubApi({
      patch: () =>
        json(422, { message: 'Validation', details: ['points : valeur inférieure à 10'] }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp('^3,5, ') }));
    const input = screen.getByRole('textbox', { name: 'Points' });
    await user.clear(input);
    await user.type(input, '2{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('valeur inférieure à 10');
    // le message est sur la ligne « Points », et nulle part ailleurs
    expect(alert.closest('dd')?.previousElementSibling?.textContent).toBe('Points');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  const withRequired: TrackerDefinition = {
    ...TRACKER,
    transitions: [
      {
        id: 't1',
        name: 'Valider',
        fromStatusId: 's-review',
        toStatusId: 's-done',
        validators: [{ type: 'required_fields', fields: ['due'] }],
      } as never,
    ],
  };

  it('une transition qui exige un champ vide dit ce qui manque, sans rien envoyer', async () => {
    const calls = stubApi({ tracker: withRequired });
    const { due: _due, ...values } = ARTIFACT.values;
    mount('page', { ...ARTIFACT, values }, withRequired);
    await userEvent.setup().click(await screen.findByRole('button', { name: /^Valider/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(t.transitions.missing('Valider', 'Échéance'));
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/transitions'))).toBe(false);
  });

  it('le champ renseigné, la transition part', async () => {
    const calls = stubApi({ tracker: withRequired });
    mount('page', ARTIFACT, withRequired);
    await userEvent.setup().click(await screen.findByRole('button', { name: /^Valider/ }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/transitions'))).toBe(true));
  });
});

describe('fermeture avec une saisie en attente', () => {
  it('un conflit constaté après la fermeture est dit par un toast qui mène au ticket', async () => {
    let release: (r: Response) => void = () => undefined;
    stubApi({ patch: () => new Promise<Response>((resolve) => (release = resolve)) });
    const open = vi.fn();
    const view = mount('drawer', ARTIFACT, TRACKER, open);
    await userEvent.setup().click(await screen.findByRole('checkbox', { name: 'Critique' }));
    await waitFor(() => expect(saveRegion().textContent).toBe(t.save.saving));
    // le tiroir se ferme (ou J/K change de ticket) pendant l'envoi
    view.unmount();
    expect(notify).not.toHaveBeenCalled();
    await act(async () =>
      release(json(409, { message: 'Version attendue 4, version courante 5.' })),
    );
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    const [toast] = vi.mocked(notify).mock.calls[0]!;
    expect(toast.message).toBe(t.save.lost('SAT1-REQ-0042'));
    expect(toast.actionLabel).toBe(t.save.openTicket);
    // la personne est peut-être déjà ailleurs : le toast reste jusqu'à ce qu'elle le ferme
    expect(vi.mocked(notify).mock.calls[0]![1]).toEqual({ persistent: true });
    toast.onAction?.();
    expect(open).toHaveBeenCalledWith('/p/SAT1/a/SAT1-REQ-0042');
  });

  it('une panne déjà affichée au moment de partir est dite ; un envoi réussi après la fermeture ne dit rien', async () => {
    stubApi({ patch: () => json(503, { message: 'indisponible' }) });
    const first = mount();
    await userEvent.setup().click(await screen.findByRole('checkbox', { name: 'Critique' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    first.unmount();
    expect(notify).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
    vi.mocked(notify).mockClear();
    let release: (r: Response) => void = () => undefined;
    stubApi({ patch: () => new Promise<Response>((resolve) => (release = resolve)) });
    const second = mount();
    await userEvent.setup().click(await screen.findByRole('checkbox', { name: 'Critique' }));
    await waitFor(() => expect(saveRegion().textContent).toBe(t.save.saving));
    second.unmount();
    await act(async () => release(json(200, { ...ARTIFACT, version: 5 })));
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('fermeture : refus et panne constatés après le départ', () => {
  const closedBefore = async (answer: () => Response) => {
    let release: (r: Response) => void = () => undefined;
    stubApi({ patch: () => new Promise<Response>((resolve) => (release = resolve)) });
    const open = vi.fn();
    const view = mount('drawer', ARTIFACT, TRACKER, open);
    await userEvent.setup().click(await screen.findByRole('checkbox', { name: 'Critique' }));
    await waitFor(() => expect(saveRegion().textContent).toBe(t.save.saving));
    view.unmount();
    await act(async () => release(answer()));
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    return {
      toast: vi.mocked(notify).mock.calls[0]![0],
      options: vi.mocked(notify).mock.calls[0]![1],
      open,
    };
  };

  it('un refus 4xx du serveur est dit par un toast persistant qui mène au ticket', async () => {
    const { toast, options, open } = await closedBefore(() =>
      json(422, { message: 'Validation', details: ['critical : booléen attendu'] }),
    );
    expect(toast.message).toBe(t.save.lost('SAT1-REQ-0042'));
    expect(options).toEqual({ persistent: true });
    toast.onAction?.();
    expect(open).toHaveBeenCalledWith('/p/SAT1/a/SAT1-REQ-0042');
  });

  it('une panne du serveur (5xx) est dite de la même façon, une seule fois', async () => {
    const { toast, options } = await closedBefore(() => json(503, { message: 'indisponible' }));
    expect(toast.message).toBe(t.save.lost('SAT1-REQ-0042'));
    expect(options).toEqual({ persistent: true });
    expect(notify).toHaveBeenCalledTimes(1);
  });
});

describe('Lier', () => {
  it('choisit le type et le ticket cible trouvé, envoie le lien, annonce', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp(t.actions.link) }));
    const dialog = await screen.findByRole('dialog', { name: t.link.title('SAT1-REQ-0042') });
    await user.click(within(dialog).getByRole('button', { name: /bloque/ }));
    await user.click(await screen.findByRole('option', { name: 'est lié à' }));
    await user.type(within(dialog).getByRole('textbox', { name: t.link.target }), 'reprise');
    const found = await within(dialog).findByRole('button', { name: /SAT1-REQ-0007/ });
    // le ticket lui-même n'est pas proposé
    expect(within(dialog).queryByRole('button', { name: /Lui-même/ })).toBeNull();
    await user.click(found);
    expect(within(dialog).getByRole('status').textContent).toBe(
      t.link.preview('SAT1-REQ-0042', 'est lié à', 'SAT1-REQ-0007'),
    );
    await user.click(within(dialog).getByRole('button', { name: t.link.confirm }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const post = calls.find((c) => c.method === 'POST' && c.url.endsWith('/links'));
    expect(post?.url).toBe('/v1/projects/SAT1/artifacts/SAT1-REQ-0042/links');
    expect(post?.body).toEqual({ to: 'SAT1-REQ-0007', type: 'relates' });
    expect(notify).toHaveBeenCalledWith({
      message: t.link.added('SAT1-REQ-0042', 'est lié à', 'SAT1-REQ-0007'),
    });
  });

  it('après le choix d’une suggestion, le focus revient au champ qui montre le ticket choisi', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp(t.actions.link) }));
    const dialog = await screen.findByRole('dialog', { name: t.link.title('SAT1-REQ-0042') });
    await user.type(within(dialog).getByRole('textbox', { name: t.link.target }), 'reprise');
    await user.click(await within(dialog).findByRole('button', { name: /SAT1-REQ-0007/ }));
    const field = within(dialog).getByRole('textbox', { name: t.link.target }) as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(field.value).toBe('SAT1-REQ-0007');
  });

  it('un projet sans type de lien le dit, et rien ne peut être ajouté', async () => {
    stubApi({ linkTypes: [] });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp(t.actions.link) }));
    const dialog = await screen.findByRole('dialog', { name: t.link.title('SAT1-REQ-0042') });
    expect(await within(dialog).findByText(t.link.noTypes)).toBeTruthy();
    await user.type(within(dialog).getByRole('textbox', { name: t.link.target }), 'sat1-req-0009');
    expect(
      (within(dialog).getByRole('button', { name: t.link.confirm }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('une clé entière saisie suffit ; le refus du serveur est dit dans la fenêtre, qui reste ouverte', async () => {
    stubApi({
      link: () => json(409, { message: 'Ce lien créerait un cycle dans la hiérarchie.' }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: new RegExp(t.actions.link) }));
    const dialog = await screen.findByRole('dialog', { name: t.link.title('SAT1-REQ-0042') });
    await user.type(within(dialog).getByRole('textbox', { name: t.link.target }), 'sat1-req-0009');
    await user.click(within(dialog).getByRole('button', { name: t.link.confirm }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('cycle');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('sans droit d’écriture (directeur), « Lier » n’est pas offert', async () => {
    stubApi({ roles: ['athena-director'] });
    mount();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: new RegExp(t.actions.link) })).toBeNull();
  });
});

describe('tiroir : titres et accessibilité', () => {
  it('le titre du ticket est au-dessus de ses sections (h2 puis h3), sans violation axe', async () => {
    stubApi();
    const { container } = mount('drawer');
    await screen.findByRole('heading', { level: 2, name: /Délai de reprise/ });
    const levels = [...container.querySelectorAll('h1, h2, h3, h4')].map(
      (h) => `${h.tagName}:${h.textContent}`,
    );
    expect(levels.filter((l) => l.startsWith('H3'))).toEqual([
      'H3:Description',
      'H3:Suivi',
      'H3:Temps',
      // onglet Liens : la section des citations s'offre à qui écrit, même vide (« Ajouter une citation », L78)
      'H3:Citations de documents',
    ]);
    expect(levels.some((l) => l.startsWith('H1'))).toBe(false);
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
});

const withField = (key: string, patch: Partial<TrackerDefinition['fields'][number]>) => ({
  ...TRACKER,
  fields: TRACKER.fields.map((f) => (f.key === key ? { ...f, ...patch } : f)),
});
const edit = (label: string) => new RegExp(`${t.fields.edit(label)}$`);

describe('choix multiple', () => {
  it('la valeur ouvre les cases ; chaque case part dans l’ordre des choix ; Échap referme et rend le focus', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    const opener = await screen.findByRole('button', { name: edit('Étiquettes') });
    await user.click(opener);
    const group = screen.getByRole('group', { name: 'Étiquettes' });
    const a = within(group).getByRole('checkbox', { name: 'a' }) as HTMLInputElement;
    expect(a.checked).toBe(true);
    expect(document.activeElement).toBe(a);
    await user.click(a);
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ tags: ['b'] });
    await user.click(within(group).getByRole('checkbox', { name: 'a' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1]!.body.values).toEqual({ tags: ['a', 'b'] });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Étiquettes' })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: edit('Étiquettes') })),
    );
  });

  it('« Terminé » referme les cases', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('button', { name: t.fields.done }));
    expect(screen.queryByRole('group', { name: 'Étiquettes' })).toBeNull();
  });

  it('décocher la dernière case retire le champ', async () => {
    const calls = stubApi();
    mount('page', { ...ARTIFACT, values: { ...ARTIFACT.values, tags: ['a'] } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: 'a' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ tags: null });
  });

  it('obligatoire : la dernière case décochée est refusée, avec la raison, sans envoi', async () => {
    const calls = stubApi();
    mount(
      'page',
      { ...ARTIFACT, values: { ...ARTIFACT.values, tags: ['a'] } },
      withField('tags', { required: true }),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: 'a' }));
    expect((await screen.findByRole('alert')).textContent).toBe(t.fields.required);
    expect(patches(calls)).toHaveLength(0);
  });

  it('une valeur que la liste ne propose plus reste visible et se retire', async () => {
    const calls = stubApi();
    mount('page', { ...ARTIFACT, values: { ...ARTIFACT.values, tags: ['a', 'z'] } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: t.fields.staleChoice('z') }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ tags: ['a'] });
  });
});

describe('champ personne', () => {
  it('la valeur ouvre la liste des membres du projet ; le choix part et le nom du nouveau responsable s’affiche', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Responsable') }));
    expect(screen.getByRole('option', { name: t.fields.none })).toBeTruthy();
    await user.click(screen.getByRole('option', { name: 'Chloé R.' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ owner: 'u-2' });
    // la réponse du serveur ne porte pas ce nom : la liste des membres le donne
    expect(await screen.findByRole('button', { name: /^Chloé R\., / })).toBeTruthy();
  });

  it('« Aucune valeur » retire la personne', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Responsable') }));
    await user.click(screen.getByRole('option', { name: t.fields.none }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({ owner: null });
  });

  it('la liste des membres illisible laisse le champ en lecture seule et le dit', async () => {
    stubApi({ members: () => json(500, { message: 'panne' }) });
    mount();
    expect(await screen.findByText(t.fields.peopleFailed)).toBeTruthy();
    expect(screen.queryByRole('button', { name: edit('Responsable') })).toBeNull();
    expect(screen.getByText('Laurent C.')).toBeTruthy();
  });

  it('sans droit d’écriture, la liste des membres n’est pas lue', async () => {
    const calls = stubApi({ roles: ['athena-director'] });
    mount();
    await screen.findByRole('heading', { level: 1 });
    expect(calls.some((c) => c.url.endsWith('/members'))).toBe(false);
  });
});

describe('texte riche : éditeur Markdown', () => {
  it('la barre d’outils est là ; passer de la zone à la barre n’enregistre pas, Ctrl Entrée enregistre', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Description') }));
    expect(screen.getByRole('toolbar', { name: t.fields.editor.toolbar })).toBeTruthy();
    const area = screen.getByRole('textbox', { name: 'Description' });
    await user.click(area);
    await user.type(area, ' Ajout.');
    const preview = screen.getByRole('button', { name: t.fields.editor.preview });
    await user.click(preview);
    expect(patches(calls)).toHaveLength(0);
    await user.click(preview);
    expect(patches(calls)).toHaveLength(0);
    await user.click(screen.getByRole('textbox', { name: 'Description' }));
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.body.values).toEqual({
      description: 'Le logiciel **doit** reprendre en moins de 2 s. Ajout.',
    });
  });

  it('Échap annule ; sortir de l’éditeur enregistre', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Description') }));
    await user.type(screen.getByRole('textbox', { name: 'Description' }), ' Un.');
    await user.keyboard('{Escape}');
    expect(patches(calls)).toHaveLength(0);
    await user.click(await screen.findByRole('button', { name: edit('Description') }));
    await user.type(screen.getByRole('textbox', { name: 'Description' }), ' Deux.');
    await user.click(screen.getByRole('checkbox', { name: 'Critique' }));
    await waitFor(() => expect(patches(calls).length).toBeGreaterThan(0));
    expect(patches(calls).some((c) => String(c.body.values.description).endsWith(' Deux.'))).toBe(
      true,
    );
  });
});

describe('droits par champ', () => {
  const restricted = withField('priority', { writeRoles: ['athena-pm'] });

  it('un champ réservé à d’autres rôles se lit seulement, avec la raison', async () => {
    stubApi();
    mount('page', ARTIFACT, restricted);
    const aside = await screen.findByRole('complementary', { name: t.infoLabel });
    expect(within(aside).queryByRole('button', { name: edit('Priorité') })).toBeNull();
    expect(within(aside).getByText('Haute')).toBeTruthy();
    // la raison s'écrit en clair sous la valeur : ni info-bulle ni texte masqué
    const note = within(aside).getByText(t.fields.restricted('Chef de projet'));
    expect(note.closest('.ath-visually-hidden')).toBeNull();
    expect(note.closest('dd')?.textContent).toContain('Haute');
    expect(note.closest('[title]')).toBeNull();
    // les autres champs restent modifiables
    expect(within(aside).getByRole('button', { name: edit('Points') })).toBeTruthy();
  });

  it('un rôle autorisé modifie le champ, sans mention de restriction', async () => {
    stubApi({ roles: ['athena-team-member', 'athena-pm'] });
    mount('page', ARTIFACT, restricted);
    const aside = await screen.findByRole('complementary', { name: t.infoLabel });
    expect(within(aside).getByRole('button', { name: edit('Priorité') })).toBeTruthy();
    expect(aside.textContent).not.toContain('Lecture seule');
  });

  it('un champ à lecture restreinte n’est pas montré à un rôle non autorisé', async () => {
    stubApi();
    mount('page', ARTIFACT, withField('points', { readRoles: ['athena-pm'] }));
    const aside = await screen.findByRole('complementary', { name: t.infoLabel });
    expect([...aside.querySelectorAll('dt')].map((n) => n.textContent)).not.toContain('Points');
  });
});

describe('type de champ d’un plugin', () => {
  const plugin: TrackerDefinition = {
    ...TRACKER,
    fields: [
      ...TRACKER.fields,
      {
        id: '10',
        key: 'color',
        label: 'Couleur',
        type: 'hex-color',
        config: {},
        required: false,
        semanticRole: null,
      },
    ],
    layout: {
      sections: [
        {
          title: 'Suivi',
          fields: [
            { key: 'priority', span: 1 },
            { key: 'color', span: 1 },
          ],
        },
      ],
    },
  };
  const artifact: Artifact = { ...ARTIFACT, values: { ...ARTIFACT.values, color: '#ff8800' } };

  it('se lit en texte, marqué « plugin », sans bouton de modification', async () => {
    stubApi();
    mount('page', artifact, plugin);
    const aside = await screen.findByRole('complementary', { name: t.infoLabel });
    expect(within(aside).getByText('#ff8800')).toBeTruthy();
    expect(within(aside).queryByRole('button', { name: edit('Couleur') })).toBeNull();
    const label = [...aside.querySelectorAll('dt')].find((n) =>
      n.textContent?.startsWith('Couleur'),
    )!;
    expect(label.textContent).toBe(`Couleur${t.fields.plugin}`);
    expect(within(aside).getByText(t.fields.pluginTitle('hex-color')).closest('dd')).toBeTruthy();
  });

  it('un type enregistré dans l’emplacement fournit sa lecture', async () => {
    const off = registerFieldType('hex-color', (value) => (
      <b data-testid="swatch">{String(value)}</b>
    ));
    try {
      stubApi();
      mount('page', artifact, plugin);
      expect((await screen.findByTestId('swatch')).textContent).toBe('#ff8800');
    } finally {
      off();
    }
  });
});

describe('règles de visibilité', () => {
  it('un champ qui apparaît ou disparaît parce qu’une valeur change est annoncé', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await screen.findByRole('complementary', { name: t.infoLabel });
    const region = () => document.querySelector('.ath-ticket__visibility') as HTMLElement;
    expect(region().textContent).toBe('');
    await user.click(screen.getByRole('button', { name: edit('Priorité') }));
    await user.click(await screen.findByRole('option', { name: 'Basse' }));
    await waitFor(() => expect(region().textContent).toBe(t.fields.disappeared('Motif')));
    expect(screen.queryByText('Motif')).toBeNull();
    await user.click(screen.getByRole('button', { name: edit('Priorité') }));
    await user.click(await screen.findByRole('option', { name: 'Haute' }));
    await waitFor(() => expect(region().textContent).toBe(t.fields.appeared('Motif')));
    expect(screen.getByText('Motif')).toBeTruthy();
  });
});

describe('focus après un choix', () => {
  it('revient à la valeur quand il est perdu', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Priorité') }));
    await user.click(await screen.findByRole('option', { name: 'Basse' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: edit('Priorité') })),
    );
  });

  it('reste où la personne l’a mis quand elle a cliqué sur un autre champ', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Priorité') }));
    await screen.findByRole('listbox');
    const other = screen.getByRole('checkbox', { name: 'Critique' });
    await user.click(other);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(document.activeElement).toBe(other);
  });
});

describe('droits par champ : champ de contenu', () => {
  it('le titre d’un champ de contenu en lecture seule garde pour nom le libellé seul, la raison est dessous', async () => {
    stubApi();
    mount('page', ARTIFACT, withField('description', { writeRoles: ['athena-pm'] }));
    const heading = await screen.findByRole('heading', { level: 2, name: 'Description' });
    expect(heading.textContent).toBe('Description');
    expect(screen.getByText(t.fields.restricted('Chef de projet'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: edit('Description') })).toBeNull();
  });
});

describe('champ personne : chargement des membres', () => {
  it('dit qu’il charge, puis devient modifiable', async () => {
    let release: (r: Response) => void = () => undefined;
    stubApi({ members: () => new Promise<Response>((resolve) => (release = resolve)) });
    mount();
    expect(await screen.findByText(t.fields.peopleLoading)).toBeTruthy();
    expect(screen.queryByRole('button', { name: edit('Responsable') })).toBeNull();
    await act(async () => release(json(200, [{ subject: 'u-1', displayName: 'Laurent C.' }])));
    expect(await screen.findByRole('button', { name: edit('Responsable') })).toBeTruthy();
    expect(screen.queryByText(t.fields.peopleLoading)).toBeNull();
  });
});

/** Le flux SSE simulé : le test y émet un changement de ticket, comme le serveur. */
class FakeSource {
  static all: FakeSource[] = [];
  readyState = 1;
  private listeners = new Map<string, ((event: { data?: unknown }) => void)[]>();
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.readyState = 2;
  }
  emit(type: string, data: unknown) {
    for (const listener of this.listeners.get(type) ?? []) listener({ data: JSON.stringify(data) });
  }
}
const otherPersonChange = () =>
  act(async () =>
    FakeSource.all[0]!.emit('ticket', {
      id: '9',
      event: 'artifact.updated',
      key: 'SAT1-REQ-0042',
      project: 'SAT1',
      fields: ['priority'],
    }),
  );
const LOWERED: Artifact = {
  ...ARTIFACT,
  version: 5,
  values: { ...ARTIFACT.values, priority: 'Basse' },
};

describe('changement venu d’une autre personne (flux ticket)', () => {
  beforeEach(() => {
    FakeSource.all = [];
    vi.stubGlobal('EventSource', FakeSource);
  });
  afterEach(() => resetSharedEventStream());

  it('un champ qui disparaît parce que l’autre personne a changé la priorité est annoncé', async () => {
    stubApi({ server: () => LOWERED });
    mount();
    await screen.findByRole('complementary', { name: t.infoLabel });
    await otherPersonChange();
    await waitFor(() =>
      expect(document.querySelector('.ath-ticket__visibility')?.textContent).toBe(
        t.fields.disappeared('Motif'),
      ),
    );
    expect(screen.queryByText('Motif')).toBeNull();
  });

  it('la saisie ouverte dans ce champ est rendue par un toast persistant, avec de quoi la copier', async () => {
    stubApi({ server: () => LOWERED });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Motif') }));
    const input = screen.getByRole('textbox', { name: 'Motif' });
    await user.clear(input);
    await user.type(input, 'mon brouillon');
    await otherPersonChange();
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    const [toast, options] = vi.mocked(notify).mock.calls[0]!;
    expect(toast.message).toBe(t.fields.lostDraft('Motif'));
    // le texte entier est dans la zone du toast, nommée : la phrase seule est annoncée
    expect(toast.detail).toEqual({ label: t.fields.draftLabel('Motif'), text: 'mon brouillon' });
    expect(toast.actionLabel).toBe(t.fields.copyDraft);
    expect(options).toEqual({ persistent: true });
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    toast.onAction?.();
    expect(writeText).toHaveBeenCalledWith('mon brouillon');
  });
});

describe('saisie ouverte dans un champ qui disparaît', () => {
  it('un refus du serveur remet la priorité qui rendait le champ visible : la saisie est rendue', async () => {
    let release: (r: Response) => void = () => undefined;
    stubApi({ patch: () => new Promise<Response>((resolve) => (release = resolve)) });
    mount('page', { ...ARTIFACT, values: { ...ARTIFACT.values, priority: 'Basse' } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Priorité') }));
    await user.click(await screen.findByRole('option', { name: 'Haute' }));
    // « Motif » apparaît avec la priorité demandée ; on y écrit pendant que le serveur répond
    await user.click(await screen.findByRole('button', { name: edit('Motif') }));
    const input = screen.getByRole('textbox', { name: 'Motif' });
    await user.clear(input);
    await user.type(input, 'ma raison');
    await act(async () =>
      release(json(422, { message: 'Validation', details: ['priority : refusée'] })),
    );
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    expect(vi.mocked(notify).mock.calls[0]![0].message).toBe(t.fields.lostDraft('Motif'));
    expect(vi.mocked(notify).mock.calls[0]![0].detail?.text).toBe('ma raison');
    expect(vi.mocked(notify).mock.calls[0]![1]).toEqual({ persistent: true });
    expect(screen.queryByText('Motif')).toBeNull();
  });

  it('« Garder la version du serveur » rend le texte de la saisie abandonnée', async () => {
    stubApi({
      patch: () => json(409, { message: 'Version attendue 4, version courante 5.' }),
      server: () => LOWERED,
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Motif') }));
    const input = screen.getByRole('textbox', { name: 'Motif' });
    await user.clear(input);
    await user.type(input, 'Nouveau motif{Enter}');
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: t.conflict.theirs }));
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    expect(vi.mocked(notify).mock.calls[0]![0].message).toBe(t.fields.lostDraft('Motif'));
    expect(vi.mocked(notify).mock.calls[0]![0].detail?.text).toBe('Nouveau motif');
    expect(vi.mocked(notify).mock.calls[0]![1]).toEqual({ persistent: true });
  });

  it('une saisie sur plusieurs lignes est rendue telle quelle, retours à la ligne compris', async () => {
    const multi = 'ligne un\n\n  ligne trois indentée\nligne quatre';
    stubApi({
      patch: () => json(409, { message: 'Version attendue 4, version courante 5.' }),
      server: () => ({ ...ARTIFACT, version: 5 }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Description') }));
    const area = screen.getByRole('textbox', { name: 'Description' });
    await user.clear(area);
    await user.click(area);
    await user.paste(multi);
    await user.keyboard('{Control>}{Enter}{/Control}');
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: t.conflict.theirs }));
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    expect(vi.mocked(notify).mock.calls[0]![0].detail).toEqual({
      label: t.fields.draftLabel('Description'),
      text: multi,
    });
  });

  it('deux champs de même libellé et de même texte ne sont rendus qu’une fois ; de textes différents, deux fois', async () => {
    const twin = (key: string): TrackerDefinition['fields'][number] => ({
      id: key,
      key,
      label: 'Note',
      type: 'text',
      config: {},
      required: false,
      semanticRole: null,
    });
    const tracker: TrackerDefinition = {
      ...TRACKER,
      fields: [...TRACKER.fields, twin('note_a'), twin('note_b')],
      layout: {
        sections: [
          ...TRACKER.layout!.sections,
          {
            title: 'Notes',
            fields: [
              { key: 'note_a', span: 1 },
              { key: 'note_b', span: 1 },
            ],
          },
        ],
      },
    };
    const conflict = () => json(409, { message: 'Version attendue 4, version courante 5.' });
    const run = async (first: string, second: string) => {
      vi.mocked(notify).mockClear();
      stubApi({ tracker, patch: conflict, server: () => ({ ...ARTIFACT, version: 5 }) });
      const view = mount('page', ARTIFACT, tracker);
      const user = userEvent.setup();
      const openers = await screen.findAllByRole('button', { name: edit('Note') });
      await user.click(openers[0]!);
      await user.type(screen.getByRole('textbox', { name: 'Note' }), `${first}{Enter}`);
      await user.click((await screen.findAllByRole('button', { name: edit('Note') }))[1]!);
      await user.type(screen.getByRole('textbox', { name: 'Note' }), `${second}{Enter}`);
      const alert = await screen.findByRole('alert');
      await user.click(within(alert).getByRole('button', { name: t.conflict.theirs }));
      await waitFor(() => expect(notify).toHaveBeenCalled());
      const texts = vi.mocked(notify).mock.calls.map((c) => c[0].detail?.text);
      view.unmount();
      return texts;
    };
    expect(await run('même texte', 'même texte')).toEqual(['même texte']);
    expect(await run('premier', 'second')).toEqual(['premier', 'second']);
  });

  it('fermer la fiche pendant la saisie n’est pas « un champ qui disparaît » : pas de toast', async () => {
    stubApi();
    const view = mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Motif') }));
    await user.type(screen.getByRole('textbox', { name: 'Motif' }), ' suite');
    view.unmount();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('choix multiple : envois concurrents et conflit', () => {
  it('deux cases cochées pendant un envoi : un seul second envoi, avec la version rendue par le premier', async () => {
    let release: (r: Response) => void = () => undefined;
    let first = true;
    const calls = stubApi({
      patch: (body) => {
        if (first) {
          first = false;
          return new Promise<Response>((resolve) => (release = resolve));
        }
        return json(200, {
          ...ARTIFACT,
          values: { ...ARTIFACT.values, ...body.values },
          version: body.version + 1,
        });
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: 'a' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    // pendant l'envoi : on décoche « b », puis on recoche « a »
    await user.click(screen.getByRole('checkbox', { name: 'b' }));
    await user.click(screen.getByRole('checkbox', { name: 'a' }));
    expect(patches(calls)).toHaveLength(1);
    await act(async () =>
      release(json(200, { ...ARTIFACT, values: { ...ARTIFACT.values, tags: ['b'] }, version: 5 })),
    );
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1]!.body).toEqual({ values: { tags: ['a'] }, version: 5 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(patches(calls)).toHaveLength(2);
  });

  it('409 : « Appliquer ma saisie » ne touche que les cases cochées ou décochées, l’étiquette ajoutée par l’autre reste', async () => {
    const latest: Artifact = {
      ...ARTIFACT,
      version: 5,
      values: { ...ARTIFACT.values, tags: ['a', 'b', 'c'] },
    };
    const calls = stubApi({
      server: () => latest,
      patch: (body) =>
        body.version === 4
          ? json(409, { message: 'Version attendue 4, version courante 5.' })
          : json(200, { ...latest, values: { ...latest.values, ...body.values }, version: 6 }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: 'a' }));
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: t.conflict.mine }));
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[0]!.body).toEqual({ values: { tags: ['b'] }, version: 4 });
    // « a » décochée est la seule case touchée : « c », ajoutée entre-temps, est gardée
    expect(patches(calls)[1]!.body).toEqual({ values: { tags: ['b', 'c'] }, version: 5 });
  });

  it('409 : si l’autre personne a déjà fait la même modification, rien n’est renvoyé', async () => {
    const latest: Artifact = {
      ...ARTIFACT,
      version: 5,
      values: { ...ARTIFACT.values, tags: ['b'] },
    };
    const calls = stubApi({
      server: () => latest,
      patch: () => json(409, { message: 'Version attendue 4, version courante 5.' }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: 'a' }));
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: t.conflict.mine }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(patches(calls)).toHaveLength(1);
  });

  it('décocher une valeur qui n’est plus proposée rend le focus à la case qui précède', async () => {
    stubApi();
    mount('page', { ...ARTIFACT, values: { ...ARTIFACT.values, tags: ['a', 'z'] } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: t.fields.staleChoice('z') }));
    const group = screen.getByRole('group', { name: 'Étiquettes' });
    await waitFor(() =>
      expect(document.activeElement).toBe(within(group).getByRole('checkbox', { name: 'b' })),
    );
  });

  it('la dernière valeur retirée, le focus passe au groupe : Échap referme encore', async () => {
    stubApi();
    mount(
      'page',
      { ...ARTIFACT, values: { ...ARTIFACT.values, tags: ['z'] } },
      withField('tags', { config: { options: [] } }),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: t.fields.staleChoice('z') }));
    const group = screen.getByRole('group', { name: 'Étiquettes' });
    await waitFor(() => expect(document.activeElement).toBe(group));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Étiquettes' })).toBeNull();
  });
});

describe('copie de la saisie rendue', () => {
  /** Un vrai `ToastRegion` branché sur `notify` : on appuie sur le bouton rendu, pas sur `onAction()`. */
  function withRealToasts() {
    const queue = createToastQueue();
    vi.mocked(notify).mockImplementation((data, options) => showToast(queue, data, options));
    render(<ToastRegion queue={queue} label="Notifications" closeLabel="Fermer" />);
  }
  const LONG = `${'très long texte '.repeat(20)}fin`;
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  beforeEach(() => {
    FakeSource.all = [];
    vi.stubGlobal('EventSource', FakeSource);
  });
  afterEach(() => {
    vi.mocked(notify).mockReset();
    resetSharedEventStream();
    // `navigator.clipboard` est posé par chaque test : il ne doit pas fuir vers les suivants
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });

  /** La fiche, une saisie de texte ouverte dans « Motif » puis rendue par un changement d'une autre personne ; le presse-papiers est celui qu'on donne. */
  async function lostDraftWith(text: string, clipboard: unknown) {
    withRealToasts();
    stubApi({ server: () => LOWERED });
    mount();
    // `userEvent.setup()` pose son propre presse-papiers : le nôtre se pose après.
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    await user.click(await screen.findByRole('button', { name: edit('Motif') }));
    const input = screen.getByRole('textbox', { name: 'Motif' });
    await user.clear(input);
    await user.click(input);
    await user.paste(text);
    await otherPersonChange();
    return user;
  }

  it('la saisie rendue est entière dans une zone en lecture seule, nommée ; la phrase seule est annoncée', async () => {
    const writeText = vi.fn(async () => undefined);
    await lostDraftWith(LONG, { writeText });
    const zone = await screen.findByRole<HTMLTextAreaElement>('textbox', {
      name: t.fields.draftLabel('Motif'),
    });
    expect(zone.readOnly).toBe(true);
    expect(zone.value).toBe(LONG);
    // la région vive n'annonce que la phrase, pas le texte
    const alert = within(screen.getByRole('region', { name: 'Notifications' })).getByRole('alert');
    expect(alert.textContent).toBe(t.fields.lostDraft('Motif'));
  });

  it('le bouton « Copier la saisie » copie le texte entier et le dit', async () => {
    const writeText = vi.fn(async () => undefined);
    const user = await lostDraftWith(LONG, { writeText });
    await user.click(await screen.findByRole('button', { name: t.fields.copyDraft }));
    expect(writeText).toHaveBeenCalledWith(LONG);
    expect(await screen.findByText(t.fields.draftCopied)).toBeTruthy();
  });

  it('si la copie échoue, la saisie entière est redite dans un toast persistant, dont la zone prend le focus, texte sélectionné', async () => {
    const writeText = vi.fn(async () => {
      throw new Error('refusé');
    });
    const user = await lostDraftWith(LONG, { writeText });
    await user.click(await screen.findByRole('button', { name: t.fields.copyDraft }));
    await screen.findByText(t.fields.draftCopyFailed('Motif'));
    const zone = await screen.findByRole<HTMLTextAreaElement>('textbox', {
      name: t.fields.draftLabel('Motif'),
    });
    expect(zone.value).toBe(LONG);
    // le focus est dans la zone, texte sélectionné : Ctrl C suffit
    await waitFor(() => expect(document.activeElement).toBe(zone));
    expect(zone.selectionStart).toBe(0);
    expect(zone.selectionEnd).toBe(LONG.length);
    // persistant : il porte un bouton de fermeture et ne disparaît pas tout seul
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy();
  });

  it('sans presse-papiers (adresse en HTTP), même chose', async () => {
    const user = await lostDraftWith('brouillon court', undefined);
    await user.click(await screen.findByRole('button', { name: t.fields.copyDraft }));
    expect(await screen.findByText(t.fields.draftCopyFailed('Motif'))).toBeTruthy();
    const zone = await screen.findByRole<HTMLTextAreaElement>('textbox', {
      name: t.fields.draftLabel('Motif'),
    });
    expect(zone.value).toBe('brouillon court');
  });
});

describe('choix multiple : conflit avec une valeur ajoutée par l’autre personne', () => {
  it('409 : je coche « b », l’autre a ajouté « c » : la liste envoyée garde « c » et ajoute « b »', async () => {
    const latest: Artifact = {
      ...ARTIFACT,
      version: 5,
      values: { ...ARTIFACT.values, tags: ['a', 'c'] },
    };
    const calls = stubApi({
      server: () => latest,
      patch: (body) =>
        body.version === 4
          ? json(409, { message: 'Version attendue 4, version courante 5.' })
          : json(200, { ...latest, values: { ...latest.values, ...body.values }, version: 6 }),
    });
    mount('page', { ...ARTIFACT, values: { ...ARTIFACT.values, tags: ['a'] } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Étiquettes') }));
    await user.click(screen.getByRole('checkbox', { name: 'b' }));
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: t.conflict.mine }));
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[0]!.body).toEqual({ values: { tags: ['a', 'b'] }, version: 4 });
    expect(patches(calls)[1]!.body).toEqual({ values: { tags: ['a', 'c', 'b'] }, version: 5 });
  });
});

describe('verrou d’édition', () => {
  const alice = {
    holder: 'u-alice',
    holderName: 'Alice Martin',
    since: '2026-11-26T10:00:00.000Z',
    expiresAt: '2026-11-26T10:05:00.000Z',
  };
  const lockEvent = (event: string, extra: Record<string, unknown> = {}) =>
    act(async () =>
      FakeSource.all[0]!.emit('lock', {
        id: '1',
        event,
        key: 'SAT1-REQ-0042',
        project: 'SAT1',
        holder: 'u-alice',
        holderName: 'Alice Martin',
        since: alice.since,
        expiresAt: alice.expiresAt,
        ...extra,
      }),
    );
  const lockCalls = (calls: ReturnType<typeof stubApi>, method: string) =>
    calls.filter((c) => c.method === method && /\/lock$/.test(c.url));

  beforeEach(() => {
    FakeSource.all = [];
    vi.stubGlobal('EventSource', FakeSource);
  });
  afterEach(() => resetSharedEventStream());

  it('la première modification prend le verrou, une seule fois', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Points') }));
    await waitFor(() => expect(lockCalls(calls, 'PUT')).toHaveLength(1));
    await user.type(screen.getByRole('textbox', { name: 'Points' }), '4{Enter}');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(lockCalls(calls, 'PUT')).toHaveLength(1);
  });

  it('une autre personne tient le verrou : lecture seule, qui et depuis quand, rien ne se prend', async () => {
    const calls = stubApi({ lock: { held: alice } });
    mount();
    await screen.findByText(/En cours de modification par Alice Martin depuis \d\d:\d\d\./);
    expect(screen.queryByRole('button', { name: edit('Points') })).toBeNull();
    expect(screen.queryByRole('button', { name: edit('Description') })).toBeNull();
    expect((await screen.findByRole('button', { name: /^Valider/ })).hasAttribute('disabled')).toBe(
      true,
    );
    expect(
      screen
        .getByRole('button', { name: new RegExp(`^${t.actions.link}`) })
        .hasAttribute('disabled'),
    ).toBe(true);
    // un membre simple ne peut pas reprendre la main
    expect(screen.queryByRole('button', { name: t.lock.takeover })).toBeNull();
    expect(lockCalls(calls, 'PUT')).toHaveLength(0);
  });

  it('le verrou est rendu : la fiche redevient modifiable et le dit, en direct', async () => {
    stubApi({ lock: { held: alice } });
    mount();
    await screen.findByText(/En cours de modification par Alice Martin/);
    await lockEvent('released');
    await waitFor(() => expect(screen.queryByText(/En cours de modification par/)).toBeNull());
    expect(await screen.findByRole('button', { name: edit('Points') })).toBeTruthy();
    expect(saveRegion().textContent).toBe(t.lock.released('Alice Martin'));
  });

  it('un administrateur reprend la main après confirmation ; la fiche est à lui', async () => {
    const calls = stubApi({ roles: ['athena-admin'], lock: { held: alice } });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: t.lock.takeover }));
    const dialog = await screen.findByRole('alertdialog', {
      name: t.lock.takeoverTitle('SAT1-REQ-0042'),
    });
    expect(within(dialog).getByText(t.lock.takeoverText('Alice Martin'))).toBeTruthy();
    // annuler n'envoie rien
    await user.click(within(dialog).getByRole('button', { name: t.lock.takeoverCancel }));
    expect(calls.some((c) => c.url.endsWith('/takeover'))).toBe(false);
    await user.click(screen.getByRole('button', { name: t.lock.takeover }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: t.lock.takeover }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/lock/takeover'))).toBe(true),
    );
    await waitFor(() => expect(screen.queryByText(/En cours de modification par/)).toBeNull());
    expect(vi.mocked(notify)).toHaveBeenCalledWith({
      message: t.lock.takeoverDone('SAT1-REQ-0042'),
    });
    expect(await screen.findByRole('button', { name: edit('Points') })).toBeTruthy();
  });

  it('une reprise refusée dit pourquoi et laisse la fiche en lecture seule', async () => {
    stubApi({
      roles: ['athena-admin'],
      lock: {
        held: alice,
        takeover: () =>
          json(403, { error: 'forbidden', message: 'Réservé au chef du projet.', details: [] }),
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: t.lock.takeover }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: t.lock.takeover }),
    );
    const failure = await screen.findByText(t.lock.takeoverFailed('Réservé au chef du projet.'));
    expect(failure.getAttribute('role')).toBe('alert');
    expect(screen.queryByRole('button', { name: edit('Points') })).toBeNull();
  });

  it('on me reprend le verrou : alerte, saisie ouverte rendue à copier, fiche en lecture seule', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Motif') }));
    const input = screen.getByRole('textbox', { name: 'Motif' });
    await user.clear(input);
    await user.type(input, 'Mon nouveau motif');
    await lockEvent('taken_over', {
      holder: 'u-pm',
      holderName: 'Paul Manager',
      previousHolder: 'u-ada',
    });
    expect(await screen.findByText(t.lock.lost('Paul Manager'))).toBeTruthy();
    await waitFor(() => expect(notify).toHaveBeenCalled());
    const [toast, options] = vi.mocked(notify).mock.calls[0]!;
    expect(toast.message).toBe(t.fields.lostDraft('Motif'));
    expect(toast.detail?.text).toBe('Mon nouveau motif');
    expect(options).toEqual({ persistent: true });
    expect(screen.queryByRole('textbox', { name: 'Motif' })).toBeNull();
    await user.click(screen.getByRole('button', { name: t.lock.dismiss }));
    expect(screen.getByText(/En cours de modification par Paul Manager/)).toBeTruthy();
  });

  it('423 à l’envoi : lecture seule, la modification en attente est rendue, aucun conflit affiché', async () => {
    stubApi({ patch: () => json(423, lockedBody('Alice Martin', 'u-alice')) });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Motif') }));
    const input = screen.getByRole('textbox', { name: 'Motif' });
    await user.clear(input);
    await user.type(input, 'Un autre motif{Enter}');
    await waitFor(() => expect(notify).toHaveBeenCalled());
    const toast = vi.mocked(notify).mock.calls[0]![0];
    expect(toast.detail).toEqual({ label: t.fields.draftLabel('Motif'), text: 'Un autre motif' });
    expect(await screen.findByText(/Alice Martin/)).toBeTruthy();
    expect(screen.queryByText(t.conflict.title)).toBeNull();
    expect(screen.queryByRole('button', { name: edit('Motif') })).toBeNull();
  });

  it('fermer la fiche rend le verrou', async () => {
    const calls = stubApi();
    const view = mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: edit('Points') }));
    await waitFor(() => expect(lockCalls(calls, 'PUT')).toHaveLength(1));
    view.unmount();
    await waitFor(() => expect(lockCalls(calls, 'DELETE')).toHaveLength(1));
  });

  it('la bannière du verrou est accessible (axe)', async () => {
    stubApi({ lock: { held: alice } });
    const view = mount();
    await screen.findByText(/En cours de modification par Alice Martin/);
    const results = await axe.run(view.container);
    expect(results.violations).toEqual([]);
  });
});

describe('verrou d’édition : rendu (après un court délai) quand on annule sans rien modifier', () => {
  const lockCalls = (calls: ReturnType<typeof stubApi>, method: string) =>
    calls.filter((c) => c.method === method && /\/lock$/.test(c.url));
  const opener = (label: string) => screen.findByRole('button', { name: edit(label) });
  const setup = () => userEvent.setup({ advanceTimers: (ms) => void vi.advanceTimersByTime(ms) });
  /** Laisse passer le délai du rendu différé. */
  const later = (ms = LOCK_RELEASE_DELAY_MS) =>
    act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('Échap sur un champ ouvert sans rien changer rend le verrou', async () => {
    const calls = stubApi();
    mount();
    const user = setup();
    await user.click(await opener('Points'));
    await waitFor(() => expect(lockCalls(calls, 'PUT')).toHaveLength(1));
    await user.keyboard('{Escape}');
    expect(lockCalls(calls, 'DELETE')).toHaveLength(0);
    await later();
    await waitFor(() => expect(lockCalls(calls, 'DELETE')).toHaveLength(1));
    expect(patches(calls)).toHaveLength(0);
  });

  it('un clic ailleurs sans changement rend le verrou ; une saisie retapée à l’identique aussi', async () => {
    const calls = stubApi();
    mount();
    const user = setup();
    await user.click(await opener('Points'));
    await waitFor(() => expect(lockCalls(calls, 'PUT')).toHaveLength(1));
    await user.click(document.body);
    await later();
    await waitFor(() => expect(lockCalls(calls, 'DELETE')).toHaveLength(1));
    // on rouvre, on tape une autre valeur puis la valeur d'origine : rien n'a changé
    await user.click(await opener('Points'));
    await waitFor(() => expect(lockCalls(calls, 'PUT')).toHaveLength(2));
    const input = screen.getByRole('textbox', { name: 'Points' });
    await user.clear(input);
    await user.type(input, '9');
    await user.clear(input);
    await user.type(input, '3,5{Enter}');
    await later();
    await waitFor(() => expect(lockCalls(calls, 'DELETE')).toHaveLength(2));
    expect(patches(calls)).toHaveLength(0);
  });

  it('un sélecteur refermé sans choix rend le verrou', async () => {
    const calls = stubApi();
    mount();
    const user = setup();
    await user.click(await opener('Priorité'));
    await waitFor(() => expect(lockCalls(calls, 'PUT')).toHaveLength(1));
    await user.keyboard('{Escape}');
    await later();
    await waitFor(() => expect(lockCalls(calls, 'DELETE')).toHaveLength(1));
    expect(patches(calls)).toHaveLength(0);
  });

  it('passer d’un champ à l’autre en annulant le premier garde le verrou : ni DELETE ni second PUT', async () => {
    const calls = stubApi();
    mount();
    const user = setup();
    await user.click(await opener('Points'));
    await waitFor(() => expect(lockCalls(calls, 'PUT')).toHaveLength(1));
    await user.keyboard('{Escape}');
    await user.click(await opener('Priorité'));
    await later(LOCK_RELEASE_DELAY_MS * 2);
    expect(lockCalls(calls, 'DELETE')).toHaveLength(0);
    expect(lockCalls(calls, 'PUT')).toHaveLength(1);
    // le champ ouvert empêche encore le rendu, même après le délai : Échap le referme, le rendu repart
    await user.keyboard('{Escape}');
    await later();
    await waitFor(() => expect(lockCalls(calls, 'DELETE')).toHaveLength(1));
  });

  it('un champ qui disparaît avec sa saisie ouverte ne retient plus le verrou', async () => {
    FakeSource.all = [];
    vi.stubGlobal('EventSource', FakeSource);
    const calls = stubApi({ server: () => LOWERED });
    mount();
    const user = setup();
    await user.click(await opener('Motif'));
    await user.type(screen.getByRole('textbox', { name: 'Motif' }), ' (brouillon)');
    await waitFor(() => expect(lockCalls(calls, 'PUT')).toHaveLength(1));
    // l'autre personne baisse la priorité : le champ « Motif » disparaît avec la saisie ouverte (elle est rendue par un toast)
    await otherPersonChange();
    await waitFor(() => expect(notify).toHaveBeenCalled());
    await later();
    await waitFor(() => expect(lockCalls(calls, 'DELETE')).toHaveLength(1));
    resetSharedEventStream();
  });

  it('une valeur modifiée garde le verrou (rien n’est rendu avant la fermeture)', async () => {
    const calls = stubApi();
    mount();
    const user = setup();
    await user.click(await opener('Points'));
    await user.clear(screen.getByRole('textbox', { name: 'Points' }));
    await user.type(screen.getByRole('textbox', { name: 'Points' }), '8{Enter}');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    // la valeur a été modifiée : le verrou reste tenu jusqu'à la fermeture de la fiche ou l'inactivité
    await later(LOCK_RELEASE_DELAY_MS * 2);
    expect(lockCalls(calls, 'DELETE')).toHaveLength(0);
  });

  it('un envoi en attente empêche de rendre le verrou', async () => {
    let release: (r: Response) => void = () => undefined;
    const calls = stubApi({ patch: () => new Promise<Response>((resolve) => (release = resolve)) });
    mount();
    const user = setup();
    await user.click(await opener('Points'));
    await user.clear(screen.getByRole('textbox', { name: 'Points' }));
    await user.type(screen.getByRole('textbox', { name: 'Points' }), '8{Enter}');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    // un autre champ s'ouvre et s'annule pendant que l'envoi est en cours
    await user.click(await opener('Priorité'));
    await user.keyboard('{Escape}');
    await later(LOCK_RELEASE_DELAY_MS * 2);
    expect(lockCalls(calls, 'DELETE')).toHaveLength(0);
    await act(async () => release(json(200, { ...ARTIFACT, version: 5 })));
  });
});

describe('verrou repris : la saisie ouverte dans le titre est rendue', () => {
  it('le titre en cours de saisie n’est pas perdu quand une autre personne reprend la main', async () => {
    FakeSource.all = [];
    vi.stubGlobal('EventSource', FakeSource);
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: /Délai de reprise après reset watchdog/ }),
    );
    const input = screen.getByRole('textbox', { name: 'Titre' });
    await user.clear(input);
    await user.type(input, 'Titre en cours de saisie');
    await act(async () =>
      FakeSource.all[0]!.emit('lock', {
        id: '1',
        event: 'taken_over',
        key: 'SAT1-REQ-0042',
        project: 'SAT1',
        holder: 'u-pm',
        holderName: 'Paul Manager',
        previousHolder: 'u-ada',
      }),
    );
    await waitFor(() => expect(notify).toHaveBeenCalled());
    const toast = vi.mocked(notify).mock.calls[0]![0];
    expect(toast.message).toBe(t.fields.lostDraft('Titre'));
    expect(toast.detail?.text).toBe('Titre en cours de saisie');
    resetSharedEventStream();
  });
});

// — onglets Liens et Tests, bandeau « Citation suspecte » (L25) ———————————————————————————————————

const TEST_TRACKER: TrackerDefinition = {
  key: 'TC',
  name: 'Cas de test',
  typeKey: 'test',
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
  ],
  statuses: [
    status('todo', 'À passer', 'gray'),
    { ...status('passed', 'Passé', 'green'), category: 'done' },
  ],
  transitions: [],
};
const neighborArtifact = (key: string, trackerKey: string, state: string): Artifact => ({
  id: key,
  key,
  trackerKey,
  status: state,
  version: 1,
  values: { title: `Titre de ${key}` },
});
const linkRow = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'verifies',
  direction: 'inward',
  label: 'est vérifié par',
  other: 'SAT1-TST-0003',
  suspect: false,
  hierarchical: false,
  propagatesSuspect: true,
  ordered: false,
  lagDays: 0,
  ...extra,
});
const LINKS = [
  linkRow('l1'),
  linkRow('l2', { other: 'SAT1-TST-0004', suspect: true }),
  linkRow('l3', {
    type: 'refines',
    direction: 'outward',
    label: 'raffine',
    other: 'SAT1-REQ-0007',
    propagatesSuspect: false,
  }),
  linkRow('l4', { other: null, restricted: true }),
];
const WORLD: World = {
  links: LINKS,
  trackers: { TC: TEST_TRACKER },
  artifacts: {
    'SAT1-TST-0003': neighborArtifact('SAT1-TST-0003', 'TC', 'passed'),
    'SAT1-TST-0004': neighborArtifact('SAT1-TST-0004', 'TC', 'todo'),
    'SAT1-REQ-0007': neighborArtifact('SAT1-REQ-0007', 'SRS', 'review'),
  },
};
const tab = (name: RegExp) => screen.findByRole('tab', { name });
const linkList = () => screen.findByRole('list', { name: t.linksTab.listLabel });
const urlsOf = (calls: ReturnType<typeof stubApi>, method: string, part: RegExp) =>
  calls.filter((c) => c.method === method && part.test(c.url));

describe('onglets Liens et Tests', () => {
  it('deux onglets avec leur nombre, Liens d’abord ; le nombre de tests attend la lecture des tickets reliés', async () => {
    stubApi(WORLD);
    mount();
    expect((await tab(/^Liens/)).getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(screen.getByRole('tab', { name: /^Liens.*4/ })).toBeTruthy());
    await waitFor(() => expect(screen.getByRole('tab', { name: /^Tests.*2/ })).toBeTruthy());
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent?.split(/[ 0-9]/)[0])).toEqual([
      'Liens',
      'Tests',
      'Code',
      'Temps',
      'Discussion',
      'Historique',
    ]);
  });

  it('la liste dit la relation, la clé, le titre, le statut et la suspicion de chaque lien ; un ticket illisible garde sa place', async () => {
    stubApi(WORLD);
    mount();
    const list = await linkList();
    await waitFor(() => expect(within(list).getByText('Titre de SAT1-REQ-0007')).toBeTruthy());
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(within(rows[0]!).getByText('est vérifié par')).toBeTruthy();
    expect(within(rows[0]!).getByText('Passé')).toBeTruthy();
    expect(within(rows[0]!).getByText(t.linksTab.propagates)).toBeTruthy();
    expect(within(rows[1]!).getByText(t.linksTab.suspect)).toBeTruthy();
    expect(within(rows[2]!).getByText('raffine')).toBeTruthy();
    expect(within(rows[3]!).getByText(t.linksTab.restricted)).toBeTruthy();
    // chaque clé est un lien vers la fiche de l'autre ticket
    expect(
      within(rows[0]!)
        .getByRole('link', { name: /SAT1-TST-0003/ })
        .getAttribute('href'),
    ).toBe('/p/SAT1/a/SAT1-TST-0003');
    expect(screen.getByText(t.linksTab.suspectHint)).toBeTruthy();
  });

  it('un ticket relié qu’on ne peut pas lire est dit, sans bloquer les autres', async () => {
    stubApi({ ...WORLD, artifacts: { ...WORLD.artifacts!, 'SAT1-TST-0004': 403 } });
    mount();
    const list = await linkList();
    await waitFor(() => expect(within(list).getByText(t.linksTab.unreadable)).toBeTruthy());
    expect(within(list).getByText('Titre de SAT1-TST-0003')).toBeTruthy();
  });

  it('le mini-graphe place l’aval (les tests) et l’amont, avec le ticket au centre', async () => {
    stubApi(WORLD);
    mount();
    const graph = await screen.findByRole('group', {
      name: t.linksTab.graphLabel('SAT1-REQ-0042'),
    });
    await waitFor(() => expect(within(graph).getByText('Titre de SAT1-TST-0003')).toBeTruthy());
    const down = within(graph).getByRole('group', { name: t.linksTab.downstream });
    expect(within(down).getByText('Titre de SAT1-TST-0003')).toBeTruthy();
    const up = within(graph).getByRole('group', { name: t.linksTab.upstream });
    expect(within(up).getByText('Titre de SAT1-REQ-0007')).toBeTruthy();
  });

  it('acquitter un lien suspect : l’API est appelée, les liens sont relus, le résultat est annoncé', async () => {
    const calls = stubApi(WORLD);
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: t.linksTab.clearLabel('SAT1-TST-0004') }),
    );
    await waitFor(() =>
      expect(urlsOf(calls, 'POST', /\/links\/l2\/clear-suspect$/)).toHaveLength(1),
    );
    await waitFor(() =>
      expect(vi.mocked(notify)).toHaveBeenCalledWith({
        message: t.linksTab.cleared('SAT1-TST-0004'),
      }),
    );
    await waitFor(() =>
      expect(urlsOf(calls, 'GET', /\/artifacts\/SAT1-REQ-0042\/links$/).length).toBeGreaterThan(1),
    );
  });

  it('retirer un lien demande confirmation, puis l’API est appelée', async () => {
    const calls = stubApi(WORLD);
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: t.linksTab.removeLabel('raffine', 'SAT1-REQ-0007'),
      }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(t.linksTab.removeText('SAT1-REQ-0042', 'raffine', 'SAT1-REQ-0007')),
    ).toBeTruthy();
    expect(urlsOf(calls, 'DELETE', /\/links\/l3$/)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: t.linksTab.removeConfirm }));
    await waitFor(() => expect(urlsOf(calls, 'DELETE', /\/links\/l3$/)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('annuler la confirmation ne retire rien', async () => {
    const calls = stubApi(WORLD);
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: t.linksTab.removeLabel('raffine', 'SAT1-REQ-0007'),
      }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: t.linksTab.removeCancel,
      }),
    );
    expect(urlsOf(calls, 'DELETE', /\/links\//)).toHaveLength(0);
  });

  it('un refus du serveur à l’écriture est dit sous la liste et le lien reste', async () => {
    stubApi({
      ...WORLD,
      write: () => json(422, { error: 'validation', message: 'Lien protégé.', details: [] }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: t.linksTab.removeLabel('raffine', 'SAT1-REQ-0007'),
      }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: t.linksTab.removeConfirm,
      }),
    );
    expect(await screen.findByText(t.linksTab.removeFailed('Lien protégé.'))).toBeTruthy();
  });

  it('un 423 (le verrou a été pris entre-temps) met la fiche en lecture seule', async () => {
    stubApi({
      ...WORLD,
      write: () => json(423, lockedBody('Alice Martin')),
    });
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: t.linksTab.clearLabel('SAT1-TST-0004') }),
    );
    expect(await screen.findByText(/En cours de modification par Alice Martin/)).toBeTruthy();
    // les actions sur les liens ne sont plus offertes
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Acquitter le lien/ })).toBeNull(),
    );
  });

  it('un rôle en lecture seule lit les liens sans aucune action', async () => {
    stubApi({ ...WORLD, roles: ['athena-director'] });
    mount();
    const list = await linkList();
    await waitFor(() => expect(within(list).getByText('Titre de SAT1-REQ-0007')).toBeTruthy());
    expect(within(list).queryByRole('button')).toBeNull();
  });

  it('sans lien : l’état vide explique comment en ajouter ; en lecture seule il ne le propose pas', async () => {
    stubApi();
    const view = mount();
    expect(await screen.findByText(t.linksTab.emptyWrite)).toBeTruthy();
    view.unmount();
    stubApi({ roles: ['athena-director'] });
    mount();
    expect(await screen.findByText(t.linksTab.empty)).toBeTruthy();
  });

  it('une panne de lecture des liens est dite, avec de quoi réessayer', async () => {
    const calls = stubApi({ linksFail: true });
    mount();
    expect(await screen.findByText(/Les liens n’ont pas pu être lus/)).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: t.linksTab.retry }));
    await waitFor(() =>
      expect(urlsOf(calls, 'GET', /\/artifacts\/SAT1-REQ-0042\/links$/).length).toBeGreaterThan(1),
    );
  });

  it('l’onglet Tests ne montre que les cas de test, avec leur résultat et le résumé', async () => {
    stubApi(WORLD);
    mount();
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByRole('tab', { name: /^Tests.*2/ })).toBeTruthy());
    await user.click(await tab(/^Tests/));
    const list = await screen.findByRole('list', { name: t.testsTab.listLabel });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Passé')).toBeTruthy();
    expect(within(rows[1]!).getByText('À passer')).toBeTruthy();
    expect(within(list).queryByText('Titre de SAT1-REQ-0007')).toBeNull();
    expect(screen.getByText(t.testsTab.summary(2, 1, 0, 1))).toBeTruthy();
  });

  it('l’onglet Tests sans test lié : état vide', async () => {
    stubApi({ ...WORLD, links: [LINKS[2]] });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Tests/));
    expect(await screen.findByText(t.testsTab.emptyWrite)).toBeTruthy();
  });

  it('l’onglet demandé par la page (`tab`) est celui qui s’ouvre, et un changement d’onglet la prévient', async () => {
    stubApi(WORLD);
    const onTab = vi.fn();
    render(
      <SessionProvider>
        <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
          <TicketView
            project="SAT1"
            artifact={ARTIFACT}
            tracker={TRACKER}
            mode="page"
            tab="tests"
            onTab={onTab}
          />
        </ShortcutsProvider>
      </SessionProvider>,
    );
    expect((await tab(/^Tests/)).getAttribute('aria-selected')).toBe('true');
    await userEvent.setup().click(await tab(/^Liens/));
    expect(onTab).toHaveBeenCalledWith('liens');
  });

  it('sans violation axe (liste, mini-graphe, état suspect)', async () => {
    stubApi(WORLD);
    const view = mount();
    const list = await linkList();
    await waitFor(() => expect(within(list).getByText('Titre de SAT1-REQ-0007')).toBeTruthy());
    const results = await axe.run(view.container);
    expect(results.violations).toEqual([]);
  });
});

describe('bandeau « Citation suspecte »', () => {
  const citation = (extra: Record<string, unknown> = {}) => ({
    source: 'urd',
    uid: 'REQ-532',
    title: 'Gestion des resets',
    status: 'Active',
    suspect: true,
    orphan: false,
    origin: 'athena',
    ...extra,
  });

  it('dit quel document a changé et propose d’acquitter ; l’API est appelée avec la source et le nœud', async () => {
    const calls = stubApi({ docLinks: [citation()] });
    mount();
    const banner = await screen.findByRole('region', { name: t.citation.label });
    expect(within(banner).getByText(t.citation.title)).toBeTruthy();
    expect(
      within(banner).getByText(t.citation.text('urd', 'REQ-532', 'Gestion des resets')),
    ).toBeTruthy();
    const user = userEvent.setup();
    await user.click(
      within(banner).getByRole('button', { name: t.citation.acknowledgeLabel('urd', 'REQ-532') }),
    );
    await waitFor(() =>
      expect(
        urlsOf(calls, 'POST', /\/artifacts\/SAT1-REQ-0042\/doc-links\/urd\/REQ-532\/acknowledge$/),
      ).toHaveLength(1),
    );
    await waitFor(() =>
      expect(vi.mocked(notify)).toHaveBeenCalledWith({
        message: t.citation.acknowledged('urd', 'REQ-532'),
      }),
    );
  });

  it('pas de bandeau quand aucune citation n’est suspecte ; elle reste listée dans l’onglet Liens', async () => {
    stubApi({ docLinks: [citation({ suspect: false })] });
    mount();
    expect(await screen.findByRole('heading', { name: t.linksTab.citations })).toBeTruthy();
    expect(screen.queryByRole('region', { name: t.citation.label })).toBeNull();
  });

  it('un nœud cité qui n’existe plus est dit', async () => {
    stubApi({ docLinks: [citation({ orphan: true })] });
    mount();
    const banner = await screen.findByRole('region', { name: t.citation.label });
    expect(within(banner).getByText(t.citation.gone('urd', 'REQ-532'))).toBeTruthy();
  });

  it('au-delà de trois citations suspectes, le bandeau renvoie à l’onglet Liens', async () => {
    stubApi({
      docLinks: [1, 2, 3, 4, 5].map((n) => citation({ uid: `REQ-${n}` })),
    });
    mount();
    const banner = await screen.findByRole('region', { name: t.citation.label });
    expect(within(banner).getAllByRole('button', { name: /^Acquitter la citation/ })).toHaveLength(
      3,
    );
    const user = userEvent.setup();
    await user.click(within(banner).getByRole('button', { name: t.citation.more(2) }));
    expect(screen.getByRole('tab', { name: /^Liens/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('un rôle en lecture seule voit le bandeau sans pouvoir acquitter', async () => {
    stubApi({ roles: ['athena-director'], docLinks: [citation()] });
    mount();
    const banner = await screen.findByRole('region', { name: t.citation.label });
    expect(within(banner).queryByRole('button')).toBeNull();
  });

  it('un échec d’acquittement est dit dans le bandeau', async () => {
    stubApi({
      docLinks: [citation()],
      write: () => json(403, { error: 'forbidden', message: 'Rôle insuffisant.', details: [] }),
    });
    mount();
    const banner = await screen.findByRole('region', { name: t.citation.label });
    const user = userEvent.setup();
    await user.click(
      within(banner).getByRole('button', { name: t.citation.acknowledgeLabel('urd', 'REQ-532') }),
    );
    expect(await within(banner).findByText(t.citation.failed('Rôle insuffisant.'))).toBeTruthy();
  });

  it('une panne de lecture des citations n’empêche pas la fiche : elle est dite dans l’onglet Liens', async () => {
    stubApi({ links: [LINKS[0]!], ...WORLD, docLinksFail: true });
    mount();
    expect(await screen.findByText(t.linksTab.citationsFailed)).toBeTruthy();
    expect(screen.queryByRole('region', { name: t.citation.label })).toBeNull();
  });
});

// — correction de la revue L25 : 423 de l'autre ticket, focus, rendu des pastilles ———————————————————

describe('écriture refusée par le verrou de l’autre ticket (lien entrant)', () => {
  const lockOn = (key: string) => ({
    error: 'locked',
    message: `Le ticket ${key} est en cours de modification par Alice Martin.`,
    details: [],
    lock: {
      key,
      holder: 'u-alice',
      holderName: 'Alice Martin',
      since: '2026-11-26T10:00:00.000Z',
      expiresAt: '2026-11-26T10:05:00.000Z',
    },
  });

  it('le serveur contrôle le ticket source : un 423 qui nomme l’autre ticket est dit sous la liste, la fiche affichée reste modifiable', async () => {
    stubApi({ ...WORLD, write: () => json(423, lockOn('SAT1-TST-0004')) });
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: t.linksTab.clearLabel('SAT1-TST-0004') }),
    );
    expect(
      await screen.findByText(t.linksTab.otherLocked('SAT1-TST-0004', 'Alice Martin')),
    ).toBeTruthy();
    // pas de bannière « En cours de modification », pas d'alerte de perte, les actions et les champs restent offerts
    expect(screen.queryByText(/En cours de modification par/)).toBeNull();
    expect(screen.queryByText(/a repris la main/)).toBeNull();
    expect(
      screen.getByRole('button', { name: t.linksTab.clearLabel('SAT1-TST-0004') }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: edit('Priorité') })).toBeTruthy();
  });

  it('un 423 qui nomme le ticket affiché le met en lecture seule (lien sortant)', async () => {
    stubApi({ ...WORLD, write: () => json(423, lockOn('SAT1-REQ-0042')) });
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: t.linksTab.clearLabel('SAT1-TST-0004') }),
    );
    expect(await screen.findByText(/En cours de modification par Alice Martin/)).toBeTruthy();
    // la bannière le dit déjà : pas de message d'échec de plus sous la liste
    expect(screen.queryByText(/Le lien n’a pas été acquitté/)).toBeNull();
  });
});

describe('focus après une écriture sur un lien ou une citation', () => {
  const nameOf = () =>
    document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '';

  it('« Acquitter » un lien : le focus va à la liste, nommée', async () => {
    stubApi(WORLD);
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: t.linksTab.clearLabel('SAT1-TST-0004') }),
    );
    await waitFor(() => expect(nameOf()).toBe(t.linksTab.listLabel));
  });

  it('retirer le dernier lien : le focus attend la relecture des liens (latence réelle), puis va à l’onglet ouvert, nommé', async () => {
    const remaining: unknown[] = [LINKS[2]];
    let gate: Promise<void> | undefined;
    let open: () => void = () => undefined;
    const calls = stubApi({
      ...WORLD,
      links: remaining,
      linksGate: () => gate,
      write: () => {
        remaining.length = 0;
        // la relecture qui suit le retrait est retenue : l'ancienne liste reste affichée un moment
        gate = new Promise<void>((resolve) => (open = resolve));
        return new Response(null, { status: 204 });
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: t.linksTab.removeLabel('raffine', 'SAT1-REQ-0007'),
      }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: t.linksTab.removeConfirm,
      }),
    );
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'DELETE' && /\/links\//.test(c.url))).toHaveLength(1),
    );
    // l'ancienne liste est encore là, le focus ne s'est pas déplacé sur une liste qui va disparaître et n'est pas perdu
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 150))));
    expect(screen.queryByRole('list', { name: t.linksTab.listLabel })).not.toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.getAttribute('role')).not.toBe('tab');
    // la relecture rend zéro lien : la liste disparaît et le focus va à l'onglet ouvert
    await act(async () => open());
    await waitFor(() =>
      expect(screen.queryByRole('list', { name: t.linksTab.listLabel })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('tab'));
    expect(document.activeElement?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).not.toBe(document.body);
  });

  it('le focus n’est pas repris quand la personne est passée ailleurs pendant la relecture', async () => {
    let gate: Promise<void> | undefined;
    let open: () => void = () => undefined;
    stubApi({
      ...WORLD,
      linksGate: () => gate,
      write: () => {
        gate = new Promise<void>((resolve) => (open = resolve));
        return new Response(null, { status: 204 });
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: t.linksTab.clearLabel('SAT1-TST-0004') }),
    );
    // pendant la relecture retenue, la personne va sur la clé du ticket, hors de l'onglet
    const key = await screen.findByRole('button', { name: t.copyKey('SAT1-REQ-0042') });
    await act(async () => key.focus());
    expect(document.activeElement).toBe(key);
    await act(async () => open());
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 100))));
    expect(document.activeElement).toBe(key);
  });

  it('« Acquitter » dans le bandeau : le focus va à l’onglet ouvert, pas à body', async () => {
    stubApi({
      docLinks: [
        {
          source: 'urd',
          uid: 'REQ-532',
          title: 'Resets',
          status: 'Active',
          suspect: true,
          orphan: false,
          origin: 'athena',
        },
      ],
    });
    mount();
    const banner = await screen.findByRole('region', { name: t.citation.label });
    await userEvent
      .setup()
      .click(
        within(banner).getByRole('button', { name: t.citation.acknowledgeLabel('urd', 'REQ-532') }),
      );
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('tab'));
  });
});

describe('rendu des onglets : mêmes pastilles, panne dite', () => {
  it('Liens et Tests écrivent le statut de la même façon (point de la teinte, puis le libellé)', async () => {
    stubApi(WORLD);
    mount();
    const list = await linkList();
    await waitFor(() => expect(within(list).getAllByText('Passé').length).toBeGreaterThan(0));
    const liens = within(list).getAllByText('Passé')[0]!.closest('.ath-pill')!;
    expect(liens.classList.contains('ath-pill--dot')).toBe(true);
    await userEvent.setup().click(await tab(/^Tests/));
    const tests = await screen.findByRole('list', { name: t.testsTab.listLabel });
    const pill = within(tests).getAllByText('Passé')[0]!.closest('.ath-pill')!;
    expect(pill.classList.contains('ath-pill--dot')).toBe(true);
  });

  it('la panne de lecture dans l’onglet Tests est une alerte', async () => {
    stubApi({ linksFail: true });
    mount();
    await userEvent.setup().click(await tab(/^Tests/));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(t.linksTab.failed('Panne.'));
  });
});

describe('sprint du ticket et citation de document (L78)', () => {
  const S = t.sprintBlock;
  const C = t.citationDialog;
  const SPRINTS = [
    { id: 'sp1', name: 'Sprint 12', state: 'active' },
    { id: 'sp2', name: 'Sprint 13', state: 'planned' },
    { id: 'sp0', name: 'Sprint 11', state: 'closed' },
  ];

  it('le bloc Sprint montre le sprint du ticket, lien vers sa page ; un membre d’équipe ne le change pas', async () => {
    stubApi({ sprint: () => ({ sprint: { id: 'sp1', name: 'Sprint 12', state: 'active' } }) });
    mount();
    const block = await screen.findByRole('region', { name: S.title });
    expect(
      within(block)
        .getByRole('link', { name: S.openLabel('Sprint 12') })
        .getAttribute('href'),
    ).toBe('/p/SAT1/sprints/sp1');
    expect(within(block).getByText(S.state('active'))).toBeTruthy();
    expect(within(block).getByText(S.managerOnly)).toBeTruthy();
    expect(within(block).queryByRole('button')).toBeNull();
  });

  it('un membre d’équipe ajoute un ticket hors sprint à un sprint ouvert : aperçu, POST, toast', async () => {
    let sprint: unknown = { sprint: null };
    const calls = stubApi({
      sprint: () => sprint,
      sprints: SPRINTS,
      sprintWrite: (method) => {
        if (method === 'POST')
          sprint = { sprint: { id: 'sp2', name: 'Sprint 13', state: 'planned' } };
        return new Response(null, { status: 204 });
      },
    });
    const user = userEvent.setup();
    mount();
    const block = await screen.findByRole('region', { name: S.title });
    expect(within(block).getByText(S.none)).toBeTruthy();
    await user.click(within(block).getByRole('button', { name: S.add }));
    const dialog = await screen.findByRole('dialog', { name: S.addTitle('SAT1-REQ-0042') });
    await user.click(within(dialog).getByRole('button', { name: new RegExp(S.target) }));
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    // les sprints ouverts seulement ; pas de « retour au backlog » pour un ticket hors sprint
    expect(options.map((o) => o.textContent)).toEqual([
      S.option('Sprint 12', S.state('active')),
      S.option('Sprint 13', S.state('planned')),
    ]);
    await user.click(options[1]!);
    expect(within(dialog).getByRole('status').textContent).toBe(
      S.previewAdd('SAT1-REQ-0042', 'Sprint 13'),
    );
    await user.click(within(dialog).getByRole('button', { name: S.confirm }));
    await waitFor(() =>
      expect(vi.mocked(notify)).toHaveBeenCalledWith({
        message: S.moved('SAT1-REQ-0042', 'Sprint 13'),
      }),
    );
    expect(
      calls.filter((c) => /\/sprints\/.+\/items/.test(c.url)).map((c) => [c.method, c.url, c.body]),
    ).toEqual([['POST', '/v1/projects/SAT1/sprints/sp2/items', { artifact: 'SAT1-REQ-0042' }]]);
    expect(await within(block).findByRole('link', { name: S.openLabel('Sprint 13') })).toBeTruthy();
  });

  it('l’administrateur rend le ticket au backlog : retrait du sprint courant', async () => {
    const calls = stubApi({
      roles: ['athena-admin'],
      sprint: () => ({ sprint: { id: 'sp1', name: 'Sprint 12', state: 'active' } }),
      sprints: SPRINTS,
    });
    const user = userEvent.setup();
    mount();
    const block = await screen.findByRole('region', { name: S.title });
    await user.click(within(block).getByRole('button', { name: S.move }));
    const dialog = await screen.findByRole('dialog', { name: S.moveTitle('SAT1-REQ-0042') });
    await user.click(within(dialog).getByRole('button', { name: new RegExp(S.target) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: S.toBacklog }),
    );
    expect(within(dialog).getByRole('status').textContent).toBe(
      S.previewBacklog('SAT1-REQ-0042', 'Sprint 12'),
    );
    await user.click(within(dialog).getByRole('button', { name: S.confirm }));
    await waitFor(() =>
      expect(vi.mocked(notify)).toHaveBeenCalledWith({
        message: S.movedBacklog('SAT1-REQ-0042'),
      }),
    );
    expect(
      calls.filter((c) => /\/sprints\/.+\/items/.test(c.url)).map((c) => [c.method, c.url]),
    ).toEqual([['DELETE', '/v1/projects/SAT1/sprints/sp1/items/SAT1-REQ-0042']]);
  });

  it('« Ajouter une citation » : document, recherche, nœud déjà cité inactif, aperçu, POST { source, uid }', async () => {
    const calls = stubApi({
      docLinks: [{ source: 'srs', uid: 'REQ-001', title: 'Démarrage', status: '', suspect: false }],
      docs: [{ id: 'srs.sdoc', source: 'srs', path: 'srs.sdoc', title: 'Spécification' }],
      docHits: [
        {
          uid: 'REQ-001',
          docId: 'srs.sdoc',
          type: 'REQUIREMENT',
          title: 'Démarrage',
          match: 'prefix',
        },
        {
          uid: 'REQ-002',
          docId: 'srs.sdoc',
          type: 'REQUIREMENT',
          title: 'Reprise',
          match: 'prefix',
        },
      ],
    });
    const user = userEvent.setup();
    mount();
    const section = await screen.findByRole('region', { name: t.linksTab.citationsLabel });
    await user.click(within(section).getByRole('button', { name: t.linksTab.addCitation }));
    const dialog = await screen.findByRole('dialog', { name: C.title('SAT1-REQ-0042') });
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: new RegExp(C.document) }).textContent,
      ).toContain('Spécification'),
    );
    await user.type(within(dialog).getByRole('textbox', { name: C.query }), 'REQ');
    await user.click(within(dialog).getByRole('button', { name: C.search }));
    const group = await within(dialog).findByRole('radiogroup', { name: C.results(2) });
    expect(
      within(group)
        .getByRole('radio', { name: /REQ-001/ })
        .hasAttribute('disabled'),
    ).toBe(true);
    await user.click(within(group).getByRole('radio', { name: /REQ-002/ }));
    expect(within(dialog).getByRole('status').textContent).toBe(
      C.preview('SAT1-REQ-0042', 'REQ-002', 'Reprise', 'Spécification'),
    );
    await user.click(within(dialog).getByRole('button', { name: C.confirm }));
    await waitFor(() =>
      expect(vi.mocked(notify)).toHaveBeenCalledWith({
        message: C.added('SAT1-REQ-0042', 'REQ-002'),
      }),
    );
    expect(calls.filter((c) => c.method === 'POST' && c.url.endsWith('/doc-links'))).toEqual([
      {
        method: 'POST',
        url: '/v1/projects/SAT1/artifacts/SAT1-REQ-0042/doc-links',
        body: { source: 'srs', uid: 'REQ-002' },
      },
    ]);
    expect(calls.some((c) => c.url === '/v1/projects/SAT1/docs/search?q=REQ&doc=srs.sdoc')).toBe(
      true,
    );
  });
});
