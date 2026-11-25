import { describe, expect, it } from 'vitest';
import { fr } from '../../i18n/fr';
import type { ProjectData } from '../rail-model';
import { rolesOf } from '../roles';
import {
  buildGroups,
  pathOf,
  rankHits,
  ticketQuery,
  wordsOfText,
  type PaletteInput,
  type TicketHit,
} from './palette-model';

const texts = fr.shell.bar.palette;

const HITS: TicketHit[] = [
  { key: 'ARI-REQ-0001', project: 'ARI', tracker: 'REQ', title: 'Autre', statusName: 'Ouvert' },
  {
    key: 'SAT1-REQ-0042',
    project: 'SAT1',
    tracker: 'SRS',
    title: 'Délai de reprise',
    statusName: 'En revue',
  },
  { key: 'SAT1-TC-0119', project: 'SAT1', tracker: 'TC', title: 'Reset', statusName: 'Échec' },
];

const PROJECT: ProjectData = {
  project: 'SAT1',
  modules: new Set(['overview', 'trackers', 'planning', 'traceability']),
  trackers: [
    { key: 'SRS', name: 'Exigences logicielles', category: 'engineering' },
    { key: 'TC', name: 'Cas de test', category: 'verification' },
  ],
};

const input = (extra: Partial<PaletteInput> = {}): PaletteInput => ({
  texts,
  roles: rolesOf(['athena-team-member']),
  project: PROJECT,
  projects: [{ key: 'SAT1', name: 'Logiciel de vol' }],
  tickets: HITS,
  transitions: [{ name: 'Valider', toStatus: 'Validée' }],
  canCreate: true,
  ...extra,
});

const ids = (groups: ReturnType<typeof buildGroups>, group: string) =>
  groups.find((g) => g.id === group)?.items.map((i) => i.id) ?? [];

describe('requête de recherche de tickets', () => {
  it('chaque mot est dans la clé ou dans le titre, tous les mots sont requis', () => {
    expect(ticketQuery('watchdog reset')).toBe(
      '(key ~ "watchdog" OR title ~ "watchdog") AND (key ~ "reset" OR title ~ "reset")',
    );
  });

  it('une clé sans ses zéros cherche aussi la clé complète à quatre chiffres', () => {
    expect(ticketQuery('REQ-42')).toBe('(key ~ "REQ-42" OR title ~ "REQ-42" OR key ~ "REQ-0042")');
    expect(ticketQuery('SAT1-REQ-0042')).toBe('(key ~ "SAT1-REQ-0042" OR title ~ "SAT1-REQ-0042")');
  });

  it('sans le titre (relance après un refus), chaque mot n’est cherché que dans la clé', () => {
    expect(ticketQuery('watchdog REQ-42', false)).toBe(
      '(key ~ "watchdog") AND (key ~ "REQ-42" OR key ~ "REQ-0042")',
    );
    expect(ticketQuery('a', false)).toBeNull();
  });

  it('une saisie trop courte, vide ou réduite au mode > ne cherche rien', () => {
    expect(ticketQuery('')).toBeNull();
    expect(ticketQuery('a')).toBeNull();
    expect(ticketQuery('  > ')).toBeNull();
  });

  it('guillemets et barres obliques sont écartés : ils sortiraient du texte cherché', () => {
    expect(wordsOfText('un "titre" \\ piégé')).toEqual(['un', 'titre', 'piégé']);
    expect(ticketQuery('a" OR key ~ "')).not.toContain('" OR key ~ ""');
  });

  it('le mode > n’est pas cherché, et six mots au plus sont retenus', () => {
    expect(wordsOfText('> créer')).toEqual(['créer']);
    expect(wordsOfText('a b c d e f g h')).toHaveLength(6);
  });
});

describe('classement des tickets', () => {
  it('la clé tapée en entier est la première ligne, puis le projet de l’adresse, puis l’ordre du serveur', () => {
    expect(rankHits(HITS, 'SAT1-TC-0119', 'SAT1').map((h) => h.key)).toEqual([
      'SAT1-TC-0119',
      'SAT1-REQ-0042',
      'ARI-REQ-0001',
    ]);
    expect(rankHits(HITS, 'sat1-req-0042', undefined).map((h) => h.key)).toEqual([
      'SAT1-REQ-0042',
      'ARI-REQ-0001',
      'SAT1-TC-0119',
    ]);
  });
});

describe('groupes de la palette', () => {
  it('dans l’ordre de la planche : tickets, actions, vues, trackers, projets', () => {
    const groups = buildGroups(input());
    expect(groups.map((g) => g.id)).toEqual([
      'tickets',
      'actions',
      'views',
      'trackers',
      'projects',
    ]);
  });

  it('une ligne de ticket porte la clé, le titre, le type et l’état ; le type est celui du tracker du projet', () => {
    const items = buildGroups(input()).find((g) => g.id === 'tickets')!.items;
    expect(items[1]).toMatchObject({
      ticketKey: 'SAT1-REQ-0042',
      label: 'Délai de reprise',
      meta: 'En revue',
      type: { letter: 'S', label: 'Exigences logicielles' },
    });
    // un ticket d'un autre projet : le tracker n'a pas de nom connu, sa clé en tient lieu
    expect(items[0]!.type).toEqual({ letter: 'R', label: 'REQ' });
  });

  it('un titre en lecture restreinte (le serveur renvoie la clé) n’écrit pas la clé deux fois', () => {
    const groups = buildGroups(
      input({
        tickets: [
          {
            key: 'SAT1-REQ-0042',
            project: 'SAT1',
            tracker: 'SRS',
            title: 'SAT1-REQ-0042',
            statusName: 'Ouvert',
          },
        ],
      }),
    );
    expect(groups[0]!.items[0]!.label).toBe('Exigences logicielles');
  });

  it('les droits : un directeur lit sans écrire (aucune action), un rôle d’écriture a « Créer » et les transitions du ticket du dessus', () => {
    const director = buildGroups(input({ roles: rolesOf(['athena-director']) }));
    expect(director.map((g) => g.id)).not.toContain('actions');
    // les tickets arrivent classés : celui du dessus est le ticket des transitions
    const writer = buildGroups(input({ tickets: [HITS[1]!, HITS[0]!] }));
    expect(ids(writer, 'actions')).toEqual([
      'create:SAT1',
      'transition:SAT1:SAT1-REQ-0042:Valider',
    ]);
    // les actions sont des commandes : seules elles restent après un `>`
    expect(writer.find((g) => g.id === 'actions')!.items.every((i) => i.kind === 'run')).toBe(true);
  });

  it('« Créer un ticket dans … » n’existe pas tant que la création n’est pas branchée (L30)', () => {
    const groups = buildGroups(input({ canCreate: false, tickets: [HITS[1]!] }));
    expect(ids(groups, 'actions')).toEqual(['transition:SAT1:SAT1-REQ-0042:Valider']);
    expect(buildGroups(input({ canCreate: false, tickets: [] })).map((g) => g.id)).not.toContain(
      'actions',
    );
  });

  it('un ticket sans projet n’a pas de ligne : il n’a pas d’adresse (écarté une seule fois, par le tri)', () => {
    const groups = buildGroups(
      input({
        tickets: rankHits(
          [{ key: 'X-1', tracker: 'SRS', statusName: 'Ouvert' }, HITS[1]!],
          'SAT1',
          undefined,
        ),
      }),
    );
    expect(ids(groups, 'tickets')).toEqual(['ticket:SAT1:SAT1-REQ-0042']);
    expect(ids(groups, 'actions')).toContain('transition:SAT1:SAT1-REQ-0042:Valider');
  });

  it('sans ticket trouvé, aucune transition ; hors d’un projet, « Créer un ticket » sans projet et aucune vue', () => {
    const groups = buildGroups(input({ tickets: [], project: null }));
    expect(ids(groups, 'actions')).toEqual(['create:']);
    expect(groups.find((g) => g.id === 'actions')!.items[0]!.label).toBe('Créer un ticket');
    expect(groups.map((g) => g.id)).toEqual(['actions', 'projects']);
  });

  it('une vue n’est offerte que si le projet a son module', () => {
    expect(ids(buildGroups(input()), 'views')).toEqual([
      'view:SAT1:overview',
      'view:SAT1:backlog',
      'view:SAT1:planning',
      'view:SAT1:matrix',
    ]);
    const bare = buildGroups(input({ project: { ...PROJECT, modules: new Set(['overview']) } }));
    expect(ids(bare, 'views')).toEqual(['view:SAT1:overview']);
    expect(bare.map((g) => g.id)).not.toContain('trackers');
  });
});

describe('où mène une ligne', () => {
  it('chaque ligne qui ouvre mène à une adresse du contrat ; une action ne mène nulle part', () => {
    expect(pathOf('ticket:SAT1:SAT1-REQ-0042')).toBe('/p/SAT1/a/SAT1-REQ-0042');
    expect(pathOf('project:SAT1')).toBe('/p/SAT1');
    expect(pathOf('tracker:SAT1:SRS')).toBe('/p/SAT1/t/SRS/tableau');
    expect(pathOf('view:SAT1:matrix')).toBe('/p/SAT1/rapports/tracabilite');
    expect(pathOf('view:SAT1:backlog')).toBe('/p/SAT1/backlog');
    expect(pathOf('create:SAT1')).toBeNull();
    expect(pathOf('transition:SAT1:SAT1-REQ-0042:Valider')).toBeNull();
    expect(pathOf('view:SAT1:inconnue')).toBeNull();
  });
});
