// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fr } from '../i18n/fr';
import { CreateDialog } from './CreateDialog';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const C = fr.create;

const DEF = {
  key: 'SRS',
  name: 'Exigences logicielles',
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
  statuses: [{ id: 's1', key: 'open', name: 'Ouvert', category: 'todo' }],
  transitions: [],
};

function stubApi() {
  const posts: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (/^\/v1\/projects\/ARI\/trackers$/.test(url))
        return json(200, [{ key: 'SRS', name: 'Exigences logicielles' }]);
      if (/^\/v1\/projects\/ARI\/trackers\/SRS$/.test(url)) return json(200, DEF);
      if (/^\/v1\/projects\/ARI\/members$/.test(url)) return json(200, []);
      if (/^\/v1\/projects\/ARI\/trackers\/SRS\/artifacts$/.test(url) && method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init?.body)) });
        return json(200, {
          id: 'a1',
          key: 'ARI-SRS-0101',
          trackerKey: 'SRS',
          status: 'open',
          version: 1,
          values: {},
        });
      }
      return json(404, { error: 'inconnu' });
    }),
  );
  return posts;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('création contextuelle (L30)', () => {
  it('cible tracker déduite de l’adresse : le tracker est pré-choisi, le formulaire vient de sa définition, le POST crée', async () => {
    const posts = stubApi();
    const created: { key: string; project: string; tracker: string }[] = [];
    const user = userEvent.setup();
    render(
      <CreateDialog
        isOpen
        onOpenChange={() => undefined}
        target={{ scope: 'tracker', project: 'ARI', tracker: 'SRS' }}
        onCreated={(c) => created.push(c)}
      />,
    );
    const dialog = await screen.findByRole('dialog', { name: C.title });
    // le titre est le seul champ essentiel (obligatoire) ; la sévérité attend sous « Plus de champs »
    const title = within(dialog).getByLabelText('Titre');
    expect(screen.queryByLabelText('Sévérité')).toBeNull();
    await user.type(title, 'Nouveau délai de reprise');
    await user.click(within(dialog).getByRole('button', { name: C.submit }));
    await waitFor(() => expect(posts.length).toBe(1));
    expect(posts[0]!.url).toBe('/v1/projects/ARI/trackers/SRS/artifacts');
    expect(posts[0]!.body).toEqual({ values: { title: 'Nouveau délai de reprise' } });
    expect(created).toEqual([{ key: 'ARI-SRS-0101', project: 'ARI', tracker: 'SRS' }]);
  });

  it('portée globale : le projet se choisit, puis le tracker ; un 422 du serveur est dit dans la fenêtre', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url === '/v1/projects')
          return json(200, [
            { key: 'ARI', name: 'Ariane' },
            { key: 'NOVA', name: 'Nova' },
          ]);
        if (/^\/v1\/projects\/ARI\/trackers$/.test(url))
          return json(200, [{ key: 'SRS', name: 'Exigences logicielles' }]);
        if (/^\/v1\/projects\/ARI\/trackers\/SRS$/.test(url)) return json(200, DEF);
        if (/^\/v1\/projects\/ARI\/members$/.test(url)) return json(200, []);
        if (method === 'POST')
          return json(422, { statusCode: 422, message: 'champ requis : title', details: [] });
        return json(404, { error: 'inconnu' });
      }),
    );
    const user = userEvent.setup();
    render(
      <CreateDialog
        isOpen
        onOpenChange={() => undefined}
        target={{ scope: 'global' }}
        onCreated={() => undefined}
      />,
    );
    const dialog = await screen.findByRole('dialog', { name: C.title });
    // le projet se choisit
    await user.click(within(dialog).getByRole('button', { name: new RegExp(C.project) }));
    await user.click(await screen.findByRole('option', { name: /ARI · Ariane/ }));
    // puis le tracker, et le formulaire apparaît
    await user.click(within(dialog).getByRole('button', { name: new RegExp(C.tracker) }));
    await user.click(await screen.findByRole('option', { name: /SRS · Exigences/ }));
    const title = await within(dialog).findByLabelText('Titre');
    await user.type(title, 'Titre');
    await user.click(within(dialog).getByRole('button', { name: C.submit }));
    expect((await screen.findByRole('alert')).textContent).toContain('champ requis');
  });
});
