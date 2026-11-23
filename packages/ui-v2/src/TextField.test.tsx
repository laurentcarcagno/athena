import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './Select';
import { TextArea, TextField } from './TextField';
import { violationsOf } from './test-utils';

describe('TextField', () => {
  it('lie le libellé au champ et reçoit la saisie', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<TextField label="Titre" onChange={onChange} />);
    const input = screen.getByLabelText('Titre');
    expect(input.tagName).toBe('INPUT');
    await user.type(input, 'Reprise');
    expect((input as HTMLInputElement).value).toBe('Reprise');
    expect(onChange).toHaveBeenLastCalledWith('Reprise');
  });

  it('rattache l’aide au champ (aria-describedby)', () => {
    render(<TextField label="Clé" hint="Lettres majuscules et chiffres" />);
    const input = screen.getByLabelText('Clé');
    const hint = screen.getByText('Lettres majuscules et chiffres');
    expect(input.getAttribute('aria-describedby')).toContain(hint.id);
  });

  it('passe en erreur avec errorMessage : aria-invalid, message annoncé, classe d’état', () => {
    render(<TextField label="Clé" errorMessage="Utilisez 2 à 8 lettres ou chiffres." />);
    const input = screen.getByLabelText('Clé');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.hasAttribute('data-invalid')).toBe(true);
    const message = screen.getByText('Utilisez 2 à 8 lettres ou chiffres.');
    expect(input.getAttribute('aria-describedby')).toContain(message.id);
  });

  it('n’est pas en erreur sans errorMessage', () => {
    render(<TextField label="Clé" />);
    expect(screen.getByLabelText('Clé').getAttribute('aria-invalid')).toBeNull();
  });

  it('masque le libellé à l’écran mais le garde pour les lecteurs d’écran', () => {
    render(<TextField label="Rechercher" hideLabel type="search" />);
    expect(screen.getByRole('searchbox', { name: 'Rechercher' })).toBeTruthy();
  });

  it('inactif : non focalisable', async () => {
    const user = userEvent.setup();
    render(<TextField label="Clé" isDisabled />);
    await user.tab();
    expect(document.activeElement).toBe(document.body);
    expect((screen.getByLabelText('Clé') as HTMLInputElement).disabled).toBe(true);
  });

  it('police à chasse fixe avec mono', () => {
    render(<TextField label="Clé" mono />);
    expect(screen.getByLabelText('Clé').className).toContain('ath-input--mono');
  });

  it('n’a aucun défaut d’accessibilité détectable', async () => {
    const { container } = render(
      <div>
        <TextField label="Titre" hint="Une ligne." />
        <TextField label="Clé" errorMessage="Utilisez des lettres." />
        <TextField label="Recherche" hideLabel type="search" />
        <TextArea label="Description" rows={4} />
      </div>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('TextArea', () => {
  it('est une zone de texte à plusieurs lignes, liée à son libellé', async () => {
    const user = userEvent.setup();
    render(<TextArea label="Description" rows={5} />);
    const area = screen.getByLabelText('Description') as HTMLTextAreaElement;
    expect(area.tagName).toBe('TEXTAREA');
    expect(area.rows).toBe(5);
    await user.type(area, 'ligne 1{Enter}ligne 2');
    expect(area.value).toBe('ligne 1\nligne 2');
  });
});

const OPTIONS = [
  { id: 'todo', label: 'À faire' },
  { id: 'doing', label: 'En cours' },
  { id: 'done', label: 'Terminé' },
] as const;

function Controlled({ onChange }: { onChange?: (id: string) => void }) {
  const [value, setValue] = useState<string | null>('todo');
  return (
    <Select
      label="Statut"
      options={OPTIONS}
      value={value}
      onChange={(id) => {
        setValue(id);
        onChange?.(id);
      }}
    />
  );
}

describe('Select', () => {
  it('montre le choix courant sur son bouton et se nomme par son libellé', () => {
    render(<Controlled />);
    const button = screen.getByRole('button', { name: /Statut/ });
    expect(button.textContent).toContain('À faire');
    expect(button.getAttribute('aria-haspopup')).toBe('listbox');
  });

  it('s’ouvre au clavier, se parcourt aux flèches, valide avec Entrée et rend le focus au bouton', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    const button = screen.getByRole('button', { name: /Statut/ });
    await user.tab();
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');
    const list = await screen.findByRole('listbox');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'À faire',
      'En cours',
      'Terminé',
    ]);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('doing');
    await waitFor(() => expect(list.isConnected).toBe(false));
    expect(button.textContent).toContain('En cours');
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('Échap ferme la liste sans changer le choix et rend le focus au bouton', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    const button = screen.getByRole('button', { name: /Statut/ });
    await user.click(button);
    const list = await screen.findByRole('listbox');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(list.isConnected).toBe(false));
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('choisit au pointeur', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: /Statut/ }));
    await user.click(await screen.findByRole('option', { name: 'Terminé' }));
    expect(onChange).toHaveBeenCalledWith('done');
  });

  it('marque l’option choisie (aria-selected) et déclare la langue d’un libellé', async () => {
    const user = userEvent.setup();
    render(
      <Select
        label="Langue"
        defaultValue="en"
        options={[
          { id: 'fr', label: 'Français', lang: 'fr' },
          { id: 'en', label: 'English', lang: 'en' },
        ]}
      />,
    );
    await user.click(screen.getByRole('button', { name: /Langue/ }));
    const options = await screen.findAllByRole('option');
    expect(options.find((o) => o.textContent === 'English')?.getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(options[0]?.querySelector('span')?.getAttribute('lang')).toBe('fr');
  });

  it('affiche le texte d’attente tant que rien n’est choisi, et l’erreur quand elle est donnée', () => {
    render(
      <Select
        label="Priorité"
        placeholder="Choisir une priorité"
        options={[{ id: 'high', label: 'Haute' }]}
        errorMessage="Choisissez une priorité."
      />,
    );
    const button = screen.getByRole('button', { name: /Priorité/ });
    expect(button.textContent).toContain('Choisir une priorité');
    expect(screen.getByText('Choisissez une priorité.')).toBeTruthy();
  });

  it('n’a aucun défaut d’accessibilité détectable, fermé puis ouvert', async () => {
    const user = userEvent.setup();
    const { container } = render(<Controlled />);
    expect(await violationsOf(container)).toEqual([]);
    await user.click(screen.getByRole('button', { name: /Statut/ }));
    await screen.findByRole('listbox');
    expect(await violationsOf(document.body)).toEqual([]);
  });
});
