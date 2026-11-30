import { describe, expect, it } from 'vitest';
import type { FlowDay, Velocity } from '../dashboard/widget-model';
import {
  flowAreaPointsOf,
  flowGeometry,
  flowLayerPointsOf,
  FLOW_DEFAULT_PERIOD,
  FLOW_PERIODS,
  joursOf,
  REPORT_INFOS,
  reportOf,
  velocityBarOf,
  velocityGeometry,
  withJours,
} from './reports-model';

describe('rapports du contrat (L47 à L52)', () => {
  it('les huit rapports de urls.md, sept livrés dont Charge (L52)', () => {
    expect(REPORT_INFOS.map((r) => r.id)).toEqual([
      'avancement',
      'tracabilite',
      'conformite',
      'risques',
      'livraison',
      'activite',
      'charge',
      'finances',
    ]);
    expect(REPORT_INFOS.filter((r) => r.delivered).map((r) => r.id)).toEqual([
      'avancement',
      'tracabilite',
      'conformite',
      'risques',
      'livraison',
      'activite',
      'charge',
    ]);
  });

  it('reportOf : le rapport de `:r`, null si l’adresse n’en porte pas un du contrat', () => {
    expect(reportOf('avancement')?.delivered).toBe(true);
    expect(reportOf('tracabilite')?.delivered).toBe(true);
    expect(reportOf('conformite')?.delivered).toBe(true);
    expect(reportOf('risques')?.delivered).toBe(true);
    expect(reportOf('activite')?.delivered).toBe(true);
    expect(reportOf('livraison')?.delivered).toBe(true);
    expect(reportOf('charge')?.delivered).toBe(true);
    expect(reportOf('finances')?.delivered).toBe(false);
    expect(reportOf('inconnu')).toBeNull();
    expect(reportOf(undefined)).toBeNull();
    expect(reportOf('')).toBeNull();
  });
});

describe('période du flux cumulé (`?jours=`)', () => {
  it('30 jours par défaut, valeurs hors liste ramenées au défaut', () => {
    expect(joursOf('')).toBe(FLOW_DEFAULT_PERIOD);
    expect(joursOf('?jours=7')).toBe(7);
    expect(joursOf('?jours=180')).toBe(180);
    expect(joursOf('?jours=15')).toBe(FLOW_DEFAULT_PERIOD);
    expect(joursOf('?jours=abc')).toBe(FLOW_DEFAULT_PERIOD);
  });

  it('withJours pose le paramètre et conserve les autres ; le défaut le retire', () => {
    expect(withJours('', 30)).toBe('');
    expect(withJours('?vue=x', 7)).toBe('?vue=x&jours=7');
    expect(withJours('?jours=7&q=a', 90)).toBe('?jours=90&q=a');
    expect(withJours('?jours=7', 30)).toBe('');
    expect(FLOW_PERIODS).toContain(FLOW_DEFAULT_PERIOD);
  });
});

describe('géométrie de la vélocité (SVG maison, D-43)', () => {
  const v: Velocity = {
    sprints: [
      { sprint: 'S1', committed: 10, completed: 8 },
      { sprint: 'S2', committed: 0, completed: 0 },
      { sprint: 'S3', committed: 12, completed: 12 },
    ],
    average: 7,
    forecast: 10,
  };

  it('les sprints sans engagé ni réalisé sont écartés des barres', () => {
    const g = velocityGeometry(v);
    expect(g.bars.map((b) => b.sprint)).toEqual(['S1', 'S3']);
    expect(g.max).toBe(12);
  });

  it('velocityBarOf : paire de barres centrée dans le créneau du sprint, hauteur depuis la ligne de base', () => {
    const g = velocityGeometry(v, 600, 240, 28);
    const c = velocityBarOf(g, 0, 'committed');
    const d = velocityBarOf(g, 0, 'completed');
    expect(c.width).toBeGreaterThan(0);
    // engagé à gauche, réalisé à droite, la paire centrée sur le créneau
    expect(d.x).toBeGreaterThan(c.x + c.width);
    expect(c.x + (d.x + d.width - c.x) / 2).toBeCloseTo(g.centerOf(0), 5);
    expect(c.x).toBeGreaterThanOrEqual(g.pad - 1);
    // barre au maximum : hauteur pleine ; barre à zéro : hauteur nulle
    expect(velocityBarOf(g, 1, 'completed').height).toBeCloseTo(240 - 28 * 2, 5);
    const g0 = velocityGeometry(
      { sprints: [{ sprint: 'S', committed: 5, completed: 0 }], average: 0, forecast: 0 },
      600,
      240,
      28,
    );
    expect(velocityBarOf(g0, 0, 'completed').height).toBe(0);
  });
});

describe('géométrie du flux cumulé (SVG maison, D-43)', () => {
  const days: FlowDay[] = [
    { date: '2026-11-27', todo: 5, in_progress: 2, done: 1 },
    { date: '2026-11-28', todo: 4, in_progress: 3, done: 2 },
    { date: '2026-11-29', todo: 3, in_progress: 3, done: 3 },
  ];

  it('le max est le total le plus haut, jamais nul', () => {
    expect(flowGeometry(days).max).toBe(9);
    expect(flowGeometry([{ date: '2026-11-29', todo: 0, in_progress: 0, done: 0 }]).max).toBe(1);
  });

  it('les couches s’empilent : chaque aire contient la couche du dessous, dans l’ordre', () => {
    const g = flowGeometry(days);
    const todo = flowLayerPointsOf(g, 0).split(' ');
    const top = flowLayerPointsOf(g, 2).split(' ');
    // le sommet de la couche haute (terminés inclus) est au-dessus de la couche « à faire » seule
    for (let i = 0; i < days.length; i++) {
      const yTop = Number(top[i]!.split(',')[1]);
      const yTodo = Number(todo[i]!.split(',')[1]);
      expect(yTop).toBeLessThanOrEqual(yTodo);
    }
    // l’aire de la couche 2 part du sommet et revient par la couche 1, à l’envers
    const area = flowAreaPointsOf(g, 2).split(' ');
    expect(area.length).toBe(days.length * 2);
    expect(area[0]).toBe(top[0]);
    expect(area[days.length]).toBe(flowLayerPointsOf(g, 1).split(' ').at(-1));
  });
});
