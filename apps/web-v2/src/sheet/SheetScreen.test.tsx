// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { SheetScreen } from './SheetScreen';
import { sheetResponse } from './sheet-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.fiche;

/** L'API simulée : session avec un niveau de protection, préférences, lectures de la fiche (L52). */
function stubApi(
  options: {
    fail?: 'kpis' | 'meta' | 'notes' | 'lifecycle' | 'template' | 'risks';
    protection?: string | null;
  } = {},
) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          protectionLevel:
            options.protection === null
              ? undefined
              : (options.protection ?? 'Diffusion restreinte'),
          user: {
            id: 'u1',
            username: 'pm.dev',
            name: 'Pierre',
            email: null,
            roles: ['athena-pm', 'athena-team-member'],
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      const sheet = sheetResponse(String(init?.method ?? 'GET'), url, options);
      if (sheet) return sheet;
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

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
}

function mount(entry = '/p/ARI/fiche') {
  return render(
    <SessionProvider>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/p/:p/fiche" element={<SheetScreen />} />
        </Routes>
      </MemoryRouter>
    </SessionProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('fiche projet imprimable (L52) : /p/:p/fiche', () => {
  it('les lectures de la fiche sont faites et les quatre sections rendues, avec le marquage en tête', async () => {
    const calls = stubApi();
    mount();
    // titre et actions de l’écran
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.sheet }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: T.back }).getAttribute('href')).toBe('/p/ARI');
    expect(screen.getByRole('button', { name: T.print })).toBeTruthy();

    // les six lectures de la fiche
    for (const fragment of [
      '/v1/projects/ARI/kpis',
      '/v1/projects/ARI/meta',
      '/v1/projects/ARI/status-notes?limit=1',
      '/v1/projects/ARI/lifecycle',
      '/v1/projects/ARI/template',
      '/v1/projects/ARI/search?',
    ])
      expect(
        calls.some((u) => u.startsWith(fragment)),
        fragment,
      ).toBe(true);

    // le marquage de l’instance est répété en tête de la feuille (imprimé avec ses couleurs)
    const sheet = screen.getByLabelText(T.ariaLabel('ARI'));
    expect(within(sheet).getByText('Diffusion restreinte')).toBeTruthy();

    // santé et état : pastille nommée, état du cycle de vie, chiffres clés, dates, sponsor, chef
    expect(await screen.findByRole('heading', { level: 2, name: T.health })).toBeTruthy();
    expect(screen.getByText(/Santé : À surveiller/)).toBeTruthy();
    expect(screen.getByText(/État : Développement/)).toBeTruthy();
    expect(screen.getByText('37 %')).toBeTruthy();
    expect(screen.getByText(/Sponsor : Bruno/)).toBeTruthy();
    expect(screen.getByText(/Chef de projet : pm\.dev/)).toBeTruthy();

    // météo : la dernière note, ses axes en pastilles nommées, le commentaire et l’auteur
    expect(screen.getByRole('heading', { level: 2, name: T.weather })).toBeTruthy();
    expect(screen.getByText('Périmètre : Attention')).toBeTruthy();
    expect(screen.getByText('CDR en bonne voie.')).toBeTruthy();
    expect(screen.getByText(/écrite par Pierre le/)).toBeTruthy();

    // phases et revues : la phase courante marquée, revue prévue écrite
    const phasesHead = await screen.findByRole('heading', { level: 2, name: T.phases });
    const phases = within(phasesHead.closest('section') as HTMLElement).getByRole('list');
    const current = within(phases).getByText('Conception');
    expect(current.closest('li')?.getAttribute('aria-current')).toBe('step');
    expect(within(phases).getAllByText(/Revue prévue le/).length).toBeGreaterThan(0);

    // risques principaux : les deux ouverts notés, en liens vers leurs fiches (le fermé est écarté)
    expect(screen.getByRole('heading', { level: 2, name: T.risks })).toBeTruthy();
    const rsk3 = screen.getByRole('link', { name: T.riskLink('ARI-RSK-0003') });
    expect(rsk3.getAttribute('href')).toBe('/p/ARI/a/ARI-RSK-0003');
    expect(rsk3.closest('li')?.textContent).toContain(T.riskCriticality(20));
    expect(screen.queryByText('ARI-RSK-0002')).toBeNull();
  });

  it('sans niveau de protection dans la session, aucun bandeau de marquage n’est rendu sur la feuille', async () => {
    stubApi({ protection: null });
    const { container } = mount();
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.sheet }),
    ).toBeTruthy();
    expect(container.querySelector('.ath-sheet__marking')).toBeNull();
  });

  it('une lecture en panne affiche l’état d’erreur avec « Réessayer » dans la section visée', async () => {
    stubApi({ fail: 'template' });
    mount();
    expect(await screen.findByText(T.loadError.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: T.loadError.retry })).toBeTruthy();
    // les autres sections restent lisibles
    expect(screen.getByRole('heading', { level: 2, name: T.health })).toBeTruthy();
  });

  it('le bouton « Imprimer » appelle window.print()', async () => {
    stubApi();
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const user = (await import('@testing-library/user-event')).default.setup();
    mount();
    await user.click(await screen.findByRole('button', { name: T.print }));
    expect(print).toHaveBeenCalledTimes(1);
  });
});
