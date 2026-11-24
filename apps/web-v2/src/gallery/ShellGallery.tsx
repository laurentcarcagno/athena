import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@athena/ui-v2';
import { primaryRole } from '@athena/web-core';
import { useT } from '../i18n';
import type { Pin, ProjectData } from '../shell/rail-model';
import { ROLES, rolesOf, type Role } from '../shell/roles';
import { ShellFrame } from '../shell/Shell';
import { notify } from '../shell/toasts';

/**
 * La coque avec des données d'essai, en développement seulement (`/v2/_coque`) : tout y est « livré », pour voir le rail complet
 * (global, favoris, récents, projet, trackers) comme dans les planches Main et MonTravail. Réglages dans l'adresse :
 * `?role=pm` (admin, pm, pmo, director, manager, qa, finance, team-member), `?ecran=/p/SAT1/board` (page courante du rail),
 * `?marquage=Diffusion restreinte`, `?replie=1`, `?tiroir=1`, `?favoris=0` (sans favoris ni récents : les trackers tiennent à l'écran). Le thème, le mode, la densité et la langue sont ceux de la personne
 * (ou ceux que `review-gallery.mjs` pose avant le chargement).
 */

const PINS: { favorites: Pin[]; recents: Pin[] } = {
  favorites: [
    {
      id: 'f1',
      kind: 'project',
      project: 'SAT1',
      ref: 'SAT1',
      label: 'Logiciel de vol',
      favorite: true,
    },
    {
      id: 'f2',
      kind: 'project',
      project: 'CRY1',
      ref: 'CRY1',
      label: 'Boîtier SDLS',
      favorite: true,
    },
  ],
  recents: [
    {
      id: 'r1',
      kind: 'item',
      project: 'SAT1',
      ref: 'SAT1-REQ-0042',
      label: 'SAT1-REQ-0042',
      favorite: false,
    },
    {
      id: 'r2',
      kind: 'view',
      project: 'SAT1',
      ref: 'SRS:v1',
      label: 'Matrice SRS × tests',
      favorite: false,
    },
  ],
};

const PROJECT: ProjectData = {
  project: 'SAT1',
  modules: new Set([
    'overview',
    'trackers',
    'planning',
    'traceability',
    'documents',
    'activity',
    'members',
  ]),
  trackers: [
    { key: 'SRS', name: 'Exigences logicielles', category: 'engineering' },
    { key: 'ICD', name: 'Interfaces (ICD)', category: 'engineering' },
    { key: 'TSK', name: 'Tâches', category: 'development' },
    { key: 'SPR', name: 'Anomalies (SPR)', category: 'development' },
    { key: 'TC', name: 'Cas de test', category: 'verification' },
    { key: 'RSK', name: 'Risques', category: 'management' },
    { key: 'RID', name: 'RID de revue', category: 'management' },
  ],
};

export default function ShellGallery() {
  const t = useT();
  const [params] = useSearchParams();
  const role = ROLES.find((r) => r === params.get('role')) ?? ('pm' as Role);
  const screen = params.get('ecran') ?? '/';
  const [collapsed, setCollapsed] = useState(params.get('replie') === '1');
  const [drawer, setDrawer] = useState(params.get('tiroir') === '1');
  const roles = useMemo(() => rolesOf([`athena-${role}`, 'athena-team-member']), [role]);
  const input = useMemo(
    () => ({
      roles,
      pathname: screen,
      orgModule: () => true,
      isDelivered: () => true,
      pins: params.get('favoris') === '0' ? { favorites: [], recents: [] } : PINS,
      project: screen.startsWith('/p/') ? PROJECT : null,
      counts: {
        inbox: { value: 5, label: '5 non lus', tone: 'strong' as const },
        work: { value: 12, label: '12 tickets', tone: 'quiet' as const },
      },
    }),
    [roles, screen, params],
  );
  return (
    <ShellFrame
      userName="Laurent"
      roleLabel={primaryRole([`athena-${role}`]).label}
      protection={params.get('marquage') ?? ''}
      rail={input}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      drawer={
        drawer ? (
          <div className="ath-page">
            <p className="ath-page__lead">{t.shell.drawer}</p>
            <Button onPress={() => setDrawer(false)}>{t.shell.closeToast}</Button>
          </div>
        ) : null
      }
    >
      <div className="ath-page">
        <h1 className="ath-page__title">{screen}</h1>
        <div className="ath-page__actions">
          <Button onPress={() => setDrawer(true)}>{t.shell.drawer}</Button>
          <Button onPress={() => notify({ message: t.shell.skeleton.loading })}>
            {t.shell.toasts}
          </Button>
        </div>
      </div>
    </ShellFrame>
  );
}
