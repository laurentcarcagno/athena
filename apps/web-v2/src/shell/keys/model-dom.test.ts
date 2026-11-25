// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isActionable, ownsKeystrokes } from './model';

describe('où la frappe est pour quelqu’un d’autre', () => {
  const make = (html: string): HTMLElement => {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
    return host.firstElementChild as HTMLElement;
  };

  it('champ de saisie, zone de texte, liste de choix, éditeur et menu gardent leurs lettres', () => {
    for (const html of [
      '<input type="text" />',
      '<input />',
      '<input type="search" />',
      '<input type="email" />',
      '<textarea></textarea>',
      '<select><option>a</option></select>',
      '<div contenteditable="true">x</div>',
      '<div role="textbox" tabindex="0"></div>',
      '<div role="menu"><div role="menuitem" tabindex="0">a</div></div>',
      '<div role="listbox"><div role="option" tabindex="0">a</div></div>',
      '<div role="combobox" tabindex="0"></div>',
    ]) {
      const el = make(html);
      const target = el.querySelector('[role="menuitem"], [role="option"], option') ?? el;
      expect(ownsKeystrokes(target), html).toBe(true);
    }
  });

  it('case, bouton radio, bouton, lien et page nue laissent passer la frappe', () => {
    for (const html of [
      '<input type="checkbox" />',
      '<input type="radio" />',
      '<input type="button" />',
      '<button>x</button>',
      '<a href="/x">x</a>',
      '<div tabindex="-1">x</div>',
    ])
      expect(ownsKeystrokes(make(html)), html).toBe(false);
    expect(ownsKeystrokes(document.body)).toBe(false);
    expect(ownsKeystrokes(null)).toBe(false);
  });

  it('un contrôle qui s’actionne à Entrée garde cette touche', () => {
    for (const html of [
      '<button>x</button>',
      '<a href="/x">x</a>',
      '<input type="checkbox" />',
      '<div role="gridcell" tabindex="0"></div>',
      '<div role="option" tabindex="0"></div>',
    ])
      expect(isActionable(make(html)), html).toBe(true);
    expect(isActionable(make('<div tabindex="-1">x</div>'))).toBe(false);
    expect(isActionable(document.body)).toBe(false);
  });
});
