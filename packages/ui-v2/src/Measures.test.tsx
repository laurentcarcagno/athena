import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CoverageRing } from './CoverageRing';
import { Gauge } from './Gauge';
import {
  FORCED_SLOTS,
  clampTo,
  forcedSlot,
  percentOf,
  spokenValue,
  type GaugeTone,
} from './measure';
import { SEMANTIC_STATES, STATUS_TONES } from './Pill';
import { StackedBar, StackedBarLegend, type StackedBarPart } from './StackedBar';
import { violationsOf } from './test-utils';

describe('percentOf et clampTo', () => {
  it('ramène la valeur dans 0 à 100 et ignore l’illisible', () => {
    expect(percentOf(87)).toBe(87);
    expect(percentOf(150)).toBe(100);
    expect(percentOf(-4)).toBe(0);
    expect(percentOf(Number.NaN)).toBe(0);
    expect(percentOf(5, 0)).toBe(0);
    expect(percentOf(1, 4)).toBe(25);
    expect(clampTo(120, 100)).toBe(100);
    expect(clampTo(-1, 100)).toBe(0);
    expect(clampTo(3, 0)).toBe(0);
  });

  it('le texte lu ajoute l’état en toutes lettres quand il y en a un', () => {
    expect(spokenValue('44 %')).toBe('44 %');
    expect(spokenValue('44 %', 'bloquant')).toBe('44 %, bloquant');
  });
});

describe('Gauge', () => {
  it('est une mesure : rôle meter, nom, valeur, bornes et texte de la valeur', () => {
    render(<Gauge label="Exigences vérifiées par un test" value={91} valueText="91 %" />);
    const meter = screen.getByRole('meter', { name: 'Exigences vérifiées par un test' });
    expect(meter.getAttribute('aria-valuenow')).toBe('91');
    expect(meter.getAttribute('aria-valuemin')).toBe('0');
    expect(meter.getAttribute('aria-valuemax')).toBe('100');
    expect(meter.getAttribute('aria-valuetext')).toBe('91 %');
  });

  it('la valeur est écrite à côté de la piste, pas seulement dessinée', () => {
    const { container } = render(<Gauge label="Couverture" value={67} valueText="67 %" />);
    expect(container.querySelector('.ath-gauge__value')?.textContent).toBe('67 %');
    expect(container.querySelector('.ath-gauge__label')?.textContent).toBe('Couverture');
  });

  it('la teinte de jugement s’accompagne d’un pictogramme et de l’état lu à voix haute', () => {
    const { container } = render(
      <Gauge label="RID clos" value={44} valueText="44 %" state="blocking" stateLabel="bloquant" />,
    );
    const meter = screen.getByRole('meter');
    expect(meter.getAttribute('aria-valuetext')).toBe('44 %, bloquant');
    expect(container.querySelector('.ath-gauge__value svg')).not.toBeNull();
    expect(container.querySelector('.ath-tone--blocking')).not.toBeNull();
  });

  it('sans jugement, aucun pictogramme et la teinte est neutre', () => {
    const { container } = render(<Gauge label="Avancement" value={30} valueText="30 %" />);
    expect(container.querySelector('.ath-gauge__value svg')).toBeNull();
    expect(container.querySelector('.ath-tone--neutral')).not.toBeNull();
  });

  it('chaque jugement a son pictogramme, et ils sont deux à deux différents', () => {
    const shapes = (['validated', 'in-progress', 'at-risk', 'blocking'] as const).map((state) => {
      const { container, unmount } = render(
        <Gauge label="x" value={10} valueText="10 %" state={state} stateLabel={state} />,
      );
      const d = container.querySelector('.ath-gauge__value path')?.getAttribute('d');
      unmount();
      return d;
    });
    expect(shapes.every(Boolean)).toBe(true);
    expect(new Set(shapes).size).toBe(4);
  });

  it('la largeur du plein suit la valeur, bornée à 0 et 100 %', () => {
    const fill = (value: number, max?: number) => {
      const { container, unmount } = render(
        <Gauge label="x" value={value} {...(max ? { max } : {})} valueText="v" />,
      );
      const result = (
        container.querySelector('.ath-gauge__fill') as HTMLElement
      ).style.getPropertyValue('--gauge-percent');
      unmount();
      return result;
    };
    expect(fill(87)).toBe('87%');
    expect(fill(250)).toBe('100%');
    expect(fill(-3)).toBe('0%');
    expect(fill(5, 20)).toBe('25%');
  });

  it('libellé masqué : il reste le nom accessible', () => {
    const { container } = render(
      <Gauge
        label="Couverture de traçabilité"
        value={87}
        valueText="87 %"
        showLabel={false}
        showValue={false}
      />,
    );
    expect(container.querySelector('.ath-gauge__label')).toBeNull();
    expect(container.querySelector('.ath-gauge__value')).toBeNull();
    const meter = screen.getByRole('meter', { name: 'Couverture de traçabilité' });
    expect(meter.getAttribute('aria-valuetext')).toBe('87 %');
  });

  it('la valeur ne se masque pas avec un jugement : la teinte porterait seule l’état', () => {
    render(
      // @ts-expect-error `showValue={false}` est interdit avec `state` (WCAG 1.4.1).
      <Gauge
        label="x"
        value={1}
        valueText="1 %"
        state="at-risk"
        stateLabel="à risque"
        showValue={false}
      />,
    );
    // Garde d'exécution : même contourné, le jugement reste écrit.
    expect(document.querySelector('.ath-gauge__value')?.textContent).toContain('1 %');
  });

  it('trois épaisseurs et deux dispositions', () => {
    const { container } = render(
      <>
        <Gauge label="a" value={1} valueText="1" size="sm" />
        <Gauge label="b" value={1} valueText="1" size="lg" layout="inline" />
      </>,
    );
    expect(container.querySelector('.ath-gauge--sm')).not.toBeNull();
    expect(container.querySelector('.ath-gauge--lg.ath-gauge--inline')).not.toBeNull();
  });

  it('ne se focalise pas : ce n’est pas un contrôle', () => {
    const { container } = render(<Gauge label="x" value={1} valueText="1 %" />);
    expect(container.querySelectorAll('[tabindex], button, a, input')).toHaveLength(0);
  });

  it('axe : aucun défaut, avec et sans jugement', async () => {
    const { container } = render(
      <>
        <Gauge label="Règle A" value={91} valueText="91 %" state="validated" stateLabel="atteint" />
        <Gauge label="Règle B" value={44} valueText="44 %" layout="inline" />
        <Gauge label="Règle C" value={87} valueText="87 %" showLabel={false} />
      </>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('CoverageRing', () => {
  it('est une mesure nommée, avec sa valeur écrite au centre', () => {
    const { container } = render(
      <CoverageRing label="Score de couverture" value={87} valueText="87 %" />,
    );
    const meter = screen.getByRole('meter', { name: 'Score de couverture' });
    expect(meter.getAttribute('aria-valuenow')).toBe('87');
    expect(meter.getAttribute('aria-valuetext')).toBe('87 %');
    expect(container.querySelector('.ath-ring__value')?.textContent).toBe('87 %');
  });

  it('le fil mesure la valeur sur un tracé de longueur 100, et un anneau vide n’en dessine pas', () => {
    const { container, rerender } = render(<CoverageRing label="x" value={87} valueText="87 %" />);
    const fill = container.querySelector('.ath-ring__fill');
    expect(fill?.getAttribute('pathLength')).toBe('100');
    expect(fill?.getAttribute('stroke-dasharray')).toBe('87 100');
    rerender(<CoverageRing label="x" value={0} valueText="0 %" />);
    expect(container.querySelector('.ath-ring__fill')).toBeNull();
    expect(container.querySelector('.ath-ring__track')).not.toBeNull();
  });

  it('le tracé est décoratif : rien d’autre que la mesure n’est lu', () => {
    const { container } = render(<CoverageRing label="x" value={50} valueText="50 %" />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('un jugement ajoute un pictogramme et le texte lu à voix haute', () => {
    const { container } = render(
      <CoverageRing
        label="Score de couverture"
        value={87}
        valueText="87 %"
        state="at-risk"
        stateLabel="sous l’objectif"
      />,
    );
    expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe('87 %, sous l’objectif');
    expect(container.querySelector('.ath-ring__readout svg')).not.toBeNull();
  });

  it('aucun style en ligne : le tracé est dimensionné par les jetons', () => {
    const { container } = render(<CoverageRing label="x" value={40} valueText="40 %" />);
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('axe : aucun défaut', async () => {
    const { container } = render(
      <CoverageRing label="Score de couverture" value={87} valueText="87 %" />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

const parts: StackedBarPart[] = [
  { key: 'validated', label: 'Validé', value: 255, tone: 'green' },
  { key: 'in-progress', label: 'En cours', value: 58, tone: 'blue' },
  { key: 'review', label: 'En revue', value: 66, tone: 'orange' },
  { key: 'todo', label: 'À faire', value: 33, tone: 'gray' },
];

describe('StackedBar', () => {
  it('est une image nommée, décrite part par part avec ses valeurs', () => {
    render(<StackedBar label="Exigences logicielles" parts={parts} />);
    const bar = screen.getByRole('img', { name: 'Exigences logicielles' });
    const described = document.getElementById(bar.getAttribute('aria-describedby') ?? '');
    expect(described?.textContent).toBe('Validé 255, En cours 58, En revue 66, À faire 33');
  });

  it('chaque part a sa teinte et sa largeur proportionnelle à sa valeur', () => {
    const { container } = render(<StackedBar label="x" parts={parts} />);
    const drawn = Array.from(container.querySelectorAll<HTMLElement>('.ath-stack__part'));
    expect(drawn.map((p) => p.className.match(/ath-tone--[a-z-]+/)?.[0])).toEqual([
      'ath-tone--green',
      'ath-tone--blue',
      'ath-tone--orange',
      'ath-tone--gray',
    ]);
    expect(drawn.map((p) => p.style.getPropertyValue('--stack-share'))).toEqual([
      '255',
      '58',
      '66',
      '33',
    ]);
  });

  it('une part à zéro, négative ou illisible ne dessine rien mais reste décrite', () => {
    const { container } = render(
      <StackedBar
        label="x"
        parts={[
          { key: 'a', label: 'A', value: 4, tone: 'validated' },
          { key: 'b', label: 'B', value: 0, tone: 'at-risk' },
          { key: 'c', label: 'C', value: -2, tone: 'blocking' },
          { key: 'd', label: 'D', value: Number.NaN, tone: 'suspect' },
        ]}
      />,
    );
    expect(container.querySelectorAll('.ath-stack__part')).toHaveLength(1);
    expect(container.querySelector('.ath-visually-hidden')?.textContent).toBe('A 4, B 0, C 0, D 0');
  });

  it('sans aucune part, la barre est vide et reste nommée', () => {
    const { container } = render(<StackedBar label="Aucun ticket" parts={[]} />);
    expect(container.querySelectorAll('.ath-stack__part')).toHaveLength(0);
    expect(screen.getByRole('img', { name: 'Aucun ticket' })).toBeTruthy();
  });

  it('aucun contrôle focalisable', () => {
    const { container } = render(<StackedBar label="x" parts={parts} />);
    expect(container.querySelectorAll('[tabindex], button, a')).toHaveLength(0);
  });

  it('deux barres ont chacune leur description (identifiants distincts)', () => {
    const { container } = render(
      <>
        <StackedBar label="a" parts={parts} />
        <StackedBar label="b" parts={parts} />
      </>,
    );
    const ids = Array.from(container.querySelectorAll('[aria-describedby]')).map((n) =>
      n.getAttribute('aria-describedby'),
    );
    expect(new Set(ids).size).toBe(2);
  });

  it('accepte les 12 teintes de statut, les états et le neutre, une part par teinte', () => {
    const tones = [...STATUS_TONES, ...SEMANTIC_STATES, 'neutral'] as const;
    const { container } = render(
      <StackedBar
        label="x"
        parts={tones.map((tone) => ({ key: tone, label: tone, value: 1, tone }))}
      />,
    );
    const drawn = Array.from(container.querySelectorAll('.ath-stack__part'));
    expect(drawn.map((p) => p.className.match(/ath-tone--[a-z-]+/)?.[0])).toEqual(
      tones.map((t) => `ath-tone--${t}`),
    );
  });

  it('la part et son carré de légende portent le même rang, même quand une part vide est écartée', () => {
    const withEmpty = [{ ...parts[0]!, value: 0 }, ...parts.slice(1)];
    const { container } = render(
      <>
        <StackedBar label="x" parts={withEmpty} />
        <StackedBarLegend
          label="Légende"
          items={withEmpty.map(({ key, label, tone }) => ({ key, label, tone }))}
        />
      </>,
    );
    const slots = (selector: string) =>
      Array.from(container.querySelectorAll(selector)).map((e) => e.getAttribute('data-slot'));
    expect(slots('.ath-stack__part')).toEqual(['2', '3', '4']);
    expect(slots('.ath-legend__swatch')).toEqual(['1', '2', '3', '4']);
  });

  it('au-delà de quatre parts, les rangs de couleurs forcées se répètent : deux parts voisines ne partagent jamais le leur', () => {
    expect(FORCED_SLOTS).toBe(4);
    const ranks = Array.from({ length: 23 }, (_, index) => forcedSlot(index));
    expect(ranks.slice(0, 4)).toEqual([1, 2, 3, 4]);
    expect(ranks[4]).toBe(1);
    expect(ranks[8]).toBe(1);
    for (let i = 1; i < ranks.length; i++) expect(ranks[i], `part ${i}`).not.toBe(ranks[i - 1]);
    for (const rank of ranks) expect(rank).toBeGreaterThanOrEqual(1);
    for (const rank of ranks) expect(rank).toBeLessThanOrEqual(FORCED_SLOTS);
    for (const bad of [-1, 1.5, Number.NaN]) expect(() => forcedSlot(bad), String(bad)).toThrow();
  });

  it('une barre de douze parts donne un rang à chaque part et à chaque carré de légende, les mêmes', () => {
    const many: StackedBarPart[] = Array.from({ length: 12 }, (_, index) => ({
      key: `p${index}`,
      label: `Part ${index + 1}`,
      value: index + 1,
      tone: 'neutral',
    }));
    const { container } = render(
      <>
        <StackedBar label="Douze états" parts={many} />
        <StackedBarLegend
          label="Légende"
          items={many.map(({ key, label, tone }) => ({ key, label, tone }))}
        />
      </>,
    );
    const slots = (selector: string) =>
      Array.from(container.querySelectorAll(selector)).map((e) => e.getAttribute('data-slot'));
    const expected = many.map((_, index) => String(forcedSlot(index)));
    expect(slots('.ath-stack__part')).toEqual(expected);
    expect(slots('.ath-legend__swatch')).toEqual(expected);
    expect(slots('.ath-stack__part')).not.toContain(null);
    // Chaque part reste nommée et chiffrée dans la description, quelle que soit sa couleur.
    const bar = screen.getByRole('img', { name: 'Douze états' });
    const described = document.getElementById(bar.getAttribute('aria-describedby') ?? '');
    expect(described?.textContent).toBe(many.map((p) => `${p.label} ${p.value}`).join(', '));
  });

  it('un jugement de jauge n’accepte que les quatre états de mesure, pas une teinte de statut', () => {
    // @ts-expect-error « orange » est une teinte de statut, pas un jugement.
    const bad: GaugeTone = 'orange';
    expect(bad).toBe('orange');
  });

  it('axe : aucun défaut, barre et légende', async () => {
    const { container } = render(
      <>
        <StackedBarLegend
          label="Légende des états"
          items={parts.map(({ key, label, tone }) => ({ key, label, tone }))}
        />
        <StackedBar label="Exigences logicielles" parts={parts} />
      </>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('StackedBarLegend', () => {
  it('nomme chaque part dans l’ordre, la teinte du carré est décorative', () => {
    const { container } = render(
      <StackedBarLegend
        label="Légende des états"
        items={parts.map(({ key, label, tone }) => ({ key, label, tone }))}
      />,
    );
    const list = screen.getByRole('list', { name: 'Légende des états' });
    expect(Array.from(list.querySelectorAll('li')).map((li) => li.textContent)).toEqual([
      'Validé',
      'En cours',
      'En revue',
      'À faire',
    ]);
    for (const swatch of container.querySelectorAll('.ath-legend__swatch'))
      expect(swatch.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('Gauge : le jugement sans la valeur écrite (reprise L13b)', () => {
  it('valueDisplay="state" écrit le pictogramme et le jugement à la place de la valeur, qui reste lue', () => {
    const { container } = render(
      <Gauge
        label="Couverture de traçabilité"
        showLabel={false}
        value={87}
        valueText="87 %"
        state="at-risk"
        stateLabel="à risque"
        valueDisplay="state"
      />,
    );
    const meter = screen.getByRole('meter', { name: 'Couverture de traçabilité' });
    expect(meter.getAttribute('aria-valuetext')).toBe('87 %, à risque');
    const written = container.querySelector('.ath-gauge__value');
    expect(written?.textContent).toBe('à risque');
    expect(written?.querySelector('svg')).not.toBeNull();
    expect(container.textContent).not.toContain('87 %');
  });

  it('par défaut le jugement s’écrit avec la valeur', () => {
    const { container } = render(
      <Gauge label="x" value={87} valueText="87 %" state="at-risk" stateLabel="à risque" />,
    );
    expect(container.querySelector('.ath-gauge__value')?.textContent).toBe('87 %');
  });

  it('axe : aucun défaut', async () => {
    const { container } = render(
      <Gauge
        label="Couverture"
        value={87}
        valueText="87 %"
        state="validated"
        stateLabel="objectif atteint"
        valueDisplay="state"
      />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});
