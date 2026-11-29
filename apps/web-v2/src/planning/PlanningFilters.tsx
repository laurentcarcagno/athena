import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, FilterChip, Select, ToggleButton, type SelectOption } from '@athena/ui-v2';
import { useProjectManager } from '@athena/web-core';
import { useT } from '../i18n';
import { useSession } from '../session/session';
import { withBaseline } from './gantt-model';
import {
  filterStateOf,
  filteringOf,
  PLANNING_FILTRES,
  withFiltre,
  withMoi,
  withQ,
  type PlanningFiltre,
} from './planning-model';
import { BaselineDialog } from './BaselineDialog';

/**
 * La barre de filtres du planning, partagée par les vues Gantt, Board et Liste (`/p/:p/planning?vue=…`, L46) : recherche
 * (`?q=`), critère (`?filtre=retard|critique|jalons`) et « Mes tickets » (`?moi=1`). Tout est dans l'adresse, donc gardé
 * en passant d'un onglet à l'autre et au retour arrière. Pour un responsable du projet, le bouton « Figer une baseline »
 * ouvre la modale qui fige le planning calculé (`POST …/baselines`) ; la baseline créée est comparée (`?baseline=<nom>`).
 */
export function PlanningFilters({ project }: { project: string }) {
  const t = useT();
  const F = t.planning.filters;
  const navigate = useNavigate();
  const { search } = useLocation();
  const session = useSession();
  const canManage = useProjectManager(
    project,
    session.state.status === 'ready' ? session.state.session : undefined,
  );
  const filter = filterStateOf(search);
  const [freezeOpen, setFreezeOpen] = useState(false);
  const go = (next: string) => navigate({ search: next }, { replace: true });

  const filtreOptions: SelectOption[] = [
    { id: '', label: F.all },
    ...PLANNING_FILTRES.map((id) => ({ id, label: F.filtres[id] })),
  ];
  const chips: { label: string; remove: () => void }[] = [];
  if (filter.q.trim() !== '')
    chips.push({ label: F.chipText(filter.q.trim()), remove: () => go(withQ(search, null)) });
  if (filter.filtre !== null)
    chips.push({
      label: F.filtres[filter.filtre],
      remove: () => go(withFiltre(search, null)),
    });
  if (filter.moi) chips.push({ label: F.chipMine, remove: () => go(withMoi(search, false)) });

  return (
    <div className="ath-planning__filters" role="search" aria-label={F.label}>
      {chips.length > 0 ? (
        <div className="ath-planning__chips">
          {chips.map((chip) => (
            <FilterChip
              key={chip.label}
              label={chip.label}
              onRemove={chip.remove}
              removeLabel={F.remove(chip.label)}
            />
          ))}
        </div>
      ) : null}
      <input
        className="ath-planning__search"
        type="search"
        aria-label={F.search}
        placeholder={F.searchPlaceholder}
        value={filter.q}
        onChange={(event) => go(withQ(search, event.target.value || null))}
      />
      <Select
        label={F.show}
        hideLabel
        className="ath-planning__select"
        options={filtreOptions}
        value={filter.filtre ?? ''}
        onChange={(id) => go(withFiltre(search, id === '' ? null : (id as PlanningFiltre)))}
      />
      <ToggleButton
        size="sm"
        isSelected={filter.moi}
        onChange={(on) => go(withMoi(search, on))}
        aria-label={F.mine}
      >
        {F.mine}
      </ToggleButton>
      {filteringOf(filter) ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={() => go(withMoi(withFiltre(withQ(search, null), null), false))}
        >
          {F.reset}
        </Button>
      ) : null}
      {canManage ? (
        <div className="ath-planning__tools">
          <Button variant="secondary" size="sm" onPress={() => setFreezeOpen(true)}>
            {F.freeze}
          </Button>
        </div>
      ) : null}
      <BaselineDialog
        project={project}
        open={freezeOpen}
        onClose={() => setFreezeOpen(false)}
        onCreated={(name) => go(withBaseline(search, name))}
      />
    </div>
  );
}
