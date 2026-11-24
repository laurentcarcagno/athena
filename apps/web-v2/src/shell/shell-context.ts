import { createContext, useContext } from 'react';
import type { FeatureState } from '@athena/web-core';
import type { Loaded } from './data';
import type { ProjectData } from './rail-model';
import type { Role } from './roles';

/** Ce que la coque sait et que les écrans lisent : rôles, interrupteurs de l'organisation, projet courant. */
export interface ShellState {
  roles: ReadonlySet<Role>;
  features: FeatureState;
  /** Faux pour un compte qui ne peut pas lire les interrupteurs (`finance` seul, B-04). */
  readableFeatures: boolean;
  /** Modules et trackers du projet de l'adresse ; `null` hors d'un projet. */
  project: Loaded<ProjectData> | null;
  reloadProject: () => void;
  reloadFeatures: () => void;
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

export const ShellContext = createContext<ShellState | null>(null);

export function useShell(): ShellState {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell doit être appelé sous la coque (Shell).');
  return value;
}
