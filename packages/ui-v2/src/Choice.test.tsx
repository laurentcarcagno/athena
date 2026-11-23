import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox, Radio, RadioGroup, Switch } from './Choice';
import { violationsOf } from './test-utils';

describe('Checkbox', () => {
  it('se coche à Espace et au clic, et annonce son état', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Checkbox onChange={onChange}>Inclure les archivés</Checkbox>);
    const box = screen.getByRole('checkbox', { name: 'Inclure les archivés' }) as HTMLInputElement;
    await user.tab();
    expect(document.activeElement).toBe(box);
    await user.keyboard(' ');
    expect(box.checked).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByText('Inclure les archivés'));
    expect(box.checked).toBe(false);
  });

  it('dessine une coche quand elle est cochée et un tiret quand elle est indéterminée', () => {
    const { rerender } = render(<Checkbox isSelected>Tout</Checkbox>);
    const marks = () => document.querySelector('.ath-choice__box svg path')?.getAttribute('d');
    const check = marks();
    expect(check).toBeTruthy();
    rerender(<Checkbox isIndeterminate>Tout</Checkbox>);
    expect(marks()).toBeTruthy();
    expect(marks()).not.toBe(check);
    expect((screen.getByRole('checkbox') as HTMLInputElement).indeterminate).toBe(true);
  });

  it('sans libellé visible, se nomme par aria-label (case d’une ligne de tableau)', () => {
    render(<Checkbox aria-label="Sélectionner SAT1-REQ-0042" />);
    expect(screen.getByRole('checkbox', { name: 'Sélectionner SAT1-REQ-0042' })).toBeTruthy();
  });

  it('inactive : non focalisable', async () => {
    const user = userEvent.setup();
    render(<Checkbox isDisabled>Verrouillée</Checkbox>);
    await user.tab();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('RadioGroup', () => {
  const group = (onChange?: (v: string) => void) => (
    <RadioGroup label="Portée" defaultValue="project" {...(onChange ? { onChange } : {})}>
      <Radio value="project">Ce projet</Radio>
      <Radio value="all">Tous les projets</Radio>
      <Radio value="mine">Mes projets</Radio>
    </RadioGroup>
  );

  it('est un groupe nommé, de boutons radio, dont un est coché', () => {
    render(group());
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(screen.getByRole('radiogroup', { name: 'Portée' })).toBeTruthy();
    expect(radios.map((r) => r.checked)).toEqual([true, false, false]);
  });

  it('Tab entre dans le groupe sur le choix courant, les flèches déplacent le choix', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(group(onChange));
    await user.tab();
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(document.activeElement).toBe(radios[0]);
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('all');
    expect(document.activeElement).toBe(radios[1]);
    expect(radios.map((r) => r.checked)).toEqual([false, true, false]);
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(onChange).toHaveBeenLastCalledWith('mine');
  });

  it('un seul arrêt de tabulation pour tout le groupe', async () => {
    const user = userEvent.setup();
    render(
      <div>
        {group()}
        <button type="button">Après</button>
      </div>,
    );
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Après' }));
  });

  it('annonce l’erreur du groupe', () => {
    render(
      <RadioGroup label="Portée" errorMessage="Choisissez une portée.">
        <Radio value="a">A</Radio>
      </RadioGroup>,
    );
    expect(screen.getByRole('radiogroup').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Choisissez une portée.')).toBeTruthy();
  });
});

describe('Switch', () => {
  it('est un interrupteur (role switch), basculé par Espace et par clic', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Switch onChange={onChange}>Notifications par courriel</Switch>);
    const toggle = screen.getByRole('switch', {
      name: 'Notifications par courriel',
    }) as HTMLInputElement;
    await user.tab();
    expect(document.activeElement).toBe(toggle);
    await user.keyboard(' ');
    expect(toggle.checked).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByText('Notifications par courriel'));
    expect(toggle.checked).toBe(false);
  });

  it('inactif : non focalisable', async () => {
    const user = userEvent.setup();
    render(<Switch isDisabled>Verrouillé</Switch>);
    await user.tab();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('cases, radios et interrupteurs', () => {
  it('n’ont aucun défaut d’accessibilité détectable', async () => {
    const { container } = render(
      <div>
        <Checkbox>Une case</Checkbox>
        <Checkbox isIndeterminate>Partielle</Checkbox>
        <Checkbox aria-label="Sélectionner la ligne" />
        <RadioGroup label="Portée" defaultValue="a">
          <Radio value="a">A</Radio>
          <Radio value="b">B</Radio>
        </RadioGroup>
        <Switch>Réglage</Switch>
        <Switch isDisabled>Réglage verrouillé</Switch>
      </div>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});
