import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DENSITIES, MODES, THEMES, resolved } from '@athena/tokens-v2';
import { TIMING } from '@athena/tokens-v2/timing';
import { MarkingBanner } from './MarkingBanner';
import {
  TOAST_ACTION_TIMEOUT,
  TOAST_TIMEOUT,
  ToastRegion,
  createToastQueue,
  showToast,
} from './Toast';
import { violationsOf } from './test-utils';

afterEach(() => {
  vi.useRealTimers();
});

/** Millisecondes d'une durée lue dans le CSS résolu (« 6000ms », « 6s ») : lecture indépendante de l'export `timing`. */
function msOf(value: string): number {
  const match = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(value.trim());
  if (!match) throw new Error(`Durée illisible : « ${value} »`);
  return match[2] === 's' ? Number(match[1]) * 1000 : Number(match[1]);
}

function setup() {
  const queue = createToastQueue();
  const view = render(<ToastRegion queue={queue} label="Notifications" closeLabel="Fermer" />);
  return { queue, ...view };
}

describe('ToastRegion', () => {
  it('n’existe pas tant qu’aucun toast n’est affiché', () => {
    setup();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('est une région nommée, et le message est annoncé par une région vive (role alert)', () => {
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: '3 tickets passés à « Validé »' });
    });
    const region = screen.getByRole('region', { name: 'Notifications' });
    const alert = within(region).getByRole('alert');
    expect(alert.textContent).toBe('3 tickets passés à « Validé »');
    expect(alert.getAttribute('aria-atomic')).toBe('true');
  });

  it('rend un texte en entier dans une zone en lecture seule, nommée, qui garde les retours à la ligne ; seule la phrase est annoncée', () => {
    const { queue } = setup();
    const text = 'Première ligne\n\n  Deuxième ligne, indentée\nTroisième';
    act(() => {
      showToast(
        queue,
        {
          message: 'Votre saisie n’a pas été enregistrée.',
          detail: { label: 'Votre saisie dans « Motif »', text },
        },
        { persistent: true },
      );
    });
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Votre saisie dans « Motif »',
    });
    expect(area.readOnly).toBe(true);
    expect(area.value).toBe(text); // les sauts de ligne et l'indentation sont conservés, rien n'est tronqué
    // la région vive ne porte que la phrase : le texte n'est pas lu avec elle
    const alert = within(screen.getByRole('region', { name: 'Notifications' })).getByRole('alert');
    expect(alert.textContent).toBe('Votre saisie n’a pas été enregistrée.');
    expect(alert.contains(area)).toBe(false);
    expect(
      screen.getByRole('alertdialog', { name: 'Votre saisie n’a pas été enregistrée.' }),
    ).toBeTruthy();
  });

  it('la zone du texte rendu se sélectionne au clavier (Ctrl A) et ne se modifie pas', async () => {
    const user = userEvent.setup();
    const { queue } = setup();
    act(() => {
      showToast(
        queue,
        { message: 'Saisie non gardée', detail: { label: 'Saisie', text: 'abc\ndef' } },
        { persistent: true },
      );
    });
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Saisie' });
    area.focus();
    expect(document.activeElement).toBe(area);
    await user.keyboard('{Control>}a{/Control}');
    expect(area.selectionStart).toBe(0);
    expect(area.selectionEnd).toBe(area.value.length);
    await user.keyboard('x');
    expect(area.value).toBe('abc\ndef');
  });

  it('la hauteur de la zone est bornée par un jeton et la zone défile ; couleurs et tailles viennent des jetons du toast', () => {
    const css = readFileSync(join(__dirname, 'styles/toast.css'), 'utf8');
    const rule = /\.ath-toast__detail \{([^}]*)\}/.exec(css)![1]!;
    expect(rule).toContain('max-block-size: var(--ath-toast-detail-max-height)');
    expect(rule).toContain('overflow-y: auto');
    expect(rule).toContain('background: var(--ath-toast-detail-bg)');
    expect(rule).toContain('color: var(--ath-toast-detail-fg)');
    expect(rule).not.toMatch(/\d+(px|rem|em)\b|#[0-9a-f]{3,6}/i);
  });

  it('le contour de focus de la zone s’écrit avec :focus (focus donné par le programme après un clic), pas seulement :focus-visible', () => {
    const css = readFileSync(join(__dirname, 'styles/toast.css'), 'utf8');
    const focus = /\.ath-toast__detail:focus \{([^}]*)\}/.exec(css);
    expect(focus, 'règle :focus de la zone').not.toBeNull();
    expect(focus![1]).toContain('outline: var(--ath-focus-width) solid var(--ath-toast-focus)');
    expect(css).not.toContain('.ath-toast__detail:focus-visible');
  });

  it('le toast est un dialogue d’alerte non modal, nommé par son message', () => {
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé' });
    });
    const toast = screen.getByRole('alertdialog', { name: 'Ticket supprimé' });
    expect(toast.getAttribute('aria-modal')).toBe('false');
  });

  it('l’action est un bouton nommé : elle s’exécute puis ferme le toast', async () => {
    const user = userEvent.setup();
    const { queue } = setup();
    const onAction = vi.fn();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler', onAction });
    });
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('l’action s’active au clavier, avec Entrée', async () => {
    const user = userEvent.setup();
    const { queue } = setup();
    const onAction = vi.fn();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler', onAction });
    });
    screen.getByRole('button', { name: 'Annuler' }).focus();
    await user.keyboard('{Enter}');
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('l’action n’est pas dans la région vive : son nom n’est pas relu à chaque annonce', () => {
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler' });
    });
    const alert = screen.getByRole('alert');
    expect(within(alert).queryByRole('button')).toBeNull();
  });

  it('un toast sans action n’a pas de bouton, et disparaît seul après sa durée', () => {
    vi.useFakeTimers();
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Enregistré' });
    });
    expect(screen.queryByRole('button')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(TOAST_TIMEOUT - 1);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('un toast qui propose une action reste plus longtemps affiché', () => {
    vi.useFakeTimers();
    const { queue } = setup();
    expect(TOAST_ACTION_TIMEOUT).toBeGreaterThan(TOAST_TIMEOUT);
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler' });
    });
    act(() => {
      vi.advanceTimersByTime(TOAST_TIMEOUT + 1);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(TOAST_ACTION_TIMEOUT);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('un toast persistant porte un bouton de fermeture nommé, et ne disparaît pas seul', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { queue } = setup();
    const onClose = vi.fn();
    act(() => {
      showToast(queue, { message: 'Connexion perdue' }, { persistent: true, onClose });
    });
    act(() => {
      vi.advanceTimersByTime(TOAST_ACTION_TIMEOUT * 3);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('au plus trois toasts sont affichés ; le suivant attend', () => {
    const { queue } = setup();
    act(() => {
      for (const n of [1, 2, 3, 4]) showToast(queue, { message: `Message ${n}` });
    });
    expect(screen.getAllByRole('alertdialog')).toHaveLength(3);
  });

  it('n’injecte aucune balise <style> et n’écrit aucun attribut style hors du conteneur de liste de React Aria', () => {
    const before = document.querySelectorAll('style').length;
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler' });
    });
    expect(document.querySelectorAll('style').length).toBe(before);
    const toast = screen.getByRole('alertdialog');
    expect(toast.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('axe : aucun défaut, avec action et avec fermeture', async () => {
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler' });
      showToast(queue, { message: 'Connexion perdue' }, { persistent: true });
    });
    expect(await violationsOf(document.body)).toEqual([]);
  });
});

describe('MarkingBanner', () => {
  it('écrit le marquage tel que reçu dans le DOM (la casse affichée est celle du jeton), et le détail du haut', () => {
    render(
      <MarkingBanner detail="niveau le plus élevé affiché à l’écran">
        Diffusion restreinte
      </MarkingBanner>,
    );
    const note = screen.getByRole('note');
    expect(note.textContent).toBe('Diffusion restreinteniveau le plus élevé affiché à l’écran');
    expect(note.querySelector('.ath-marking__text')?.textContent).toBe('Diffusion restreinte');
  });

  it('n’a ni bouton ni contrôle : il n’est pas masquable', () => {
    const { container } = render(<MarkingBanner>DIFFUSION RESTREINTE</MarkingBanner>);
    expect(container.querySelectorAll('button, a, [tabindex], input')).toHaveLength(0);
  });

  it('axe : aucun défaut', async () => {
    const { container } = render(
      <MarkingBanner detail="contrôle export : non">DIFFUSION RESTREINTE</MarkingBanner>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('délais du toast : lus sur les jetons', () => {
  const NAMES = ['--ath-toast-timeout', '--ath-toast-timeout-action'] as const;
  const contexts = THEMES.flatMap((theme) =>
    MODES.flatMap((mode) => DENSITIES.map((density) => resolved[theme][mode][density])),
  );

  it('les deux délais viennent de `toast.timeout` et `toast.timeout-action`, identiques dans tous les contextes', () => {
    for (const name of NAMES) {
      const values = new Set(contexts.map((table) => table[name]));
      expect(values.size, name).toBe(1);
    }
    const [short, long] = NAMES.map((name) => msOf(contexts[0]![name]));
    expect(TOAST_TIMEOUT).toBe(short);
    expect(TOAST_ACTION_TIMEOUT).toBe(long);
    expect(TOAST_TIMEOUT).toBeGreaterThan(0);
  });

  it.each([
    ['sans action', undefined, '--ath-toast-timeout'],
    ['avec action', 'Annuler', '--ath-toast-timeout-action'],
  ] as const)(
    'un toast %s se ferme à la milliseconde que dit son jeton',
    (_name, actionLabel, token) => {
      vi.useFakeTimers();
      const delay = msOf(resolved.encre.light.normal[token]);
      const { queue } = setup();
      act(() => {
        showToast(queue, { message: 'Enregistré', ...(actionLabel ? { actionLabel } : {}) });
      });
      act(() => {
        vi.advanceTimersByTime(delay - 1);
      });
      expect(screen.queryByRole('alertdialog')).not.toBeNull();
      act(() => {
        vi.advanceTimersByTime(2);
      });
      expect(screen.queryByRole('alertdialog')).toBeNull();
    },
  );

  it('l’export `timing` dit la même chose que le CSS résolu, pour chacun des deux jetons', () => {
    expect(TIMING['toast.timeout']).toBe(msOf(contexts[0]![NAMES[0]]));
    expect(TIMING['toast.timeout-action']).toBe(msOf(contexts[0]![NAMES[1]]));
    expect(TIMING['toast.timeout']).toBe(TOAST_TIMEOUT);
    expect(TIMING['toast.timeout-action']).toBe(TOAST_ACTION_TIMEOUT);
  });

  it('aucun des deux délais n’est raccourci par le mouvement réduit', () => {
    const css = readFileSync(join(__dirname, '../../tokens-v2/dist/tokens.css'), 'utf8');
    const reduced = [
      ...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/g),
    ].map((m) => m[0]);
    expect(reduced.length).toBeGreaterThan(0);
    for (const block of reduced) for (const name of NAMES) expect(block).not.toContain(name);
  });
});
