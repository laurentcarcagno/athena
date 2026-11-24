import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DatePicker, type DatePickerProps } from './DatePicker';
import { violationsOf } from './test-utils';

const MESSAGES = {
  unavailable: 'Ce jour n’est pas ouvré. Choisissez un jour ouvré.',
  beforeMin: 'Cette date précède le début permis.',
  afterMax: 'Cette date dépasse la fin permise.',
};
const WORKING = { nonWorkingDates: ['2026-11-26'] };

function setup(props: Partial<DatePickerProps> = {}) {
  const onChange = vi.fn();
  const view = render(
    <DatePicker
      label="Début"
      locale="fr-FR"
      messages={MESSAGES}
      defaultValue="2026-11-24"
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange, ...view };
}

const opener = () => screen.getByRole('button', { name: /calendrier/i });
const heads = () =>
  [...document.querySelectorAll('.ath-calendar__weekday')].map((h) => h.textContent ?? '');
const dayCell = (name: RegExp) => screen.getByRole('button', { name });
/** `25 novembre 2026` : le nom d'une case commence par le jour de la semaine ; le numéro est précédé d’une espace pour ne pas confondre 9 et 19. */
const nov = (day: number) => new RegExp(` ${day} novembre 2026`);
/** La case d'un jour : la cellule de la grille qui porte les attributs `data-*` de React Aria. */
const cellOf = (name: RegExp) => dayCell(name) as HTMLElement;

describe('DatePicker : champ', () => {
  it('a un libellé, trois segments dans l’ordre de la langue et la date donnée', () => {
    setup();
    const group = screen.getByRole('group', { name: /Début/ });
    const segments = within(group).getAllByRole('spinbutton');
    expect(segments.map((s) => s.textContent)).toEqual(['24', '11', '2026']);
    expect(segments.map((s) => s.getAttribute('aria-label'))).toEqual([
      expect.stringMatching(/jour/i),
      expect.stringMatching(/mois/i),
      expect.stringMatching(/ann/i),
    ]);
  });

  it('suit la langue : en anglais américain, le mois vient en premier', () => {
    setup({ locale: 'en-US' });
    const segments = screen.getAllByRole('spinbutton');
    expect(segments.map((s) => s.textContent)).toEqual(['11', '24', '2026']);
  });

  it('la saisie au clavier d’une date complète appelle onChange en AAAA-MM-JJ', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ defaultValue: null });
    const [day] = screen.getAllByRole('spinbutton');
    await user.click(day!);
    await user.keyboard('25112026');
    expect(onChange).toHaveBeenLastCalledWith('2026-11-25');
  });

  it('une saisie incomplète n’appelle rien', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ defaultValue: null });
    const [day] = screen.getAllByRole('spinbutton');
    await user.click(day!);
    await user.keyboard('25');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('une valeur contrôlée s’affiche et se vide avec null', () => {
    const { rerender } = render(
      <DatePicker label="Fin" locale="fr-FR" messages={MESSAGES} value="2026-12-01" />,
    );
    expect(screen.getAllByRole('spinbutton').map((s) => s.textContent)).toEqual([
      '01',
      '12',
      '2026',
    ]);
    rerender(<DatePicker label="Fin" locale="fr-FR" messages={MESSAGES} value={null} />);
    expect(screen.getAllByRole('spinbutton').every((s) => s.hasAttribute('data-placeholder'))).toBe(
      true,
    );
  });

  it('l’aide décrit le champ ; un message d’erreur le rend invalide', () => {
    setup({ hint: 'Jour ouvré', errorMessage: 'La date est requise.' });
    const group = screen.getByRole('group', { name: /Début/ });
    expect(group.getAttribute('data-invalid')).toBe('true');
    expect(screen.getByText('La date est requise.')).toBeTruthy();
    expect(screen.getByText('Jour ouvré')).toBeTruthy();
  });

  it('un champ inactif ne s’ouvre pas', () => {
    setup({ isDisabled: true });
    expect(opener().hasAttribute('disabled')).toBe(true);
  });
});

describe('DatePicker : calendrier', () => {
  it('s’ouvre au bouton, dans un dialogue nommé, sur le mois de la date, lundi en premier en français', async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener().getAttribute('aria-expanded')).toBe('false');
    await user.click(opener());
    const dialog = await screen.findByRole('dialog');
    expect(
      dialog.getAttribute('aria-labelledby') ?? dialog.getAttribute('aria-label'),
    ).toBeTruthy();
    expect(within(dialog).getByRole('heading', { name: /novembre 2026/i })).toBeTruthy();
    const heads = [...dialog.querySelectorAll('thead th')].map((h) => h.textContent);
    expect(heads).toHaveLength(7);
    expect(heads[0]).toMatch(/^l/i);
    expect(opener().getAttribute('aria-expanded')).toBe('true');
  });

  it('s’ouvre au clavier et met le focus sur le jour choisi', async () => {
    const user = userEvent.setup();
    setup();
    opener().focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog');
    await waitFor(() => expect(document.activeElement).toBe(dayCell(nov(24))));
  });

  it('un clic sur un jour appelle onChange en AAAA-MM-JJ, ferme le calendrier et rend le focus au bouton', async () => {
    const user = userEvent.setup();
    const { onChange } = setup();
    await user.click(opener());
    await user.click(dayCell(nov(25)));
    expect(onChange).toHaveBeenLastCalledWith('2026-11-25');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener()));
    expect(screen.getAllByRole('spinbutton').map((s) => s.textContent)).toEqual([
      '25',
      '11',
      '2026',
    ]);
  });

  it('les flèches parcourent les jours, PageBas passe au mois suivant, Entrée choisit', async () => {
    const user = userEvent.setup();
    const { onChange } = setup();
    await user.click(opener());
    await screen.findByRole('dialog');
    await waitFor(() => expect(document.activeElement).toBe(dayCell(nov(24))));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(dayCell(nov(25)));
    await user.keyboard('{PageDown}');
    expect(await screen.findByRole('heading', { name: /décembre 2026/i })).toBeTruthy();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('2026-12-25');
  });

  it('les flèches du titre changent de mois', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(opener());
    const dialog = await screen.findByRole('dialog');
    // React Aria ajoute un second bouton « Suivant », masqué visuellement, après la grille : on prend le premier.
    const next = () => within(dialog).getAllByRole('button', { name: /suivant/i })[0]!;
    const previous = () => within(dialog).getAllByRole('button', { name: /précédent/i })[0]!;
    await user.click(next());
    expect(within(dialog).getByRole('heading', { name: /décembre 2026/i })).toBeTruthy();
    await user.click(previous());
    await user.click(previous());
    expect(within(dialog).getByRole('heading', { name: /octobre 2026/i })).toBeTruthy();
  });

  it('Échap ferme le calendrier et rend le focus au bouton, sans changer la date', async () => {
    const user = userEvent.setup();
    const { onChange } = setup();
    await user.click(opener());
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener()));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('un appui hors du champ et du calendrier le ferme ; le bouton le bascule ; un appui sur le champ le laisse ouvert', async () => {
    const user = userEvent.setup();
    render(
      <>
        <DatePicker label="Début" locale="fr-FR" messages={MESSAGES} defaultValue="2026-11-24" />
        <p>Ailleurs</p>
      </>,
    );
    await user.click(opener());
    await screen.findByRole('dialog');
    await user.click(screen.getByText('Ailleurs'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(opener());
    await screen.findByRole('dialog');
    // Le bouton est une bascule : un second appui ferme le calendrier (React Aria ne fait qu'ouvrir), un troisième le rouvre.
    await user.click(opener());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(opener());
    await screen.findByRole('dialog');
    // Un appui dans le champ (segments) n'est pas « à l'extérieur » non plus.
    await user.click(screen.getAllByRole('spinbutton')[0]!);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('défaut ouvert, et ouverture contrôlée', async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    setup({ defaultOpen: true, onOpenChange });
    expect(await screen.findByRole('dialog')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('marque aujourd’hui d’un contour (classe), sans changer son chiffre', async () => {
    const user = userEvent.setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 24, 12));
    try {
      setup();
      await user.click(opener());
      await screen.findByRole('dialog');
      expect(cellOf(nov(24)).className).toContain('ath-calendar__cell--today');
      expect(cellOf(nov(25)).className).not.toContain('ath-calendar__cell--today');
    } finally {
      vi.useRealTimers();
    }
  });

  it('n’injecte aucune balise <style>, même en simulant iOS (CSP de production)', async () => {
    const user = userEvent.setup();
    const platform = vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('iPhone');
    const agent = vi
      .spyOn(window.navigator, 'userAgent', 'get')
      .mockReturnValue(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      );
    try {
      setup();
      const before = document.querySelectorAll('style').length;
      await user.click(opener());
      await screen.findByRole('dialog');
      await user.keyboard('{PageDown}');
      expect(document.querySelectorAll('style').length).toBe(before);
      expect(document.documentElement.style.overflow).not.toBe('hidden');
    } finally {
      platform.mockRestore();
      agent.mockRestore();
    }
  });
});

describe('DatePicker : jours ouvrés', () => {
  it('les week-ends et les dates chômées sont indisponibles, barrés (attribut), les jours ouvrés non', async () => {
    const user = userEvent.setup();
    setup({ workingCalendar: WORKING });
    await user.click(opener());
    await screen.findByRole('dialog');
    // Samedi 28 et dimanche 29 : week-end. Jeudi 26 : date chômée. Mercredi 25 : ouvré.
    for (const name of [nov(28), nov(29), nov(26)])
      expect(cellOf(name).hasAttribute('data-unavailable'), String(name)).toBe(true);
    expect(cellOf(nov(25)).hasAttribute('data-unavailable')).toBe(false);
    expect(cellOf(nov(27)).hasAttribute('data-unavailable')).toBe(false);
  });

  it('un jour non ouvré est déclaré inactif au lecteur d’écran (aria-disabled), un jour ouvré non', async () => {
    const user = userEvent.setup();
    setup({ workingCalendar: WORKING });
    await user.click(opener());
    await screen.findByRole('dialog');
    expect(dayCell(nov(28)).getAttribute('aria-disabled')).toBe('true');
    expect(dayCell(nov(26)).getAttribute('aria-disabled')).toBe('true');
    expect(dayCell(nov(25)).hasAttribute('aria-disabled')).toBe(false);
  });

  it('un jour non ouvré ne se choisit pas : aucun appel, le calendrier reste ouvert', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ workingCalendar: WORKING });
    await user.click(opener());
    await user.click(dayCell(nov(28)));
    await user.click(dayCell(nov(26)));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('une date non ouvrée saisie au clavier rend le champ invalide, en direct, avec le message de la langue', async () => {
    const user = userEvent.setup();
    setup({ defaultValue: null, workingCalendar: WORKING });
    const [day] = screen.getAllByRole('spinbutton');
    await user.click(day!);
    await user.keyboard('28112026');
    const group = screen.getByRole('group', { name: /Début/ });
    await waitFor(() => expect(group.getAttribute('data-invalid')).toBe('true'));
    expect(screen.getByText(MESSAGES.unavailable)).toBeTruthy();
  });

  it('les en-têtes de jours sont abrégés sans ambiguïté (mardi et mercredi distincts), dans l’ordre de la langue', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(opener());
    await screen.findByRole('dialog');
    const names = heads();
    expect(new Set(names).size).toBe(7);
    expect(names[0]).toMatch(/^lun/i);
    expect(names[1]).toMatch(/^mar/i);
    expect(names[2]).toMatch(/^mer/i);
  });

  it('le premier jour de la semaine du calendrier ouvré passe avant celui de la langue', async () => {
    const user = userEvent.setup();
    setup({ workingCalendar: { firstDayOfWeek: 7 } });
    await user.click(opener());
    await screen.findByRole('dialog');
    const names = heads();
    expect(names[0]).toMatch(/^dim/i);
    expect(names[1]).toMatch(/^lun/i);
  });

  it('les jours travaillés sont ceux de l’organisation (semaine du dimanche au jeudi)', async () => {
    const user = userEvent.setup();
    setup({ workingCalendar: { workingWeekdays: [7, 1, 2, 3, 4] } });
    await user.click(opener());
    await screen.findByRole('dialog');
    expect(cellOf(nov(29)).hasAttribute('data-unavailable')).toBe(false);
    expect(cellOf(nov(27)).hasAttribute('data-unavailable')).toBe(true);
  });

  it('sans calendrier ouvré, aucun jour n’est indisponible', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(opener());
    await screen.findByRole('dialog');
    expect(cellOf(nov(28)).hasAttribute('data-unavailable')).toBe(false);
  });
});

describe('DatePicker : bornes', () => {
  it('un jour hors des bornes est inactif, sans être « non ouvré », et ne se choisit pas', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({
      min: '2026-11-10',
      max: '2026-11-20',
      defaultValue: '2026-11-15',
    });
    await user.click(opener());
    await screen.findByRole('dialog');
    expect(cellOf(nov(9)).hasAttribute('data-disabled')).toBe(true);
    expect(cellOf(nov(21)).hasAttribute('data-disabled')).toBe(true);
    expect(cellOf(nov(9)).hasAttribute('data-unavailable')).toBe(false);
    expect(cellOf(nov(10)).hasAttribute('data-disabled')).toBe(false);
    await user.click(cellOf(nov(21)));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('une date saisie hors des bornes affiche le message de la langue, avant ou après', async () => {
    const user = userEvent.setup();
    setup({ defaultValue: null, min: '2026-11-10', max: '2026-11-20' });
    const [day] = screen.getAllByRole('spinbutton');
    await user.click(day!);
    await user.keyboard('05112026');
    expect(await screen.findByText(MESSAGES.beforeMin)).toBeTruthy();
    await user.keyboard('{Shift>}{Tab}{Tab}{/Shift}');
    await user.keyboard('25112026');
    expect(await screen.findByText(MESSAGES.afterMax)).toBeTruthy();
    expect(screen.queryByText(MESSAGES.beforeMin)).toBeNull();
  });

  it('une borne mal écrite est ignorée', async () => {
    const user = userEvent.setup();
    setup({ min: 'demain' });
    await user.click(opener());
    await screen.findByRole('dialog');
    expect(cellOf(nov(1)).hasAttribute('data-disabled')).toBe(false);
  });
});

describe('DatePicker : langues et calendriers', () => {
  it('un calendrier non grégorien (bouddhiste) rend toujours du grégorien', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ locale: 'th-TH-u-ca-buddhist', defaultValue: '2026-11-24' });
    // Le champ s'affiche en année 2569 ; la valeur échangée reste 2026-11-24.
    expect(screen.getAllByRole('spinbutton').some((s) => s.textContent === '2569')).toBe(true);
    await user.click(within(screen.getByRole('group')).getByRole('button'));
    await screen.findByRole('dialog');
    const cells = screen.getAllByRole('button').filter((b) => b.hasAttribute('data-selected'));
    expect(cells).toHaveLength(1);
    await user.keyboard('{ArrowRight}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('2026-11-25');
  });

  it('les noms accessibles du bouton et des flèches suivent la langue', async () => {
    const user = userEvent.setup();
    setup({ locale: 'en-US' });
    await user.click(screen.getByRole('button', { name: /calendar/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByRole('button', { name: /next/i }).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('heading', { name: /November 2026/ })).toBeTruthy();
  });
});

describe('DatePicker : accessibilité', () => {
  it('n’a aucun défaut d’accessibilité détectable, fermé puis ouvert, avec un calendrier ouvré', async () => {
    const user = userEvent.setup();
    const { container } = setup({ workingCalendar: WORKING, hint: 'Jours ouvrés seulement' });
    expect(await violationsOf(container)).toEqual([]);
    await user.click(opener());
    await screen.findByRole('dialog');
    expect(await violationsOf(document.body)).toEqual([]);
  });

  it('n’a aucun défaut non plus invalide ou sans libellé visible', async () => {
    const { container } = setup({ hideLabel: true, errorMessage: 'Choisissez un jour ouvré.' });
    expect(await violationsOf(container)).toEqual([]);
  });
});
