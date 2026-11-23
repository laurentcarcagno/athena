import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SEMANTIC_STATES, STATUS_TONES, StatePill, StatusPill } from './Pill';
import { Counter, counterText } from './Counter';
import { violationsOf } from './test-utils';

describe('StatusPill', () => {
  it('écrit toujours son libellé : la teinte ne porte jamais seule le statut', () => {
    render(<StatusPill tone="blue" label="En cours" />);
    expect(screen.getByText('En cours')).toBeTruthy();
  });

  it('douze teintes, chacune avec sa classe', () => {
    expect(STATUS_TONES).toHaveLength(12);
    const { container } = render(
      <>
        {STATUS_TONES.map((tone) => (
          <StatusPill key={tone} tone={tone} label={tone} />
        ))}
      </>,
    );
    for (const tone of STATUS_TONES)
      expect(container.querySelector(`.ath-pill--${tone}`)?.textContent, tone).toBe(tone);
  });

  it('deux statuts de même teinte se distinguent par leur libellé', () => {
    render(
      <>
        <StatusPill tone="gray" label="Brouillon" />
        <StatusPill tone="gray" label="Obsolète" />
      </>,
    );
    expect(screen.getByText('Brouillon')).toBeTruthy();
    expect(screen.getByText('Obsolète')).toBeTruthy();
  });

  it('affiche le nombre après le libellé, et rien sans nombre', () => {
    const { container, rerender } = render(
      <StatusPill tone="orange" label="En revue" count={66} />,
    );
    expect(container.textContent).toBe('En revue66');
    expect(container.querySelector('.ath-pill__count')?.textContent).toBe('66');
    rerender(<StatusPill tone="orange" label="En revue" />);
    expect(container.querySelector('.ath-pill__count')).toBeNull();
  });

  it('avec un libellé du nombre, un lecteur d’écran lit ce que le nombre compte, pas le nombre seul', () => {
    const { container } = render(
      <StatusPill tone="orange" label="En revue" count={66} countLabel="66 tickets" />,
    );
    const count = container.querySelector('.ath-pill__count');
    expect(count?.querySelector('[aria-hidden="true"]')?.textContent).toBe('66');
    expect(count?.querySelector('.ath-visually-hidden')?.textContent).toBe('66 tickets');
  });

  it('sans libellé du nombre, le nombre reste lu tel quel (pas de texte caché)', () => {
    const { container } = render(<StatusPill tone="orange" label="En revue" count={66} />);
    expect(container.querySelector('.ath-pill__count [aria-hidden]')).toBeNull();
    expect(container.querySelector('.ath-pill__count .ath-visually-hidden')).toBeNull();
  });

  it('un zéro est affiché (aucun ticket dans ce statut est une information)', () => {
    const { container } = render(<StatusPill tone="gray" label="Brouillon" count={0} />);
    expect(container.querySelector('.ath-pill__count')?.textContent).toBe('0');
  });

  it('en point : le point est décoratif, le libellé reste lu', () => {
    const { container } = render(<StatusPill tone="green" label="Intégrée" appearance="dot" />);
    const dot = container.querySelector('.ath-pill__dot');
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.ath-pill--dot')?.textContent).toBe('Intégrée');
  });

  it('ne se focalise pas : ce n’est pas un contrôle', () => {
    const { container } = render(<StatusPill tone="blue" label="En cours" />);
    expect(container.querySelector('button, a, [tabindex]')).toBeNull();
  });

  it('n’a aucune violation axe, dans les deux apparences', async () => {
    const { container } = render(
      <ul>
        <li>
          <StatusPill tone="teal" label="Prêt" count={4} />
        </li>
        <li>
          <StatusPill tone="pink" label="Livré" appearance="dot" />
        </li>
        <li>
          <StatePill state="at-risk" label="À risque" />
        </li>
      </ul>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('StatePill', () => {
  it('cinq états sémantiques, chacun avec sa classe et son libellé', () => {
    expect(SEMANTIC_STATES).toEqual(['validated', 'in-progress', 'at-risk', 'blocking', 'suspect']);
    const { container } = render(
      <>
        {SEMANTIC_STATES.map((state) => (
          <StatePill key={state} state={state} label={`libellé ${state}`} />
        ))}
      </>,
    );
    for (const state of SEMANTIC_STATES)
      expect(container.querySelector(`.ath-pill--${state}`)?.textContent, state).toBe(
        `libellé ${state}`,
      );
  });

  it('« à risque » n’est pas une des douze teintes de statut', () => {
    expect(STATUS_TONES as readonly string[]).not.toContain('at-risk');
    expect(STATUS_TONES as readonly string[]).not.toContain('amber');
  });
});

describe('Counter', () => {
  it('affiche le nombre, et « 99+ » au-delà du plafond', () => {
    expect(counterText(5)).toBe('5');
    expect(counterText(99)).toBe('99');
    expect(counterText(100)).toBe('99+');
    expect(counterText(1500, 999)).toBe('999+');
    expect(counterText(12, 9)).toBe('9+');
  });

  it('ramène une valeur invalide à un entier d’au moins 0', () => {
    expect(counterText(-3)).toBe('0');
    expect(counterText(Number.NaN)).toBe('0');
    expect(counterText(Number.POSITIVE_INFINITY)).toBe('0');
    expect(counterText(4.6)).toBe('5');
  });

  it('un zéro est affiché', () => {
    const { container } = render(<Counter value={0} />);
    expect(container.textContent).toBe('0');
  });

  it('sans libellé, le nombre est lu tel quel', () => {
    const { container } = render(<Counter value={5} />);
    expect(container.textContent).toBe('5');
    expect(container.querySelector('[aria-hidden]')).toBeNull();
  });

  it('avec un libellé, il remplace le nombre pour un lecteur d’écran (le nombre est masqué)', () => {
    const { container } = render(<Counter value={5} label="5 non lus" />);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('5');
    expect(container.querySelector('.ath-visually-hidden')?.textContent).toBe('5 non lus');
  });

  it('deux tons : pastille pleine par défaut, nombre seul en discret', () => {
    const { container } = render(
      <>
        <Counter value={5} />
        <Counter value={4} tone="quiet" />
      </>,
    );
    expect(container.querySelector('.ath-counter--strong')?.textContent).toBe('5');
    expect(container.querySelector('.ath-counter--quiet')?.textContent).toBe('4');
  });

  it('n’a aucune violation axe', async () => {
    const { container } = render(
      <button type="button">
        Boîte de réception <Counter value={120} label="plus de 99 non lus" />
      </button>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});
