// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { TrackerSettingsScreen } from './TrackerSettingsScreen';
import {
  TRACKER_ADMINS_RESPONSE,
  TRACKER_DEF_RESPONSE,
  TRACKERS_RESPONSE,
  USERS_RESPONSE,
} from './settings-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const A = fr.settings.tracker.approbation;
const FLOW_URL = '/v1/projects/ARI/trackers/SRS/approval-flow';

const FLOW = {
  enabled: true,
  configured: true,
  steps: [
    {
      id: 'a',
      position: 1,
      name: 'Relecture',
      kind: 'review',
      approvers: [{ subject: 'u2', displayName: 'User Dev' }],
      role: null,
      minApprovals: 1,
    },
    {
      id: 'b',
      position: 2,
      name: 'Qualité',
      kind: 'approval',
      approvers: [],
      role: 'athena-qa',
      minApprovals: 1,
    },
  ],
};

interface Calls {
  writes: { method: string; url: string; body: unknown }[];
}

/** L'API simulée de l'onglet Approbation (L77) : définition du tracker SRS, comptes, circuit (PUT appliqué). */
function stubApprovalApi(roles: string[], flow: unknown = FLOW): Calls {
  const calls: Calls = { writes: [] };
  let current = structuredClone(flow);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'admin.dev',
            name: 'Admin Dev',
            email: null,
            roles,
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/users') return json(200, USERS_RESPONSE);
      if (url === '/v1/projects/ARI/trackers') return json(200, TRACKERS_RESPONSE);
      if (url === '/v1/projects/ARI/trackers/SRS') return json(200, TRACKER_DEF_RESPONSE);
      if (url === '/v1/projects/ARI/trackers/SRS/admins') return json(200, TRACKER_ADMINS_RESPONSE);
      if (url === '/v1/projects/ARI/members') return json(200, []);
      if (url === FLOW_URL) {
        if (method === 'PUT') {
          calls.writes.push({ method, url, body });
          const b = body as { enabled: boolean; steps: Array<Record<string, unknown>> };
          current = {
            enabled: b.enabled,
            configured: true,
            steps: b.steps.map((s, i) => ({
              ...s,
              id: `n${i}`,
              position: i + 1,
              approvers: (s['approvers'] as string[]).map((subject) => ({
                subject,
                displayName:
                  (USERS_RESPONSE as Array<{ subject: string; displayName: string }>).find(
                    (u) => u.subject === subject,
                  )?.displayName ?? subject,
              })),
            })),
          };
        }
        return json(200, current);
      }
      return json(404, { error: 'inconnu', message: url });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});

function shell(roles: string[]): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features: {} },
    readableFeatures: true,
    project: {
      status: 'ready',
      value: {
        project: 'ARI',
        modules: new Set(['overview', 'trackers', 'planning', 'activity', 'members']),
        trackers: [{ key: 'SRS', name: 'Exigences logicielles', category: null }],
      },
    },
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function mount(roles: string[]) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={['/p/ARI/parametres/trackers/SRS?onglet=approbation']}>
          <Routes>
            <Route path="/p/:p/parametres/:s/:tracker" element={<TrackerSettingsScreen />} />
          </Routes>
          <ToastRegion
            queue={toastQueue}
            label={fr.shell.toasts}
            closeLabel={fr.shell.closeToast}
          />
        </MemoryRouter>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

describe('Paramètres du tracker — Approbation (L77)', () => {
  it('un membre d’équipe lit le circuit : état, étapes dans l’ordre, personnes et rôle qualité', async () => {
    stubApprovalApi(['athena-team-member']);
    mount(['athena-team-member']);
    expect(await screen.findByText(A.enabledState)).toBeTruthy();
    expect(screen.getByText(A.stepTitle(1, 'Relecture'))).toBeTruthy();
    expect(screen.getByText(A.designees(['User Dev'], false))).toBeTruthy();
    expect(screen.getByText(A.designees([], true))).toBeTruthy();
    expect(screen.queryByRole('button', { name: A.save })).toBeNull();
  });

  it('l’administrateur réordonne au clavier, ajoute une personne, puis enregistre : aperçu, PUT, toast', async () => {
    const calls = stubApprovalApi(['athena-admin']);
    const user = userEvent.setup();
    mount(['athena-admin']);
    const up = await screen.findByRole('button', { name: A.moveUp(2) });
    expect(screen.getByRole('button', { name: A.moveUp(1) }).hasAttribute('disabled')).toBe(true);
    // « Monter » l'étape 2 : elle passe en tête, le focus la suit (sur « Descendre », « Monter » devenant inactif)
    up.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('status').textContent).toBe(A.position('Qualité → Relecture'));
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe(A.moveDown(1)),
    );
    // la personne « Chef Projet » rejoint l'étape Relecture (désormais l'étape 2), qui exige alors 2 décisions
    const step2 = screen.getByRole('group', { name: A.stepLegend(2, 2) });
    await user.click(within(step2).getByRole('button', { name: new RegExp(A.addPerson) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: 'Chef Projet (pm.dev)',
      }),
    );
    const min = within(step2).getByRole('textbox', { name: A.min });
    await user.clear(min);
    await user.type(min, '2');
    await user.click(screen.getByRole('button', { name: A.save }));
    const dialog = await screen.findByRole('dialog', { name: A.confirmTitle('SRS') });
    expect(within(dialog).getByText(A.impact.steps(2, 2))).toBeTruthy();
    expect(within(dialog).getByText(A.impact.invalidates('SRS'))).toBeTruthy();
    expect(calls.writes).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: A.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        {
          method: 'PUT',
          url: FLOW_URL,
          body: {
            enabled: true,
            steps: [
              {
                name: 'Qualité',
                kind: 'approval',
                approvers: [],
                role: 'athena-qa',
                minApprovals: 1,
              },
              {
                name: 'Relecture',
                kind: 'review',
                approvers: ['u2', 'u3'],
                role: null,
                minApprovals: 2,
              },
            ],
          },
        },
      ]),
    );
    expect(await screen.findByText(A.saved('SRS'))).toBeTruthy();
  });

  it('un tracker sans circuit : une étape vide à compléter ; « Enregistrer » attend une étape valide', async () => {
    stubApprovalApi(['athena-admin'], { enabled: false, configured: false, steps: [] });
    const user = userEvent.setup();
    mount(['athena-admin']);
    expect(await screen.findByText(A.none)).toBeTruthy();
    expect(screen.getByText(A.problems.designee)).toBeTruthy();
    const save = screen.getByRole('button', { name: A.save });
    expect(save.hasAttribute('disabled')).toBe(true);
    const step = screen.getByRole('group', { name: A.stepLegend(1, 1) });
    await user.type(within(step).getByRole('textbox', { name: A.name }), 'Validation');
    await user.click(within(step).getByRole('checkbox', { name: A.qa }));
    expect(screen.getByRole('button', { name: A.save }).hasAttribute('disabled')).toBe(false);
    await user.click(screen.getByRole('button', { name: A.save }));
    const dialog = await screen.findByRole('dialog', { name: A.confirmTitle('SRS') });
    expect(within(dialog).getByText(A.impact.created('SRS', 1))).toBeTruthy();
    expect(within(dialog).getByText(A.impact.enabled)).toBeTruthy();
  });
});
