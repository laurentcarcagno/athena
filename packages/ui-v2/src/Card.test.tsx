import { cleanup, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CARD_WIDTHS, DashboardCard, DashboardGrid, KpiCard } from './Card';
import { Gauge } from './Gauge';
import { EmptyState, Skeleton } from './StateView';
import { SEMANTIC_STATES } from './Pill';
import { violationsOf } from './test-utils';

const spanOf = (el: Element) => (el as HTMLElement).style.getPropertyValue('--card-span');
const SRC = { href: '/search', label: 'Tout voir' };
const rowsOf = (el: Element) => (el as HTMLElement).style.getPropertyValue('--card-rows');

describe('DashboardCard', () => {
  it('est un groupe nommé par son titre, qui est un intertitre de niveau 2', () => {
    render(
      <DashboardCard source={SRC} title="Avancement par tracker">
        <p>contenu</p>
      </DashboardCard>,
    );
    const region = screen.getByRole('group', { name: 'Avancement par tracker' });
    expect(within(region).getByRole('heading', { level: 2 }).textContent).toBe(
      'Avancement par tracker',
    );
    expect(within(region).getByText('contenu')).toBeTruthy();
  });

  it('le niveau d’intertitre se choisit', () => {
    render(<DashboardCard source={SRC} title="Jalons à venir" headingLevel={3} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Jalons à venir' })).toBeTruthy();
  });

  it('le nombre suit le titre et fait partie du nom du groupe', () => {
    render(<DashboardCard source={SRC} title="Mes tickets" count={9} />);
    expect(screen.getByRole('group', { name: 'Mes tickets 9' })).toBeTruthy();
  });

  it('le lien vers la recherche source garde son texte visible et ajoute le titre à son nom', () => {
    render(
      <DashboardCard
        title="Mes tickets"
        source={{ href: '/search?q=assignee:me', label: 'Tout voir' }}
      />,
    );
    const link = screen.getByRole('link', { name: 'Tout voir Mes tickets' });
    expect(link.getAttribute('href')).toBe('/search?q=assignee:me');
    // Étiquette dans le nom (WCAG 2.5.3) : le texte visible est un morceau du nom accessible.
    expect(link.textContent).toBe('Tout voir');
  });

  it('deux cartes qui disent « Tout voir » se distinguent par leur nom', () => {
    render(
      <>
        <DashboardCard title="Mes tickets" source={{ href: '/a', label: 'Tout voir' }} />
        <DashboardCard title="À approuver" source={{ href: '/b', label: 'Tout voir' }} />
      </>,
    );
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/a', '/b']);
    expect(screen.getByRole('link', { name: 'Tout voir À approuver' })).toBeTruthy();
  });

  it('exige un lien vers la recherche source : le typage refuse une carte sans source', () => {
    // Jamais rendue : la garde est le typage (prompt § 3.3 et § 11), vérifiée par `typecheck`.
    const withoutSource = () => (
      // @ts-expect-error `source` est obligatoire
      <DashboardCard title="Jalons à venir" />
    );
    expect(typeof withoutSource).toBe('function');
  });

  it('depuis du JavaScript, une carte sans source échoue par une erreur qui nomme la carte', () => {
    const quiet = console.error;
    const swallow = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', swallow);
    console.error = () => undefined;
    try {
      const props = { title: 'Jalons à venir' } as unknown as Parameters<typeof DashboardCard>[0];
      expect(() => render(<DashboardCard {...props} />)).toThrow(
        /DashboardCard « Jalons à venir » : le lien vers la recherche source est obligatoire/,
      );
      expect(() =>
        render(<DashboardCard title="Carte" source={{ label: 'Tout voir' } as never} />),
      ).toThrow(/obligatoire/);
    } finally {
      window.removeEventListener('error', swallow);
      console.error = quiet;
    }
  });

  it('occupe la rangée entière par défaut et une rangée de hauteur', () => {
    render(<DashboardCard source={SRC} title="Carte" />);
    const region = screen.getByRole('group');
    expect(spanOf(region)).toBe('12');
    expect(rowsOf(region)).toBe('1');
  });

  it('chaque largeur de la grille est acceptée, et deux rangées aussi', () => {
    for (const width of CARD_WIDTHS) {
      const { unmount } = render(
        <DashboardCard source={SRC} title="Carte" width={width} rows={2} />,
      );
      const region = screen.getByRole('group');
      expect(spanOf(region)).toBe(String(width));
      expect(rowsOf(region)).toBe('2');
      unmount();
    }
  });

  it('refuse une largeur ou une hauteur hors de la grille', () => {
    const quiet = console.error;
    // React relance l'erreur de rendu et jsdom la signale à la fenêtre : on la tait, le test attend justement ce refus.
    const swallow = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', swallow);
    console.error = () => undefined;
    try {
      // @ts-expect-error 5 n’est pas une largeur de la grille
      expect(() => render(<DashboardCard source={SRC} title="Carte" width={5} />)).toThrow(
        RangeError,
      );
      // @ts-expect-error 3 rangées n’existent pas
      expect(() => render(<DashboardCard source={SRC} title="Carte" rows={3} />)).toThrow(
        RangeError,
      );
    } finally {
      window.removeEventListener('error', swallow);
      console.error = quiet;
    }
  });

  it('se marque occupée pendant le chargement et le redevient prête ensuite', () => {
    const { rerender } = render(
      <DashboardCard source={SRC} title="Mes tickets" busy>
        <Skeleton label="Chargement des tickets" />
      </DashboardCard>,
    );
    expect(screen.getByRole('group').getAttribute('aria-busy')).toBe('true');
    // Le lien vers la recherche source reste rendu pendant le chargement.
    expect(screen.getByRole('link', { name: 'Tout voir Mes tickets' })).toBeTruthy();
    rerender(
      <DashboardCard source={SRC} title="Mes tickets">
        contenu
      </DashboardCard>,
    );
    expect(screen.getByRole('group').hasAttribute('aria-busy')).toBe(false);
  });

  it('garde son titre et son lien quand le contenu est un état', async () => {
    const { container } = render(
      <DashboardCard title="Mes tickets" source={{ href: '/a', label: 'Tout voir' }} width={6}>
        <EmptyState
          compact
          title="Aucun ticket ne vous est assigné"
          action={{ label: 'Créer un ticket', onPress: () => undefined }}
        />
      </DashboardCard>,
    );
    expect(screen.getByRole('heading', { name: 'Mes tickets' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Tout voir Mes tickets' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Créer un ticket' })).toBeTruthy();
    expect(await violationsOf(container)).toEqual([]);
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(
      <DashboardGrid>
        <DashboardCard
          title="Avancement"
          count={5}
          width={8}
          source={{ href: '/x', label: 'Tout voir' }}
        >
          <p>5 trackers</p>
        </DashboardCard>
        <DashboardCard source={SRC} title="Activité récente" headingLevel={2} width={4} rows={2}>
          <p>flux</p>
        </DashboardCard>
      </DashboardGrid>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('DashboardGrid', () => {
  it('range ses cartes dans l’ordre du document', () => {
    render(
      <DashboardGrid>
        <DashboardCard source={SRC} title="Première" width={4} />
        <DashboardCard source={SRC} title="Deuxième" width={8} />
      </DashboardGrid>,
    );
    expect(screen.getAllByRole('group').map((r) => r.getAttribute('aria-labelledby'))).toHaveLength(
      2,
    );
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Première',
      'Deuxième',
    ]);
  });
});

describe('KpiCard', () => {
  it('écrit le libellé, la valeur et la précision', () => {
    render(
      <KpiCard label="Tickets bloqués" value="6" hint="Dont 2 anomalies critiques" href="/b" />,
    );
    expect(screen.getByText('Tickets bloqués')).toBeTruthy();
    expect(screen.getByText('6')).toBeTruthy();
    expect(screen.getByText('Dont 2 anomalies critiques')).toBeTruthy();
  });

  it('depuis du JavaScript, une carte de chiffre sans adresse échoue par une erreur qui nomme la carte', () => {
    const quiet = console.error;
    const swallow = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', swallow);
    console.error = () => undefined;
    try {
      const props = { label: 'Prochaine revue', value: 'CDR' } as unknown as Parameters<
        typeof KpiCard
      >[0];
      expect(() => render(<KpiCard {...props} />)).toThrow(
        /KpiCard « Prochaine revue » : le lien vers la recherche source est obligatoire/,
      );
    } finally {
      window.removeEventListener('error', swallow);
      console.error = quiet;
    }
  });

  it('exige une adresse : le typage refuse une carte de chiffre sans lien', () => {
    // Jamais rendue : la garde est le typage (prompt § 3.3 et § 11), vérifiée par `typecheck`.
    const withoutHref = () => (
      // @ts-expect-error `href` est obligatoire
      <KpiCard label="Prochaine revue" value="CDR · J-18" />
    );
    expect(typeof withoutHref).toBe('function');
  });

  it('la carte entière est le lien, nommé par son contenu', () => {
    render(
      <KpiCard
        label="Liens suspects"
        value="14"
        hint="Depuis la modification de 3 exigences système"
        href="/search?q=suspect"
      />,
    );
    const link = screen.getByRole('link', {
      name: 'Liens suspects 14 Depuis la modification de 3 exigences système',
    });
    expect(link.getAttribute('href')).toBe('/search?q=suspect');
    expect(link.className).toContain('ath-card--link');
  });

  it('prend trois colonnes par défaut et accepte les autres largeurs', () => {
    const { container, rerender } = render(<KpiCard label="a" value="1" href="/a" />);
    expect(spanOf(container.firstElementChild!)).toBe('3');
    rerender(<KpiCard label="a" value="1" width={6} href="/a" />);
    expect(spanOf(container.firstElementChild!)).toBe('6');
  });

  it('la teinte est une classe par état, et le libellé reste écrit', () => {
    for (const state of SEMANTIC_STATES) {
      const { container, unmount } = render(
        <KpiCard label="Tickets bloqués" value="6" tone={state} href="/b" />,
      );
      expect(container.firstElementChild?.className).toContain(`ath-card--tone-${state}`);
      expect(screen.getByText('Tickets bloqués')).toBeTruthy();
      unmount();
    }
  });

  it('accueille une mesure sous la valeur', () => {
    render(
      <KpiCard label="Couverture de traçabilité" value="87 %" href="/c">
        <Gauge label="Couverture" value={87} valueText="87 %" />
      </KpiCard>,
    );
    expect(screen.getByRole('meter', { name: 'Couverture' })).toBeTruthy();
  });

  it('nom calculé du lien : le libellé, la valeur et la précision, la valeur une seule fois même avec une jauge', () => {
    render(
      <KpiCard label="Tickets bloqués" value="6" hint="Dont 2 anomalies critiques" href="/b" />,
    );
    expect(
      screen.getByRole('link', { name: 'Tickets bloqués 6 Dont 2 anomalies critiques' }),
    ).toBeTruthy();
    cleanup();
    render(
      <KpiCard label="Couverture de traçabilité" value="87 %" hint="Sur 41 exigences" href="/c">
        <Gauge label="Couverture" value={87} valueText="87 %" />
      </KpiCard>,
    );
    let name = '';
    screen.getByRole('link', {
      name: (computed) => {
        name = computed;
        return true;
      },
    });
    expect(name).toBe('Couverture de traçabilité 87 % Couverture Sur 41 exigences');
    expect(name.split('87 %')).toHaveLength(2);
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(
      <DashboardGrid>
        <KpiCard label="Couverture de traçabilité" value="87 %" href="/x" tone="validated">
          <Gauge label="Couverture" value={87} valueText="87 %" />
        </KpiCard>
        <KpiCard
          label="Prochaine revue"
          value="CDR · J-18"
          hint="23 RID ouverts sur 41"
          href="/r"
        />
      </DashboardGrid>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('DashboardCard : en-tête et pied (reprise L13b)', () => {
  it('le lien source peut être en pied de carte, après le contenu, avec le même nom accessible', () => {
    const { container } = render(
      <DashboardCard
        title="Activité récente"
        source={{ href: '/activite', label: 'Tout le flux d’activité', placement: 'footer' }}
      >
        <p>contenu</p>
      </DashboardCard>,
    );
    const link = screen.getByRole('link', { name: 'Tout le flux d’activité Activité récente' });
    expect(link.closest('.ath-card__footer')).not.toBeNull();
    expect(container.querySelector('.ath-card__header .ath-card__link')).toBeNull();
    const body = container.querySelector('.ath-card__body')!;
    expect(body.compareDocumentPosition(link)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('le sous-titre est lu avec le titre (description du groupe), sur sa propre ligne', () => {
    render(
      <DashboardCard
        title="Ma feuille de temps"
        subtitle="Semaine du 16 nov. · journée de 7 h 48"
        source={SRC}
      />,
    );
    const group = screen.getByRole('group', { name: 'Ma feuille de temps' });
    expect(group.getAttribute('aria-describedby')).toBeTruthy();
    expect(group.querySelector('.ath-card__subtitle')?.textContent).toBe(
      'Semaine du 16 nov. · journée de 7 h 48',
    );
  });

  it('une action se pose dans l’en-tête, avant le lien source', () => {
    const { container } = render(
      <DashboardCard
        title="Ma feuille de temps"
        action={<button type="button">Soumettre</button>}
        source={SRC}
      />,
    );
    const header = container.querySelector('.ath-card__header')!;
    const action = screen.getByRole('button', { name: 'Soumettre' });
    expect(action.closest('.ath-card__action')?.parentElement).toBe(header);
    expect(action.compareDocumentPosition(header.querySelector('.ath-card__link')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('un nombre peut être une pastille, toujours lue avec le titre', () => {
    render(<DashboardCard title="À approuver" count={3} countStyle="pill" source={SRC} />);
    const group = screen.getByRole('group', { name: 'À approuver 3' });
    expect(group.querySelector('.ath-counter--strong')?.textContent).toBe('3');
    expect(group.querySelector('.ath-card__count')).toBeNull();
  });

  it('une pastille n’est faite que d’un nombre : une chaîne reste du texte', () => {
    render(<DashboardCard title="Mes tickets" count="9+" countStyle="pill" source={SRC} />);
    expect(document.querySelector('.ath-counter')).toBeNull();
    expect(document.querySelector('.ath-card__count')?.textContent).toBe('9+');
  });

  it('axe : aucun défaut avec sous-titre, action, pastille et lien en pied', async () => {
    const { container } = render(
      <DashboardCard
        title="À approuver"
        count={3}
        countStyle="pill"
        subtitle="Demandes de la semaine"
        action={<button type="button">Tout valider</button>}
        source={{ ...SRC, placement: 'footer' }}
      />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});
