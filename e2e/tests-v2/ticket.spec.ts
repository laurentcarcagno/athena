import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  atStep,
  expectStart,
  login,
  stubApi,
  stubMarking,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Fiche ticket (L23), page complète et tiroir. Deux séries :
 *  - `stub` : l'API est simulée dans le navigateur, sous les en-têtes de production (aucun service requis) : en-tête, champs selon la
 *    disposition, édition en place (la requête `PATCH` porte la version lue), conflit, 390 px sans défilement horizontal, CSP et console ;
 *  - `live` : la vraie pile (API, Keycloak, base de développement) : une modification est relue par l'API, une transition change le
 *    statut, un conflit réel (une autre personne a enregistré entre-temps) garde la saisie.
 */
const KEY = 'SAT1-REQ-0042';

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const TRACKER = {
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
      key: 'due',
      label: 'Échéance',
      type: 'date',
      config: {},
      required: false,
      semanticRole: null,
    },
    {
      id: '5',
      key: 'tags',
      label: 'Étiquettes',
      type: 'multiselect',
      config: { options: ['ui', 'api', 'docs'] },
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
      key: 'reason',
      label: 'Motif',
      type: 'text',
      config: { visibleWhen: { field: 'priority', in: ['Haute'] } },
      required: false,
      semanticRole: null,
    },
    {
      id: '8',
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
      { title: 'Texte', fields: [{ key: 'description', span: 3 }] },
      {
        title: 'Suivi',
        fields: [
          { key: 'owner', span: 1 },
          { key: 'priority', span: 1 },
          { key: 'due', span: 1 },
          { key: 'tags', span: 1 },
          { key: 'reason', span: 1 },
          { key: 'color', span: 1 },
        ],
      },
    ],
  },
  statuses: [
    { id: 's0', key: 'todo', name: 'Brouillon', category: 'todo', color: 'gray' },
    { id: 's1', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' },
    { id: 's2', key: 'done', name: 'Validée', category: 'done', color: 'green' },
  ],
  transitions: [{ id: 't1', name: 'Valider', fromStatusId: 's1', toStatusId: 's2' }],
};

interface Sim {
  artifact: {
    id: string;
    key: string;
    trackerKey: string;
    status: string;
    version: number;
    values: Record<string, unknown>;
  };
  patches: { values: Record<string, unknown>; version: number }[];
  /** Quand `true`, le prochain `PATCH` répond 409 (quelqu'un a enregistré avant) et la version du serveur avance. */
  conflict: boolean;
  /** Le verrou d'édition : `null` (libre) ou la personne qui le tient (`u1` est la personne connectée). */
  lock: { holder: string; holderName: string } | null;
  /** Les requêtes de verrou reçues, dans l'ordre (`PUT`, `DELETE`, `POST` de reprise). */
  lockCalls: string[];
  /** Les liens et les citations de documents du ticket, et les écritures reçues sur eux. */
  links: unknown[];
  docLinks: unknown[];
  linkCalls: string[];
  /** Les commentaires et pièces jointes du ticket (onglet Discussion, L27), et les écritures reçues. */
  comments: unknown[];
  attachments: unknown[];
  discussionCalls: string[];
  /** L'historique du ticket (onglet Historique, L28) : les révisions servies, et les restaurations reçues. */
  history: unknown[];
  restoreCalls: { version: number; expectedVersion: number }[];
  /** Le circuit d'approbation servi (onglet Approbation, L28) ; `null` : aucun circuit défini. */
  approval: unknown | null;
  approvalCalls: { decision: string; comment: string }[];
  /** Les baselines du projet servies à l'onglet Historique. */
  baselines: unknown[];
}

const TEST_TRACKER = {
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
    { id: 'c1', key: 'todo', name: 'À passer', category: 'todo', color: 'gray' },
    { id: 'c2', key: 'passed', name: 'Passé', category: 'done', color: 'green' },
  ],
  transitions: [],
};
const neighbor = (key: string, trackerKey: string, status: string) => ({
  id: key,
  key,
  trackerKey,
  status,
  version: 1,
  values: { title: `Titre de ${key}` },
});
const link = (id: string, extra: Record<string, unknown> = {}) => ({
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

/** Les routes de la fiche, posées après celles de `stubApi` (Playwright essaie la dernière en premier). */
async function stubTicket(page: Page): Promise<Sim> {
  const sim: Sim = {
    artifact: {
      id: 'a1',
      key: KEY,
      trackerKey: 'SRS',
      status: 'review',
      version: 4,
      values: {
        title: 'Délai de reprise après reset watchdog',
        description: 'Le logiciel **doit** reprendre en moins de 2 s.',
        priority: 'Haute',
        due: '2026-11-25',
        tags: ['ui'],
        owner: 'u-1',
        reason: 'Sécurité',
        color: '#ff8800',
      },
    },
    patches: [],
    conflict: false,
    lock: null,
    lockCalls: [],
    links: [],
    docLinks: [],
    linkCalls: [],
    comments: [],
    attachments: [],
    discussionCalls: [],
    history: [
      {
        version: 4,
        diff: {
          description: { from: 'reprendre en moins de 5 s', to: 'reprendre en moins de 2 s' },
          priority: { from: 'Basse', to: 'Haute' },
        },
        gitSha: 'a41f9c2d4e5f6789',
        at: new Date(Date.now() - 2 * 3600_000).toISOString(),
        actor: 'Laurent C.',
      },
      {
        version: 3,
        diff: { status: { from: 'todo', to: 'review' } },
        gitSha: '7be02d1aaaaaaa',
        at: '2026-11-18T10:00:00.000Z',
        actor: 'Chloé R.',
      },
      {
        version: 2,
        diff: { description: { from: 'reprendre en 10 s', to: 'reprendre en moins de 5 s' } },
        gitSha: '33c81aabbbbbbb',
        at: '2026-10-02T08:00:00.000Z',
        actor: 'Chloé R.',
      },
      {
        version: 1,
        diff: { title: { from: null, to: 'Délai de reprise après reset watchdog' } },
        gitSha: null,
        at: '2026-10-01T08:00:00Z',
        actor: 'Chloé R.',
      },
    ],
    restoreCalls: [],
    approval: null,
    approvalCalls: [],
    baselines: [
      {
        name: 'URD v1.3 — PDR',
        gitTag: 'baseline/URD-v1.3-PDR',
        gitSha: 'deadbeef',
        createdAt: '2026-11-20T10:00:00.000Z',
      },
    ],
  };
  const lockView = () =>
    sim.lock && {
      holder: sim.lock.holder,
      holderName: sim.lock.holderName,
      since: '2026-11-26T10:00:00.000Z',
      expiresAt: '2026-11-26T10:05:00.000Z',
      mine: sim.lock.holder === 'u1',
    };
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/lock$/, (route) => {
    const method = route.request().method();
    if (method === 'GET') return json(route, { lock: lockView() });
    sim.lockCalls.push(method);
    if (method === 'DELETE') {
      if (sim.lock?.holder === 'u1') sim.lock = null;
      return route.fulfill({ status: 204 });
    }
    if (sim.lock && sim.lock.holder !== 'u1')
      return json(
        route,
        {
          error: 'locked',
          message: `Le ticket ${KEY} est en cours de modification par ${sim.lock.holderName}.`,
          details: [],
          lock: { key: KEY, ...lockView()! },
        },
        423,
      );
    sim.lock = { holder: 'u1', holderName: 'Admin Dev' };
    return json(route, { lock: lockView() });
  });
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/lock\/takeover$/, (route) => {
    sim.lockCalls.push('POST');
    sim.lock = { holder: 'u1', holderName: 'Admin Dev' };
    return json(route, { lock: lockView(), previousHolder: 'u-alice' });
  });
  // le code et le temps de la fiche (onglet Code, onglet Temps, blocs de la colonne des champs) : aucun
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/(code-refs|backports)$/, (route) =>
    json(route, []),
  );
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/worklog$/, (route) =>
    json(route, { rows: [] }),
  );
  await page.route(/\/v1\/projects\/SAT1\/code-repos$/, (route) => json(route, []));
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/links$/, (route) =>
    json(route, sim.links),
  );
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/doc-links$/, (route) =>
    json(route, sim.docLinks),
  );
  // la discussion (L27) : commentaires et pièces jointes, écrits par POST/DELETE simulés
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/comments$/, (route) => {
    const method = route.request().method();
    sim.discussionCalls.push(`${method} comments`);
    if (method === 'GET') return json(route, sim.comments);
    const body = route.request().postDataJSON() as { body: string };
    const comment = {
      id: `c${sim.comments.length + 1}`,
      author: 'u1',
      authorName: 'Admin Dev',
      body: body.body,
      createdAt: new Date().toISOString(),
    };
    sim.comments = [...sim.comments, comment];
    return json(route, comment, 201);
  });
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/attachments$/, (route) => {
    const method = route.request().method();
    sim.discussionCalls.push(`${method} attachments`);
    if (method === 'GET') return json(route, sim.attachments);
    const name = new URL(route.request().url()).searchParams.get('name') ?? 'fichier';
    const att = {
      id: `f${sim.attachments.length + 1}`,
      name,
      contentType: route.request().headers()['x-file-type'] ?? 'application/octet-stream',
      size: route.request().postData()?.length ?? 0,
      sha256: '',
      uploadedBy: 'u1',
      createdAt: new Date().toISOString(),
    };
    sim.attachments = [...sim.attachments, att];
    return json(route, att, 201);
  });
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/attachments\/[^/]+$/, (route) => {
    const id = route.request().url().split('/').pop()!;
    sim.discussionCalls.push(`${route.request().method()} attachments/${id}`);
    if (route.request().method() === 'DELETE') {
      sim.attachments = sim.attachments.filter((a) => (a as { id: string }).id !== id);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/octet-stream',
      body: 'Contenu **en gras**',
    });
  });
  await page.route(/\/v1\/projects\/SAT1\/search\?/, (route) =>
    json(route, {
      total: 1,
      hits: [
        {
          key: 'SAT1-REQ-0043',
          project: 'SAT1',
          tracker: 'SRS',
          title: 'Autre exigence',
          status: 'review',
          statusName: 'En revue',
          category: 'doing',
          values: {},
          version: 1,
          updatedAt: '',
        },
      ],
    }),
  );
  await page.route(
    /\/v1\/projects\/SAT1\/artifacts\/[^/]+\/doc-links\/[^/]+\/[^/]+\/acknowledge$/,
    (route) => {
      sim.linkCalls.push(
        `POST ${new URL(route.request().url()).pathname.split('/').slice(-3).join('/')}`,
      );
      sim.docLinks = (sim.docLinks as { suspect: boolean }[]).map((c) => ({
        ...c,
        suspect: false,
      }));
      return route.fulfill({ status: 204 });
    },
  );
  await page.route(/\/v1\/projects\/SAT1\/links\/[^/]+(\/clear-suspect)?$/, (route) => {
    const parts = new URL(route.request().url()).pathname.split('/');
    const clearing = parts[parts.length - 1] === 'clear-suspect';
    const id = clearing ? parts[parts.length - 2] : parts[parts.length - 1];
    sim.linkCalls.push(
      `${route.request().method()} links/${id}${clearing ? '/clear-suspect' : ''}`,
    );
    sim.links = clearing
      ? (sim.links as { id: string }[]).map((l) => (l.id === id ? { ...l, suspect: false } : l))
      : (sim.links as { id: string }[]).filter((l) => l.id !== id);
    return route.fulfill({ status: 204 });
  });
  await page.route(/\/v1\/projects\/SAT1\/trackers\/TC$/, (route) => json(route, TEST_TRACKER));
  await page.route(/\/v1\/projects$/, (route) =>
    json(route, [{ key: 'SAT1', name: 'Logiciel de vol' }]),
  );
  await page.route(/\/v1\/projects\/SAT1\/trackers\/SRS$/, (route) => json(route, TRACKER));
  await page.route(/\/v1\/tracker-types$/, (route) =>
    json(route, [{ key: 'requirement', name: 'Exigence' }]),
  );
  await page.route(/\/v1\/projects\/SAT1\/members$/, (route) =>
    json(route, [
      { subject: 'u-1', username: 'laurent', displayName: 'Laurent C.', role: 'manager' },
      { subject: 'u-2', username: 'chloe', displayName: 'Chloé R.', role: 'member' },
    ]),
  );
  // les personnes que l'éditeur propose après « @ » (L85) : celles qui lisent le ticket ; ici, les deux membres
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/mentionable\?/, (route) => {
    const q = (new URL(route.request().url()).searchParams.get('q') ?? '').toLowerCase();
    return json(
      route,
      [
        { username: 'laurent', displayName: 'Laurent C.' },
        { username: 'chloe', displayName: 'Chloé R.' },
      ].filter((p) => p.username.startsWith(q)),
    );
  });
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/history$/, (route) =>
    json(route, sim.history),
  );
  // l'onglet Historique (L28) : restauration (POST …/restore, verrouillée) et baselines du projet
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/restore$/, (route) => {
    const body = route.request().postDataJSON() as { version: number; expectedVersion: number };
    sim.restoreCalls.push(body);
    const target = (sim.history as { version: number }[]).find((r) => r.version === body.version);
    sim.history = [
      {
        version: sim.artifact.version + 1,
        diff: {
          description: { from: 'reprendre en moins de 2 s', to: 'reprendre en moins de 5 s' },
        },
        gitSha: null,
        at: new Date().toISOString(),
        actor: 'Admin Dev',
      },
      ...(sim.history as unknown[]),
    ];
    sim.artifact = { ...sim.artifact, version: sim.artifact.version + 1 };
    return json(route, sim.artifact);
  });
  await page.route(/\/v1\/projects\/SAT1\/baselines$/, (route) => json(route, sim.baselines));
  // l'onglet Approbation (L28) : circuit d'approbation et décisions
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/approval$/, (route) =>
    json(
      route,
      sim.approval ?? {
        configured: false,
        enabled: false,
        state: 'not_required',
        currentStep: null,
        steps: [],
        invalidated: null,
        canDecide: false,
      },
    ),
  );
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/approval\/decision$/, (route) => {
    const body = route.request().postDataJSON() as { decision: string; comment: string };
    sim.approvalCalls.push(body);
    sim.approval = {
      configured: true,
      enabled: true,
      state: 'approved',
      currentStep: null,
      steps: [
        {
          id: 's1',
          position: 1,
          name: 'Relecture',
          kind: 'review',
          approvers: [{ subject: 'u-1', displayName: 'Admin Dev' }],
          role: null,
          minApprovals: 1,
          state: 'done',
          decisions: [
            {
              approver: 'u-1',
              approverName: 'Admin Dev',
              decision: body.decision,
              comment: body.comment,
              decidedAt: new Date().toISOString(),
            },
          ],
        },
      ],
      invalidated: null,
      canDecide: false,
    };
    return json(route, sim.approval);
  });
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/transitions$/, (route) => {
    sim.artifact = { ...sim.artifact, status: 'done', version: sim.artifact.version + 1 };
    return json(route, sim.artifact);
  });
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+$/, (route) => {
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON() as {
        values: Record<string, unknown>;
        version: number;
      };
      sim.patches.push(body);
      if (sim.conflict) {
        sim.conflict = false;
        sim.artifact = {
          ...sim.artifact,
          version: sim.artifact.version + 1,
          values: { ...sim.artifact.values, priority: 'Basse' },
        };
        return json(
          route,
          {
            statusCode: 409,
            message: `Version attendue ${body.version}, version courante ${sim.artifact.version}.`,
          },
          409,
        );
      }
      sim.artifact = {
        ...sim.artifact,
        version: sim.artifact.version + 1,
        values: { ...sim.artifact.values, ...body.values },
      };
      return json(route, sim.artifact);
    }
    return json(route, sim.artifact);
  });
  // les tickets reliés (après la route générale du ticket : Playwright essaie la dernière en premier)
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/SAT1-TST-000[34]$/, (route) => {
    const key = route.request().url().endsWith('0003') ? 'SAT1-TST-0003' : 'SAT1-TST-0004';
    return json(route, neighbor(key, 'TC', key.endsWith('3') ? 'passed' : 'todo'));
  });
  return sim;
}

test.describe('fiche ticket : API simulée', () => {
  test.skip(!STUB, 'Mode live : la même fiche est essayée contre la vraie pile plus bas.');

  test('onglets Liens et Tests, citation suspecte : lecture, acquittement, retrait avec confirmation, onglet dans l’adresse', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const csp = await watchCsp(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    sim.links = [
      link('l1'),
      link('l2', { other: 'SAT1-TST-0004', suspect: true }),
      link('l3', {
        type: 'refines',
        direction: 'outward',
        label: 'raffine',
        other: 'SAT1-TST-0003',
      }),
    ];
    sim.docLinks = [
      {
        source: 'urd',
        uid: 'REQ-532',
        title: 'Gestion des resets',
        status: 'Active',
        suspect: true,
        orphan: false,
        origin: 'athena',
      },
    ];
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    // le bandeau, puis les onglets avec leur nombre
    const banner = page.getByRole('region', { name: 'Citations suspectes' });
    await expect(banner).toContainText('Citation suspecte');
    await expect(banner).toContainText('urd REQ-532');
    await expect(page.getByRole('tab', { name: /^Liens/ })).toContainText('3');
    await expect(page.getByRole('tab', { name: /^Tests/ })).toContainText('3');
    // le mini-graphe et la liste disent les mêmes liens
    await expect(page.getByRole('group', { name: `Liens de ${KEY}` })).toBeVisible();
    const list = page.getByRole('list', { name: 'Liens du ticket' });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    // acquitter un lien suspect
    await list
      .getByRole('button', { name: 'Acquitter le lien suspect vers SAT1-TST-0004' })
      .click();
    await expect.poll(() => sim.linkCalls).toContain('POST links/l2/clear-suspect');
    await expect(list.getByText('Suspect')).toHaveCount(0);
    // acquitter la citation depuis le bandeau
    await banner.getByRole('button', { name: 'Acquitter la citation urd REQ-532' }).click();
    await expect(banner).toHaveCount(0);
    expect(sim.linkCalls.some((c) => c.endsWith('urd/REQ-532/acknowledge'))).toBe(true);
    // retirer un lien : confirmation, puis la ligne disparaît
    await list.getByRole('button', { name: /^Retirer le lien « raffine »/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer le lien' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    expect(sim.linkCalls).toContain('DELETE links/l3');
    // l'onglet Tests ne montre que les cas de test, et l'onglet est dans l'adresse
    await page.getByRole('tab', { name: /^Tests/ }).click();
    await expect(page).toHaveURL(/onglet=tests/);
    const tests = page.getByRole('list', { name: 'Cas de test liés' });
    await expect(tests.getByRole('listitem')).toHaveCount(2);
    await expect(tests).toContainText('Passé');
    await expect(tests).toContainText('À passer');
    await expect(page.getByText('2 cas de test : 1 terminé, 0 en cours, 1 à faire.')).toBeVisible();
    // recharger retrouve l'onglet
    await page.reload();
    await expectStart(page);
    await expect(page.getByRole('tab', { name: /^Tests/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(errors).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('onglet Discussion (L27) : commentaires avec mentions et citations, pièces jointes avec quotas, onglet dans l’adresse', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const csp = await watchCsp(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    sim.comments = [
      {
        id: 'c1',
        author: 'u-2',
        authorName: 'Chloé R.',
        body: 'Vu, voir **SAT1-REQ-0043** et @chloe',
        createdAt: new Date(Date.now() - 3600_000).toISOString(),
      },
    ];
    sim.attachments = [
      {
        id: 'f1',
        name: 'notes.md',
        contentType: 'text/markdown',
        size: 1200,
        sha256: 'ab',
        uploadedBy: 'u-1',
        createdAt: new Date(Date.now() - 7200_000).toISOString(),
      },
    ];
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    // l’onglet porte le nombre de commentaires (planche Ticket : « Discussion 3 »)
    await expect(page.getByRole('tab', { name: /^Discussion/ })).toContainText('1');
    await page.getByRole('tab', { name: /^Discussion/ }).click();
    await expect(page).toHaveURL(/onglet=discussion/);
    // le fil rend le Markdown : la clé de ticket est un lien, la mention est reconnue
    const comments = page.getByRole('list', { name: 'Commentaires du ticket' });
    await expect(comments.getByRole('listitem')).toHaveCount(1);
    await expect(comments.getByRole('link', { name: 'SAT1-REQ-0043' })).toHaveAttribute(
      'href',
      `/p/SAT1/a/SAT1-REQ-0043`,
    );
    await expect(comments).toContainText('@Chloé R.');
    // publier un commentaire : POST, relecture, champ vidé
    const composer = page.getByRole('textbox', { name: 'Votre commentaire' });
    await composer.fill('Ajout **en gras** de @laurent');
    await page.getByRole('button', { name: 'Publier' }).click();
    await expect.poll(() => sim.discussionCalls).toContain('POST comments');
    await expect(comments.getByRole('listitem')).toHaveCount(2);
    await expect(comments).toContainText('@Laurent C.');
    await expect(composer).toHaveValue('');
    // les pièces jointes : quota affiché, aperçu marqué du fichier texte
    await expect(page.getByText(/1 \/ 50 pièces jointes · 25 Mo/)).toBeVisible();
    const files = page.getByRole('list', { name: 'Pièces jointes du ticket' });
    await expect(files.getByRole('listitem')).toHaveCount(1);
    await expect(files.getByRole('link', { name: 'Télécharger notes.md' })).toHaveAttribute(
      'download',
      'notes.md',
    );
    await files.getByRole('button', { name: 'Voir l’aperçu de « notes.md »' }).click();
    await expect(files.getByText('en gras', { exact: false })).toBeVisible();
    // supprimer la pièce jointe : confirmation, DELETE, relecture
    await files.getByRole('button', { name: 'Supprimer la pièce jointe « notes.md »' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
    await expect.poll(() => sim.discussionCalls).toContain('DELETE attachments/f1');
    await expect(files.getByRole('listitem')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('onglet Historique (L28) : révisions avec diff par champ, transition, baseline, comparaison, restauration, onglet dans l’adresse', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const csp = await watchCsp(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    await page.goto(`${BASE}p/SAT1/a/${KEY}?onglet=historique`);
    await expectStart(page);
    // l’onglet est ouvert par l’adresse
    const histTab = page.getByRole('tab', { name: /^Historique/ });
    await expect(histTab).toHaveAttribute('aria-selected', 'true');
    const list = page.getByRole('list', { name: 'Révisions du ticket' });
    await expect(list.getByRole('listitem')).toHaveCount(4);
    // v4 courante : sha, auteur, « 2 champs modifiés », diff − / + par champ
    const items = await list.getByRole('listitem').all();
    const v4 = items[0]!;
    await expect(v4).toContainText('a41f9c2');
    await expect(v4).toContainText('Laurent C.');
    await expect(v4).toContainText('2 champs modifiés');
    await expect(v4).toContainText('reprendre en moins de 5 s');
    await expect(v4).toContainText('reprendre en moins de 2 s');
    // v3 : transition nommée par les statuts du tracker
    await expect(items[1]!).toContainText('transition « Brouillon » → « En revue »');
    // v2 : incluse dans la baseline servie
    await expect(items[2]!).toContainText('incluse dans la baseline URD v1.3 — PDR');
    // comparaison v2 → v4 : différence composée affichée
    const v2 = items[2]!;
    await v2.getByRole('button', { name: 'Comparer la version 2 à la version 4' }).click();
    await expect(v2).toContainText('Basse');
    await expect(v2).toContainText('Haute');
    await v2.getByRole('button', { name: 'Masquer la comparaison' }).click();
    // restauration de v3 : POST …/restore avec la version lue, puis relecture de l’historique
    await items[1]!.getByRole('button', { name: 'Restaurer la version 3 du ticket' }).click();
    await expect.poll(() => sim.restoreCalls).toEqual([{ version: 3, expectedVersion: 4 }]);
    await expect.poll(() => (sim.history as unknown[]).length).toBe(5);
    expect(errors).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('onglet Approbation (L28) : circuit nominatif et horodaté, décision POSTée ; sans circuit l’onglet n’apparaît pas', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const csp = await watchCsp(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    // sans circuit : pas d’onglet Approbation
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    await expect(page.getByRole('tab', { name: /^Historique/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Approbation/ })).toHaveCount(0);
    // avec un circuit défini, demande explicitement l’onglet : il s’ouvre
    sim.approval = {
      configured: true,
      enabled: true,
      state: 'pending',
      currentStep: 1,
      steps: [
        {
          id: 's1',
          position: 1,
          name: 'Relecture',
          kind: 'review',
          approvers: [
            { subject: 'u-1', displayName: 'Admin Dev' },
            { subject: 'u-2', displayName: 'Chloé R.' },
          ],
          role: 'athena-qa',
          minApprovals: 2,
          state: 'current',
          decisions: [
            {
              approver: 'u-2',
              approverName: 'Chloé R.',
              decision: 'approved',
              comment: 'Vu, conforme.',
              decidedAt: '2026-11-19T10:00:00.000Z',
            },
          ],
        },
      ],
      invalidated: null,
      canDecide: true,
    };
    await page.goto(`${BASE}p/SAT1/a/${KEY}?onglet=approbation`);
    await expectStart(page);
    const appTab = page.getByRole('tab', { name: /^Approbation/ });
    await expect(appTab).toHaveAttribute('aria-selected', 'true');
    // le bloc de la colonne dit l’étape courante et ses décisions (planche Ticket)
    const aside = page.getByRole('complementary', { name: 'Informations du ticket' });
    await expect(aside.getByRole('region', { name: 'Approbation' })).toContainText('Chloé R.');
    // l’onglet détaille le circuit : étapes, décision nominative horodatée, personnes en attente
    const steps = page.getByRole('list', { name: 'Étapes du circuit d’approbation' });
    await expect(steps).toContainText('Relecture');
    await expect(steps).toContainText('1 approbation sur 2');
    await expect(steps).toContainText('Chloé R.');
    await expect(steps).toContainText(/approuvé le/);
    await expect(steps).toContainText('Vu, conforme.');
    await expect(steps).toContainText('Assurance qualité');
    // la personne connectée est désignée : elle approuve, la décision est POSTée avec son commentaire
    await page.getByRole('textbox', { name: 'Commentaire (facultatif)' }).fill('OK pour moi');
    await page.getByRole('button', { name: 'Approuver' }).click();
    await expect
      .poll(() => sim.approvalCalls)
      .toEqual([{ decision: 'approved', comment: 'OK pour moi' }]);
    // l’état relu (approuvé, plus de décision possible) s’affiche
    await expect(page.locator('.ath-approval__state')).toContainText('Approuvé');
    await expect(page.getByRole('button', { name: 'Approuver' })).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('verrou d’édition : la fiche prend le verrou à la première modification et le rend à la fermeture', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    await page.goto(BASE);
    await expectStart(page);
    // navigation dans l'application (pas de rechargement) : l'accueil, puis la fiche
    await page.evaluate((href) => {
      history.pushState({}, '', href);
      dispatchEvent(new PopStateEvent('popstate'));
    }, `${BASE}p/SAT1/a/${KEY}`);
    await page.getByRole('button', { name: /Délai de reprise après reset watchdog/ }).click();
    await expect.poll(() => sim.lockCalls).toEqual(['PUT']);
    await page.getByRole('textbox', { name: 'Titre' }).press('Escape');
    // fermer la fiche (retour à l'écran précédent) rend le verrou
    await page.goBack();
    await expect.poll(() => sim.lockCalls).toEqual(['PUT', 'DELETE']);
    expect(errors).toEqual([]);
  });

  test('verrou d’une autre personne : lecture seule, qui et depuis quand, reprise de la main par l’administrateur', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    sim.lock = { holder: 'u-alice', holderName: 'Alice Martin' };
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    await expect(
      page.getByText(/En cours de modification par Alice Martin depuis \d\d:\d\d\./),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Délai de reprise après reset watchdog/ }),
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Valider/ })).toBeDisabled();
    await page.getByRole('button', { name: 'Reprendre la main' }).click();
    const dialog = page.getByRole('alertdialog', { name: `Reprendre la main sur ${KEY} ?` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Reprendre la main' }).click();
    await expect(page.getByText(/En cours de modification par/)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /Délai de reprise après reset watchdog/ }),
    ).toBeVisible();
    expect(sim.lockCalls).toEqual(['POST']);
    expect(errors).toEqual([]);
  });

  test('page complète : en-tête, champs par sections, édition en place avec la version lue, sans violation de CSP', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Délai de reprise après reset watchdog' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        /Exigence · version 4 · modifiée il y a 2\s?h par Laurent C\. · créée par Chloé R\./,
      ),
    ).toBeVisible();
    await expect(page.getByText('Non protégé')).toBeVisible();
    await expect(page.getByRole('button', { name: `Copier la clé ${KEY}` })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Valider/ })).toBeVisible();
    const aside = page.getByRole('complementary', { name: 'Informations du ticket' });
    await expect(aside.getByRole('heading', { level: 2, name: 'Suivi' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Description' })).toBeVisible();

    // le titre se modifie sur place : Entrée enregistre, la requête porte la version lue
    await page.getByRole('button', { name: 'Délai de reprise après reset watchdog' }).click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await input.fill('Délai de reprise (révisé)');
    await input.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Délai de reprise (révisé)');
    await expect(page.locator('.ath-ticket__save')).toHaveText(/^Enregistré à \d\d:\d\d\.$/);
    expect(sim.patches).toEqual([{ values: { title: 'Délai de reprise (révisé)' }, version: 4 }]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('marquage de contrôle export (L62) : menu « Marquer » de l’en-tête, aperçu d’impact avant validation, PUT consigné, pastille à jour', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubTicket(page);
    const marking = await stubMarking(page, 'SAT1');
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    await expect(page.getByText('Non protégé')).toBeVisible();

    // marquer le ticket : la fenêtre affiche l'aperçu d'impact avant le bouton « Valider » (règle de la phase J)
    await page.getByRole('button', { name: 'Marquer' }).click();
    await page.getByRole('menuitem', { name: 'ITAR' }).click();
    const dialog = page.getByRole('alertdialog', { name: `Marquer ${KEY} sous contrôle export` });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog).toContainText('passe de « Non protégé » à « ITAR »');
    await expect(dialog).toContainText('Seuls les 1 ayants droit du contrôle export');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect
      .poll(() => marking.writes)
      .toContain(`PUT /v1/projects/SAT1/artifacts/${KEY}/marking`);
    // la pastille de l'en-tête passe à ITAR sans attendre le flux
    await expect(page.locator('.ath-ticket__protection')).toHaveAttribute('data-level', 'ITAR');

    // retirer le marquage : PUT à null consigné
    await page.getByRole('button', { name: 'ITAR' }).click();
    await page.getByRole('menuitem', { name: 'Retirer le marquage' }).click();
    const unmark = page.getByRole('alertdialog', { name: `Marquer ${KEY} sous contrôle export` });
    await expect(unmark).toContainText('Le ticket redevient lisible selon les droits du projet');
    await unmark.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => marking.writes.filter((w) => w.startsWith('PUT')).length).toBe(2);
    await expect(page.locator('.ath-ticket__protection')).toHaveAttribute('data-level', 'none');
    expect(sim.patches).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('types de champ : choix multiple, personne, texte riche en éditeur Markdown, règle de visibilité, type de plugin', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    const aside = page.getByRole('complementary', { name: 'Informations du ticket' });
    // type de plugin : lu en texte, marqué, jamais modifiable
    await expect(aside.getByText('#ff8800')).toBeVisible();
    await expect(aside.getByRole('button', { name: /Modifier Couleur/ })).toHaveCount(0);

    // choix multiple : une case cochée part tout de suite, Échap referme et rend le focus à la valeur
    const tagsOpener = aside.getByRole('button', { name: /Modifier Étiquettes/ });
    await tagsOpener.click();
    const group = aside.getByRole('group', { name: 'Étiquettes' });
    await group.getByText('api', { exact: true }).click();
    await expect.poll(() => sim.patches.at(-1)?.values).toEqual({ tags: ['ui', 'api'] });
    await page.keyboard.press('Escape');
    await expect(group).toHaveCount(0);
    await expect(aside.getByRole('button', { name: /Modifier Étiquettes/ })).toBeFocused();

    // personne : la liste des membres du projet
    await aside.getByRole('button', { name: /Modifier Responsable/ }).click();
    await page.getByRole('option', { name: 'Chloé R.' }).click();
    await expect.poll(() => sim.patches.at(-1)?.values).toEqual({ owner: 'u-2' });
    await expect(aside.getByRole('button', { name: /^Chloé R\./ })).toBeVisible();

    // règle de visibilité : « Motif » disparaît quand la priorité n'est plus « Haute », et l'annonce le dit
    await expect(aside.getByText('Motif', { exact: true })).toBeVisible();
    await aside.getByRole('button', { name: /Modifier Priorité/ }).click();
    await page.getByRole('option', { name: 'Basse' }).click();
    await expect(aside.getByText('Motif', { exact: true })).toHaveCount(0);
    await expect(page.locator('.ath-ticket__visibility')).toHaveText(
      'Le champ « Motif » n’est plus affiché.',
    );

    // texte riche : l'éditeur Markdown, sa barre d'outils, Ctrl Entrée enregistre
    await page.getByRole('button', { name: 'Modifier Description' }).click();
    await expect(page.getByRole('toolbar', { name: 'Mise en forme' })).toBeVisible();
    const area = page.getByRole('textbox', { name: 'Description' });
    await expect(area).toBeFocused();
    await area.press('End');
    await area.pressSequentially(' Ajout.');
    await page.getByRole('button', { name: 'Aperçu' }).click();
    expect(sim.patches.some((p) => 'description' in p.values)).toBe(false);
    await page.getByRole('button', { name: 'Aperçu' }).click();
    await area.click();
    await area.press('Control+Enter');
    await expect
      .poll(() => sim.patches.at(-1)?.values)
      .toEqual({ description: 'Le logiciel **doit** reprendre en moins de 2 s. Ajout.' });
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('conflit : la saisie est gardée, « Appliquer ma saisie » l’envoie sur la version du serveur', async ({
    page,
  }) => {
    await stubApi(page);
    const sim = await stubTicket(page);
    sim.conflict = true;
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await page.getByRole('button', { name: 'Délai de reprise après reset watchdog' }).click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await input.fill('Ma saisie');
    await input.press('Enter');
    const alert = page
      .getByRole('alert')
      .filter({ hasText: 'Ce ticket a changé pendant que vous le modifiiez' });
    await expect(alert).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ma saisie');
    await alert.getByRole('button', { name: 'Appliquer ma saisie' }).click();
    await expect(alert).toBeHidden();
    expect(sim.patches.map((p) => p.version)).toEqual([4, 5]);
    expect(sim.patches[1]!.values).toEqual({ title: 'Ma saisie' });
  });

  test('tiroir : même fiche, titre de niveau 2 ; une transition met le statut à jour', async ({
    page,
  }) => {
    await stubApi(page);
    await stubTicket(page);
    await page.goto(`${BASE}projets?ticket=${KEY}`);
    const drawer = page.getByRole('complementary', { name: `Détail de ${KEY}` });
    await expect(
      drawer.getByRole('heading', { level: 2, name: 'Délai de reprise après reset watchdog' }),
    ).toBeVisible();
    await drawer.getByRole('button', { name: /^Valider/ }).click();
    await expect(drawer.getByText('Validée', { exact: true })).toBeVisible();
    await expect(drawer.getByRole('button', { name: /^Valider/ })).toHaveCount(0);
  });

  test('L85 : « @ » propose les personnes qui lisent le ticket (…/mentionable?q=), pas tous les membres ; la mention publiée est nommée', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const csp = await watchCsp(page);
    const unexpected = await stubApi(page);
    const sim = await stubTicket(page);
    // Chloé est membre du projet mais ne lit pas ce ticket ; Rémi le lit sans être membre
    const queries: string[] = [];
    await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/mentionable\?/, (route) => {
      const q = (new URL(route.request().url()).searchParams.get('q') ?? '').toLowerCase();
      queries.push(q);
      return json(
        route,
        [
          { username: 'laurent', displayName: 'Laurent C.' },
          { username: 'remi', displayName: 'Rémi D.' },
        ].filter((p) => p.username.startsWith(q)),
      );
    });
    await page.goto(`${BASE}p/SAT1/a/${KEY}?onglet=discussion`);
    await expectStart(page);
    const composer = page.getByRole('textbox', { name: 'Votre commentaire' });
    await composer.click();
    await composer.pressSequentially('Pour @');
    const list = page.getByRole('listbox', { name: 'Personnes à mentionner' });
    await expect(list.getByRole('option')).toHaveCount(2);
    await expect(list.getByText('Rémi D.')).toBeVisible();
    await expect(list.getByText('Chloé R.')).toHaveCount(0);
    await atStep(page, 'fiche-mentions');
    await composer.pressSequentially('r');
    await expect(list.getByRole('option')).toHaveCount(1);
    await composer.press('Enter');
    await expect(composer).toHaveValue('Pour @remi ');
    await expect.poll(() => queries.at(-1)).toBe('r');
    expect(queries[0]).toBe('');
    await page.getByRole('button', { name: 'Publier' }).click();
    await expect.poll(() => sim.discussionCalls).toContain('POST comments');
    await expect(page.getByRole('list', { name: 'Commentaires du ticket' })).toContainText(
      '@Rémi D.',
    );
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(errors).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('L78 : bloc Sprint (changer de sprint : retrait puis ajout) et « Ajouter une citation » (document, recherche, POST)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const csp = await watchCsp(page);
    const unexpected = await stubApi(page);
    await stubTicket(page);
    const writes: string[] = [];
    let sprint: unknown = { id: 'sp1', name: 'Sprint 12', state: 'active' };
    await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/sprint$/, (route) =>
      json(route, { sprint }),
    );
    await page.route(/\/v1\/projects\/SAT1\/sprints$/, (route) =>
      json(route, [
        { id: 'sp1', name: 'Sprint 12', state: 'active' },
        { id: 'sp2', name: 'Sprint 13', state: 'planned' },
      ]),
    );
    await page.route(/\/v1\/projects\/SAT1\/sprints\/[^/]+\/items(\/[^/]+)?$/, (route) => {
      const request = route.request();
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
      if (request.method() === 'POST') sprint = { id: 'sp2', name: 'Sprint 13', state: 'planned' };
      return route.fulfill({ status: 204 });
    });
    await page.route(/\/v1\/projects\/SAT1\/docs$/, (route) =>
      json(route, [{ id: 'urd.sdoc', source: 'urd', path: 'urd.sdoc', title: 'Besoins' }]),
    );
    await page.route(/\/v1\/projects\/SAT1\/docs\/search\?/, (route) =>
      json(route, [
        { uid: 'REQ-532', docId: 'urd.sdoc', type: 'REQUIREMENT', title: 'Resets', match: 'uid' },
      ]),
    );
    const citations: unknown[] = [];
    await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/doc-links$/, (route) => {
      if (route.request().method() === 'POST') {
        citations.push(route.request().postDataJSON());
        return route.fulfill({ status: 204 });
      }
      return json(route, []);
    });
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    // bloc Sprint : le sprint du ticket, lien vers sa page ; l'administrateur le change de sprint
    const block = page.getByRole('region', { name: 'Sprint' });
    await expect(block.getByRole('link', { name: 'Ouvrir le sprint Sprint 12' })).toHaveAttribute(
      'href',
      '/p/SAT1/sprints/sp1',
    );
    await block.getByRole('button', { name: 'Changer de sprint' }).click();
    const move = page.getByRole('dialog', { name: `Changer ${KEY} de sprint` });
    await move.getByRole('button', { name: /Sprint/ }).click();
    await page.getByRole('option', { name: 'Sprint 13 (planifié)' }).click();
    await expect(move.getByRole('status')).toHaveText(
      `${KEY} quitte le sprint « Sprint 12 » et rejoint « Sprint 13 ».`,
    );
    await atStep(page, 'fiche-changer-de-sprint');
    expect(writes).toEqual([]);
    await move.getByRole('button', { name: 'Valider' }).click();
    await expect(block.getByRole('link', { name: 'Ouvrir le sprint Sprint 13' })).toBeVisible();
    expect(writes).toEqual([
      `DELETE /v1/projects/SAT1/sprints/sp1/items/${KEY}`,
      'POST /v1/projects/SAT1/sprints/sp2/items',
    ]);
    // onglet Liens : « Ajouter une citation »
    const section = page.getByRole('region', { name: 'Citations de documents du ticket' });
    await section.getByRole('button', { name: 'Ajouter une citation' }).click();
    const dialog = page.getByRole('dialog', { name: `Ajouter une citation à ${KEY}` });
    await expect(dialog.getByRole('button', { name: /Document/ })).toContainText('Besoins');
    await dialog.getByRole('textbox', { name: 'UID ou texte' }).fill('REQ-532');
    await dialog.getByRole('button', { name: 'Chercher' }).click();
    await dialog.getByRole('radio', { name: /REQ-532/ }).check({ force: true });
    await expect(dialog.getByRole('status')).toHaveText(
      `${KEY} citera REQ-532 « Resets » du document « Besoins ».`,
    );
    await atStep(page, 'fiche-ajouter-citation');
    await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect.poll(() => citations).toEqual([{ source: 'urd', uid: 'REQ-532' }]);
    await expect(dialog).toBeHidden();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('à 390 px : pas de défilement horizontal, la colonne des champs passe sous le contenu', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await stubApi(page);
    await stubTicket(page);
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Délai de reprise après reset watchdog' }),
    ).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const content = await page
      .getByRole('heading', { level: 2, name: 'Description' })
      .boundingBox();
    const info = await page
      .getByRole('complementary', { name: 'Informations du ticket' })
      .boundingBox();
    expect(info!.y).toBeGreaterThan(content!.y);
  });
});

/** Un ticket neuf dans le tracker `BUG` de la base de développement (créé par l'API, avec le jeton CSRF de la session). */
async function createBug(page: Page, title: string): Promise<string> {
  const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
  const response = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
    data: { values: { title, severity: 'mineure' } },
    headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
  });
  expect(response.ok(), `création : ${response.status()}`).toBe(true);
  return ((await response.json()) as { key: string }).key;
}

/** Connexion du propriétaire de la base de test (hors RLS) : sert seulement à avancer l'échéance d'un verrou, sans attendre cinq minutes. */
async function ownerQuery(sql: string, params: unknown[]): Promise<void> {
  const require = createRequire(join(process.cwd(), '../apps/api/package.json'));
  const { Client } = require('pg') as typeof import('pg');
  const password = /^POSTGRES_PASSWORD=(.+)$/m
    .exec(readFileSync('../deploy/dev/.env', 'utf8'))![1]!
    .trim();
  const client = new Client({
    connectionString: `postgres://athena:${encodeURIComponent(password)}@127.0.0.1:5432/athena_e2e`,
  });
  await client.connect();
  try {
    await client.query(sql, params);
  } finally {
    await client.end();
  }
}

async function readBug(
  page: Page,
  key: string,
): Promise<{ status: string; version: number; values: Record<string, unknown> }> {
  return (await (await page.request.get(`/v1/projects/ARI/artifacts/${key}`)).json()) as {
    status: string;
    version: number;
    values: Record<string, unknown>;
  };
}

test.describe('fiche ticket : API réelle', () => {
  test.skip(STUB, 'Mode stub : la fiche réelle demande l’API, la base et Keycloak.');

  test('verrou d’édition, deux sessions réelles : prise, lecture seule, refus 423, libération, expiration, reprise forcée, perte', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const editor = await browser.newPage(); // admin.dev : prend le verrou
    const reader = await browser.newPage(); // pm.dev : chef du projet, lit puis reprend la main
    const TITLE = 'Fiche : verrou d’édition';
    // pm.dev devient chef du projet ARI le temps du test : son état de départ (absent, ou membre avec un autre rôle) est rétabli à la fin,
    // et rien n'est retiré si le test n'a rien ajouté.
    let pmRestore: { id: string; before: { role: string } | null } | null = null;
    /** Écriture de la session, avec son jeton CSRF (comme le fait la fiche) : renvoie le statut et le corps. */
    const write = async (
      page: Page,
      method: 'PATCH' | 'POST' | 'PUT',
      path: string,
      data: unknown,
    ) => {
      const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
      const response = await page.request.fetch(path, {
        method,
        data,
        headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
      });
      return {
        status: response.status(),
        body: (await response.json().catch(() => ({}))) as Record<string, any>,
      };
    };
    const lockOf = async (page: Page, key: string) =>
      (
        (await (await page.request.get(`/v1/projects/ARI/artifacts/${key}/lock`)).json()) as {
          lock: { mine: boolean; holderName: string } | null;
        }
      ).lock;
    const titleButton = (page: Page) => page.getByRole('button', { name: TITLE });
    const banner = (page: Page) =>
      page.getByText(/En cours de modification par .+ depuis \d\d:\d\d\./);
    try {
      await login(editor, `${BASE}`, 'admin.dev', 'dev-only-admin');
      const key = await createBug(editor, TITLE);
      const path = `/v1/projects/ARI/artifacts/${key}`;
      await login(reader, `${BASE}`, 'pm.dev', 'dev-only-pm');
      await reader.request.get('/v1/projects'); // le compte est connu de l'API (premier appel) avant d'être ajouté au projet
      const pmId = (
        (await (await reader.request.get('/auth/session')).json()) as { user: { id: string } }
      ).user.id;
      const members = (await (await editor.request.get('/v1/projects/ARI/members')).json()) as {
        subject: string;
        role: string;
      }[];
      const already = members.find((m) => m.subject === pmId);
      pmRestore = { id: pmId, before: already ? { role: already.role } : null };
      expect(
        (await write(editor, 'PUT', `/v1/projects/ARI/members/${pmId}`, { role: 'manager' }))
          .status,
      ).toBeLessThan(300);

      await test.step('prise : ouvrir un champ prend le verrou, sans rien enregistrer', async () => {
        await editor.goto(`${BASE}p/ARI/a/${key}`);
        await expectStart(editor);
        await titleButton(editor).click();
        await expect.poll(async () => (await lockOf(editor, key))?.mine).toBe(true);
        expect((await readBug(editor, key)).version).toBe(1);
      });

      await test.step('lecture seule : l’autre session voit qui tient le ticket et depuis quand, et ne peut rien modifier', async () => {
        await reader.goto(`${BASE}p/ARI/a/${key}`);
        await expectStart(reader);
        await expect(banner(reader)).toBeVisible();
        await expect(titleButton(reader)).toHaveCount(0);
        await expect(reader.getByRole('button', { name: /^Terminer/ })).toBeDisabled();
      });

      await test.step('refus : une écriture de la 2e session (PATCH par l’API, transition) reçoit 423 qui nomme le titulaire', async () => {
        const patch = await write(reader, 'PATCH', path, {
          values: { title: 'Écrasé' },
          version: 1,
        });
        expect(patch.status).toBe(423);
        expect(patch.body).toMatchObject({
          error: 'locked',
          lock: { key, holderName: expect.any(String) },
        });
        const transition = await write(reader, 'POST', `${path}/transitions`, {
          name: 'Terminer',
          version: 1,
        });
        expect(transition.status).toBe(423);
        const after = await readBug(reader, key);
        expect([after.version, after.values['title'], after.status]).toEqual([1, TITLE, 'open']);
      });

      await test.step('libération en direct : la 1re session ferme la fiche, la 2e se déverrouille sans recharger', async () => {
        await editor.getByRole('textbox', { name: 'Titre' }).press('Escape');
        // annuler sans rien modifier rend le verrou après un court délai (LOCK_RELEASE_DELAY_MS, D-40)
        await expect.poll(async () => await lockOf(editor, key), { timeout: 15_000 }).toBeNull();
        await expect(banner(reader)).toHaveCount(0, { timeout: 20_000 });
        await expect(titleButton(reader)).toBeVisible();
      });

      await test.step('expiration : l’échéance passe, la fiche de l’autre session se libère ; si elle prend la main ensuite, la session qui éditait est prévenue et garde sa saisie', async () => {
        await titleButton(editor).click();
        await editor.getByRole('textbox', { name: 'Titre' }).fill('Brouillon avant expiration');
        // le serveur tient le verrou avant qu'on l'antidate (sinon l'échéance antidatée porterait sur une ligne qui n'existe pas encore)
        await expect
          .poll(async () => (await lockOf(editor, key))?.mine, { timeout: 15_000 })
          .toBe(true);
        await expect(banner(reader)).toBeVisible({ timeout: 20_000 });
        await ownerQuery(
          "update artifact_lock set expires_at = now() - interval '1 second' where artifact_id = (select id from artifact where key = $1)",
          [key],
        );
        // l'API dit d'abord que le verrou est libre ; la fiche suit par l'événement `expired` (ou, au plus tard, par sa relecture de 30 s)
        await expect.poll(async () => await lockOf(reader, key), { timeout: 15_000 }).toBeNull();
        await expect(banner(reader)).toHaveCount(0, { timeout: 40_000 });
        await expect(titleButton(reader)).toBeVisible();
        // l'autre personne prend la main pendant que la première éditait encore (verrou échu) : alerte de perte et saisie rendue
        await titleButton(reader).click();
        await expect
          .poll(async () => (await lockOf(reader, key))?.mine, { timeout: 15_000 })
          .toBe(true);
        await expect(editor.getByText(/a repris la main sur ce ticket/)).toBeVisible({
          timeout: 20_000,
        });
        await expect(
          editor.getByRole('textbox', { name: /Votre saisie dans « Titre »/ }),
        ).toHaveValue('Brouillon avant expiration');
        // l'autre session rend la main ; la première referme l'alerte et le message de saisie pour que l'étape suivante parte d'un écran propre
        await reader.getByRole('textbox', { name: 'Titre' }).press('Escape');
        await expect.poll(async () => await lockOf(reader, key), { timeout: 15_000 }).toBeNull();
        // l'alerte de perte remplace la bannière « En cours de modification » : on la ferme, puis on attend que la bannière parte
        await editor.getByRole('button', { name: 'Compris' }).click();
        await expect(banner(editor)).toHaveCount(0, { timeout: 40_000 });
        await editor
          .getByRole('region', { name: 'Notifications' })
          .getByRole('button', { name: 'Fermer' })
          .first()
          .click();
        await expect(
          editor.getByRole('textbox', { name: /Votre saisie dans « Titre »/ }),
        ).toHaveCount(0);
        await expect(titleButton(editor)).toBeVisible();
      });

      await test.step('reprise forcée : le chef de projet reprend la main, la session dépossédée est prévenue, garde sa saisie et passe en lecture seule', async () => {
        await titleButton(editor).click();
        await editor.getByRole('textbox', { name: 'Titre' }).fill('Saisie à ne pas perdre');
        await expect(banner(reader)).toBeVisible({ timeout: 20_000 });
        await reader.getByRole('button', { name: 'Reprendre la main' }).click();
        await reader
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Reprendre la main' })
          .click();
        await expect(banner(reader)).toHaveCount(0);
        await expect(editor.getByText(/a repris la main sur ce ticket/)).toBeVisible({
          timeout: 20_000,
        });
        await expect(
          editor.getByRole('textbox', { name: /Votre saisie dans « Titre »/ }),
        ).toHaveValue('Saisie à ne pas perdre');
        // la fiche dépossédée est en lecture seule : plus de champ modifiable, transition grisée
        await expect(titleButton(editor)).toHaveCount(0);
        await expect(editor.getByRole('button', { name: /^Terminer/ })).toBeDisabled();
        expect((await readBug(editor, key)).values['title']).toBe(TITLE); // rien d'enregistré
        expect((await lockOf(reader, key))?.mine).toBe(true);
      });
    } finally {
      if (pmRestore) {
        const session = (await (await editor.request.get('/auth/session')).json()) as {
          csrf: string;
        };
        const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
        const url = `/v1/projects/ARI/members/${pmRestore.id}`;
        if (pmRestore.before === null)
          await editor.request.delete(url, { headers }).catch(() => undefined);
        else
          await editor.request
            .put(url, { data: { role: pmRestore.before.role }, headers })
            .catch(() => undefined);
      }
      await editor.close();
      await reader.close();
    }
  });

  test('une modification est relue par l’API ; un choix, une transition et le titre passent par le serveur', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    await login(page, `${BASE}`);
    const key = await createBug(page, 'Fiche : modification en place');
    await page.goto(`${BASE}p/ARI/a/${key}`);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fiche : modification en place' }),
    ).toBeVisible();
    await expect(page.getByText(/Bugs · version 1/)).toBeVisible();

    // titre
    await page.getByRole('button', { name: 'Fiche : modification en place' }).click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await input.fill('Fiche : titre révisé');
    await input.press('Enter');
    await expect(page.locator('.ath-ticket__save')).toHaveText(/^Enregistré à/);
    await expect
      .poll(async () => (await readBug(page, key)).values['title'])
      .toBe('Fiche : titre révisé');

    // choix
    await page.getByRole('button', { name: /Sévérité/ }).click();
    await page.getByRole('option', { name: 'majeure' }).click();
    await expect.poll(async () => (await readBug(page, key)).values['severity']).toBe('majeure');
    expect((await readBug(page, key)).version).toBe(3);

    // transition : une seule offerte depuis « Ouvert », le statut change côté serveur
    const group = page.getByRole('group', { name: 'Transitions' });
    await expect(group.getByRole('button')).toHaveCount(1);
    await group.getByRole('button', { name: /^Terminer/ }).click();
    await expect(page.locator('.ath-pill', { hasText: 'Fini' })).toBeVisible();
    await expect.poll(async () => (await readBug(page, key)).status).toBe('done');
    await expect(page.getByRole('group', { name: 'Transitions' })).toHaveCount(0);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
  });

  test('conflit réel : une autre personne enregistre entre-temps, la saisie est gardée puis appliquée sur sa version', async ({
    page,
  }) => {
    await login(page, `${BASE}`);
    const key = await createBug(page, 'Fiche : conflit');
    await page.goto(`${BASE}p/ARI/a/${key}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Fiche : conflit' })).toBeVisible();
    // « l'autre personne » : même compte, par l'API, avec la version lue par la page (1)
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const other = await page.request.patch(`/v1/projects/ARI/artifacts/${key}`, {
      data: { values: { severity: 'bloquante' }, version: 1 },
      headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
    });
    expect(other.ok()).toBe(true);
    await page.getByRole('button', { name: 'Fiche : conflit' }).click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await input.fill('Fiche : ma saisie');
    await input.press('Enter');
    const alert = page
      .getByRole('alert')
      .filter({ hasText: 'Ce ticket a changé pendant que vous le modifiiez' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('version 2');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fiche : ma saisie');
    await alert.getByRole('button', { name: 'Appliquer ma saisie' }).click();
    await expect(alert).toBeHidden();
    // le message de conflit se ferme dès que la saisie est reprise : l'envoi sur la version du serveur part juste après
    await expect
      .poll(async () => (await readBug(page, key)).values['title'])
      .toBe('Fiche : ma saisie');
    const after = await readBug(page, key);
    expect(after.values['title']).toBe('Fiche : ma saisie');
    expect(after.values['severity']).toBe('bloquante'); // la modification de l'autre personne est gardée
    expect(after.version).toBe(3);
  });

  test('Lier : type et ticket cible, le lien est écrit par l’API, la fenêtre le dit', async ({
    page,
  }) => {
    await login(page, `${BASE}`);
    const from = await createBug(page, 'Fiche : source du lien');
    const to = await createBug(page, 'Fiche : cible du lien');
    await page.goto(`${BASE}p/ARI/a/${from}`);
    await page.getByRole('button', { name: /^Lier/ }).click();
    const dialog = page.getByRole('dialog', { name: `Ajouter un lien depuis ${from}` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Ticket à lier' }).fill(to);
    await expect(dialog.getByRole('status')).toContainText(to);
    await dialog.getByRole('button', { name: 'Ajouter le lien' }).click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(async () => {
        const links = (await (
          await page.request.get(`/v1/projects/ARI/artifacts/${from}/links`)
        ).json()) as unknown[];
        return JSON.stringify(links).includes(to);
      })
      .toBe(true);
  });

  test('onglet Liens : le lien est lu, un lien suspect s’acquitte, un lien se retire avec confirmation ; l’onglet Tests dit qu’aucun test n’est lié', async ({
    page,
  }) => {
    await login(page, `${BASE}`);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const from = await createBug(page, 'Fiche : liens, origine');
    const to = await createBug(page, 'Fiche : liens, cible');
    const made = await page.request.post(`/v1/projects/ARI/artifacts/${from}/links`, {
      data: { to, type: 'blocks' },
      headers,
    });
    expect(made.ok(), `lien : ${made.status()}`).toBe(true);
    const linksOf = async () =>
      (await (await page.request.get(`/v1/projects/ARI/artifacts/${from}/links`)).json()) as {
        id: string;
        suspect: boolean;
      }[];
    const linkId = (await linksOf())[0]!.id;
    await ownerQuery('update artifact_link set suspect = true where id = $1', [linkId]);

    await page.goto(`${BASE}p/ARI/a/${from}`);
    await expectStart(page);
    const list = page.getByRole('list', { name: 'Liens du ticket' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText(to);
    await expect(list).toContainText('Fiche : liens, cible');
    await expect(list).toContainText('Suspect');
    await expect(page.getByRole('tab', { name: /^Liens/ })).toContainText('1');
    // acquitter : l'API n'a plus de lien suspect
    await list.getByRole('button', { name: `Acquitter le lien suspect vers ${to}` }).click();
    await expect.poll(async () => (await linksOf())[0]!.suspect).toBe(false);
    await expect(list.getByText('Suspect')).toHaveCount(0);
    // retirer, avec confirmation
    await list.getByRole('button', { name: new RegExp(`^Retirer le lien .* vers ${to}`) }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer le lien' }).click();
    await expect.poll(async () => (await linksOf()).length).toBe(0);
    await expect(page.getByText('Ce ticket n’a aucun lien.')).toBeVisible();
    // un tracker de bugs n'est pas un tracker de tests
    await page.getByRole('tab', { name: /^Tests/ }).click();
    await expect(page).toHaveURL(/onglet=tests/);
    await expect(page.getByText(/Aucun cas de test n’est lié à ce ticket/)).toBeVisible();
  });

  test('L85 : « @ » propose les personnes qui lisent le ticket, telles que …/mentionable les renvoie', async ({
    page,
  }) => {
    await login(page, BASE);
    const key = await createBug(page, 'Fiche : mentions L85');
    const answer = await page.request.get(`/v1/projects/ARI/artifacts/${key}/mentionable?q=`);
    expect(answer.status()).toBe(200);
    const readers = (await answer.json()) as { username: string; displayName: string }[];
    expect(Array.isArray(readers)).toBe(true);
    await page.goto(`${BASE}p/ARI/a/${key}?onglet=discussion`);
    await expectStart(page);
    const composer = page.getByRole('textbox', { name: 'Votre commentaire' });
    await composer.click();
    await composer.pressSequentially('@');
    if (readers.length > 0)
      await expect(
        page.getByRole('listbox', { name: 'Personnes à mentionner' }).getByRole('option'),
      ).toHaveCount(readers.length);
  });

  test('onglet Discussion (L27) : commentaire publié par la fiche et relu par l’API, pièce jointe envoyée puis supprimée, mention et citation rendues', async ({
    page,
  }) => {
    await login(page, `${BASE}`);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const key = await createBug(page, 'Fiche : discussion');
    const base = `/v1/projects/ARI/artifacts/${key}`;
    // le compte connecté devient membre du projet (sinon la liste des membres est vide et aucune mention n'est reconnue)
    const me = (
      (await (await page.request.get('/auth/session')).json()) as { user: { id: string } }
    ).user.id;
    const joined = await page.request.put(`/v1/projects/ARI/members/${me}`, {
      data: { role: 'manager' },
      headers,
    });
    expect(joined.ok(), `membre : ${joined.status()}`).toBe(true);
    // un membre du projet, pour la mention rendue en puce
    const members = (await (await page.request.get('/v1/projects/ARI/members')).json()) as {
      subject: string;
      username: string;
      displayName: string;
    }[];
    const member = members.find((m) => m.subject === me) ?? members[0]!;
    expect(member).toBeTruthy();
    // un commentaire posé par l’API, avec une mention et du Markdown
    const seeded = await page.request.post(`${base}/comments`, {
      data: { body: `Vu @${member.username}, voir **la clé** de ce ticket` },
      headers,
    });
    expect(seeded.ok(), `commentaire : ${seeded.status()}`).toBe(true);
    // une pièce jointe posée par l’API (envoi binaire brut)
    const file = await page.request.post(`${base}/attachments?name=notes.md`, {
      headers: {
        ...headers,
        'Content-Type': 'application/octet-stream',
        'X-File-Type': 'text/markdown',
      },
      data: 'Contenu **en gras** de la note',
    });
    expect(file.ok(), `pièce jointe : ${file.status()}`).toBe(true);
    const attachmentId = ((await file.json()) as { id: string }).id;
    const commentsOf = async () =>
      (await (await page.request.get(`${base}/comments`)).json()) as { id: string; body: string }[];
    const attachmentsOf = async () =>
      (await (await page.request.get(`${base}/attachments`)).json()) as {
        id: string;
        name: string;
      }[];

    await page.goto(`${BASE}p/ARI/a/${key}?onglet=discussion`);
    await expectStart(page);
    // l’onglet est ouvert par l’adresse et porte le nombre de commentaires
    await expect(page.getByRole('tab', { name: /^Discussion/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('tab', { name: /^Discussion/ })).toContainText('1');
    const comments = page.getByRole('list', { name: 'Commentaires du ticket' });
    await expect(comments.getByRole('listitem')).toHaveCount(1);
    // la mention est reconnue (membre du projet), le gras est rendu
    await expect(comments).toContainText(`@${member.displayName}`);
    await expect(comments.getByText('la clé', { exact: false })).toBeVisible();
    // la pièce jointe est listée avec le quota, et son aperçu se rend en Markdown
    await expect(page.getByText(/1 \/ 50 pièces jointes · 25 Mo/)).toBeVisible();
    const files = page.getByRole('list', { name: 'Pièces jointes du ticket' });
    await expect(files.getByRole('listitem')).toHaveCount(1);
    await files.getByRole('button', { name: 'Voir l’aperçu de « notes.md »' }).click();
    await expect(files.getByText('en gras', { exact: false })).toBeVisible();
    // publier depuis la fiche : le commentaire est relu par l’API
    const composer = page.getByRole('textbox', { name: 'Votre commentaire' });
    await composer.fill(`Ajout de la fiche, @${member.username}`);
    await page.getByRole('button', { name: 'Publier' }).click();
    await expect.poll(async () => (await commentsOf()).length).toBe(2);
    await expect(comments.getByRole('listitem')).toHaveCount(2);
    expect(
      (await commentsOf()).some((c) => c.body === `Ajout de la fiche, @${member.username}`),
    ).toBe(true);
    // supprimer la pièce jointe avec confirmation : l’API ne la rend plus
    await files.getByRole('button', { name: 'Supprimer la pièce jointe « notes.md »' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
    await expect.poll(async () => (await attachmentsOf()).length).toBe(0);
    await expect(files.getByRole('listitem')).toHaveCount(0);
    expect(attachmentId).toBeTruthy();
  });

  test('onglet Historique (L28) : historique réel du ticket, diff par champ, restauration relue par l’API ; Approbation selon le circuit du tracker', async ({
    page,
  }) => {
    await login(page, `${BASE}`);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const key = await createBug(page, 'Fiche : historique');
    const base = `/v1/projects/ARI/artifacts/${key}`;
    // une modification par l’API : le ticket passe en version 2 avec une révision
    const patched = await page.request.patch(`${base}`, {
      data: { values: { severity: 'majeure' }, version: 1 },
      headers,
    });
    expect(patched.ok(), `modification : ${patched.status()}`).toBe(true);
    await page.goto(`${BASE}p/ARI/a/${key}?onglet=historique`);
    await expectStart(page);
    const histTab = page.getByRole('tab', { name: /^Historique/ });
    await expect(histTab).toHaveAttribute('aria-selected', 'true');
    const list = page.getByRole('list', { name: 'Révisions du ticket' });
    await expect(list.getByRole('listitem')).toHaveCount(2);
    // v2 courante : sa diff par champ (sévérité) s’affiche en − / +
    const items2 = await list.getByRole('listitem').all();
    const v2 = items2[0]!;
    await expect(v2).toContainText('v2');
    await expect(v2).toContainText('mineure');
    await expect(v2).toContainText('majeure');
    // v1 : « Restaurer cette version » restaure la révision 1 (nouvelle révision créée, relue par l’API)
    const v1 = items2[1]!;
    await v1.getByRole('button', { name: 'Restaurer la version 1 du ticket' }).click();
    await expect
      .poll(async () => {
        const history = (await (await page.request.get(`${base}/history`)).json()) as {
          version: number;
          diff: Record<string, { from: unknown; to: unknown }>;
        }[];
        return history[0]?.version;
      })
      .toBe(3);
    const history = (await (await page.request.get(`${base}/history`)).json()) as {
      version: number;
      diff: Record<string, { from: unknown; to: unknown }>;
    }[];
    expect(history[0]!.diff['severity']).toEqual({ from: 'majeure', to: 'mineure' });
    // la fiche affiche la nouvelle révision (flux) et le ticket est relu en version 3
    await expect(list.getByRole('listitem').first()).toContainText('v3');
    await expect.poll(async () => (await readBug(page, key)).version).toBe(3);
    // Approbation : l’onglet n’apparaît que si un circuit est défini sur le tracker (ARI-BUG n’en a pas)
    const approval = (await (await page.request.get(`${base}/approval`)).json()) as {
      configured: boolean;
    };
    if (approval.configured) {
      await expect(page.getByRole('tab', { name: /^Approbation/ })).toBeVisible();
    } else {
      await expect(page.getByRole('tab', { name: /^Approbation/ })).toHaveCount(0);
      // l’adresse ?onglet=approbation retombe sur l’onglet par défaut
      await page.goto(`${BASE}p/ARI/a/${key}?onglet=approbation`);
      await expect(page.getByRole('tab', { name: /^Liens/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    }
  });

  test('types de champ : choix multiple, personne et texte riche sont écrits par l’API, la règle de visibilité suit la valeur', async ({
    page,
  }) => {
    await login(page, `${BASE}`);
    const session = (await (await page.request.get('/auth/session')).json()) as {
      csrf: string;
      user: { id: string };
    };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    // champs ajoutés au tracker de développement par l'API (idempotent : un champ déjà là est refusé, sans conséquence)
    const fields = [
      {
        key: 'labels',
        label: 'Étiquettes',
        type: 'multiselect',
        config: { options: ['ui', 'api', 'docs'] },
      },
      { key: 'owner', label: 'Responsable', type: 'user' },
      { key: 'notes', label: 'Notes', type: 'richtext' },
      {
        key: 'cause',
        label: 'Cause',
        type: 'text',
        config: { visibleWhen: { field: 'severity', in: ['bloquante'] } },
      },
    ];
    for (const field of fields) {
      const added = await page.request.post('/v1/projects/ARI/trackers/BUG/fields', {
        data: field,
        headers,
      });
      expect([200, 201, 409, 422], `ajout de ${field.key} : ${added.status()}`).toContain(
        added.status(),
      );
    }
    const member = await page.request.put(`/v1/projects/ARI/members/${session.user.id}`, {
      data: { role: 'member' },
      headers,
    });
    expect(member.ok(), `membre : ${member.status()}`).toBe(true);
    const people = (await (await page.request.get('/v1/projects/ARI/members')).json()) as {
      subject: string;
      displayName: string;
    }[];
    const me = people.find((p) => p.subject === session.user.id)!;
    expect(me, 'la personne connectée est membre du projet').toBeTruthy();

    const key = await createBug(page, 'Fiche : types de champ');
    await page.goto(`${BASE}p/ARI/a/${key}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fiche : types de champ' }),
    ).toBeVisible();

    // choix multiple
    await page.getByRole('button', { name: /Modifier Étiquettes/ }).click();
    const group = page.getByRole('group', { name: 'Étiquettes' });
    await group.getByText('docs', { exact: true }).click();
    await group.getByText('ui', { exact: true }).click();
    await expect
      .poll(async () => (await readBug(page, key)).values['labels'])
      .toEqual(['ui', 'docs']);
    await page.keyboard.press('Escape');

    // personne : un membre du projet
    await page.getByRole('button', { name: /Modifier Responsable/ }).click();
    await page.getByRole('option', { name: me.displayName, exact: true }).click();
    await expect.poll(async () => (await readBug(page, key)).values['owner']).toBe(session.user.id);
    await expect(
      page.getByRole('button', { name: `${me.displayName}, Modifier Responsable` }),
    ).toBeVisible();

    // texte riche : éditeur Markdown, Ctrl Entrée
    await page.getByRole('button', { name: 'Modifier Notes' }).click();
    const area = page.getByRole('textbox', { name: 'Notes' });
    await area.fill('Une **note** de test');
    await area.press('Control+Enter');
    await expect
      .poll(async () => (await readBug(page, key)).values['notes'])
      .toBe('Une **note** de test');
    await expect(page.getByText('note', { exact: true })).toBeVisible();

    // règle de visibilité : « Cause » n'apparaît que pour une sévérité bloquante (la valeur de départ de ce ticket est « mineure »)
    await expect(page.getByText('Cause', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /Modifier Sévérité/ }).click();
    await page.getByRole('option', { name: 'bloquante' }).click();
    await expect(page.getByText('Cause', { exact: true })).toBeVisible();
    await expect(page.locator('.ath-ticket__visibility')).toHaveText(
      'Le champ « Cause » est maintenant affiché.',
    );
  });

  test('le tiroir porte la même fiche, avec ses transitions', async ({ page }) => {
    await login(page, `${BASE}`);
    const key = await createBug(page, 'Fiche : tiroir');
    await page.goto(`${BASE}projets?ticket=${key}`);
    const drawer = page.getByRole('complementary', { name: `Détail de ${key}` });
    await expect(drawer.getByRole('heading', { level: 2, name: 'Fiche : tiroir' })).toBeVisible();
    await expect(drawer.getByRole('button', { name: /^Terminer/ })).toBeVisible();
  });

  test('compte `finance` seul : l’adresse de la fiche n’est pas ouverte à son rôle, et le dit', async ({
    page,
  }) => {
    await login(page, `${BASE}p/ARI/a/ARI-BUG-0001`, 'finance.dev', 'dev-only-finance');
    await expect(page.getByText('Cet écran n’est pas ouvert à votre compte')).toBeVisible();
    await expect(page.getByRole('button', { name: /Copier la clé/ })).toHaveCount(0);
  });
});
