import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MarkdownView, type Mentionable } from './MarkdownView';
import { violationsOf } from './test-utils';

const people: Mentionable[] = [
  { handle: 'chloe.r', name: 'Chloé Rivière' },
  { handle: 'alice', name: 'Alice Martin' },
];

const html = (container: HTMLElement) => container.querySelector('.ath-prose')!;

describe('MarkdownView', () => {
  it('met le texte en forme : gras, italique, code, citation, listes et titres', () => {
    const { container } = render(
      <MarkdownView
        source={
          '# Titre\n\nUn **doit** et *doux* et `code`.\n\n> cité\n\n- un\n- deux\n\n1. a\n2. b\n\n```\nbloc\n```'
        }
      />,
    );
    const root = html(container);
    expect(root.querySelector('h3')?.textContent).toBe('Titre');
    expect(root.querySelector('strong')?.textContent).toBe('doit');
    expect(root.querySelector('em')?.textContent).toBe('doux');
    expect(root.querySelector('p code.ath-prose__code')?.textContent).toBe('code');
    expect(root.querySelector('blockquote')?.textContent).toBe('cité');
    expect(root.querySelectorAll('ul > li')).toHaveLength(2);
    expect(root.querySelectorAll('ol > li')).toHaveLength(2);
    expect(root.querySelector('pre > code')?.textContent).toBe('bloc');
  });

  it('un élément de liste sans enveloppe de paragraphe quand il n’a qu’un paragraphe', () => {
    const { container } = render(<MarkdownView source={'- un\n- deux'} />);
    expect(container.querySelector('li p')).toBeNull();
  });

  it('les niveaux de titre partent de `headingLevel` et s’arrêtent à 6', () => {
    const { container } = render(<MarkdownView source={'# a\n## b\n###### c'} headingLevel={5} />);
    expect([...container.querySelectorAll('.ath-prose__heading')].map((h) => h.tagName)).toEqual([
      'H5',
      'H6',
      'H6',
    ]);
  });

  it('n’écrit jamais de HTML brut : une balise saisie reste du texte', () => {
    const { container } = render(
      <MarkdownView
        source={'<img src=x onerror=alert(1)> <script>alert(1)</script> <b>gras</b>'}
      />,
    );
    const root = html(container);
    expect(root.querySelector('img, script, b')).toBeNull();
    expect(root.textContent).toContain('<script>alert(1)</script>');
  });

  it('un lien http est un lien ; un lien javascript perd son lien et garde son texte', () => {
    const source = '[ok](https://x.example/a) et [piège](javascript:alert(1))';
    const { container } = render(<MarkdownView source={source} />);
    const links = [...container.querySelectorAll('a')];
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('https://x.example/a');
    expect(links[0]?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(container.textContent).toContain('piège');
    expect(container.innerHTML).not.toMatch(/href="javascript/i);
  });

  it('un lien est souligné par sa classe (le soulignement est le signal, pas la teinte)', () => {
    const { container } = render(<MarkdownView source="[a](/p/SAT1)" />);
    expect(container.querySelector('a')?.className).toContain('ath-prose__link');
  });

  it('une clé de ticket garde la chasse fixe ; avec ticketHref c’est un lien vers la fiche', () => {
    const plain = render(<MarkdownView source="voir SAT1-REQ-0042" />);
    expect(plain.container.querySelector('a')).toBeNull();
    expect(plain.container.querySelector('.ath-key')?.textContent).toBe('SAT1-REQ-0042');
    plain.unmount();

    const linked = render(
      <MarkdownView source="voir SAT1-REQ-0042" ticketHref={(key) => `/p/SAT1/a/${key}`} />,
    );
    const a = linked.container.querySelector('a')!;
    expect(a.getAttribute('href')).toBe('/p/SAT1/a/SAT1-REQ-0042');
    expect(a.querySelector('.ath-key')?.textContent).toBe('SAT1-REQ-0042');
  });

  it('une mention connue montre le nom de la personne, une mention inconnue reste du texte', () => {
    const { container } = render(
      <MarkdownView source="merci @Chloe.R et @inconnu" mentionables={people} />,
    );
    const mentions = container.querySelectorAll('.ath-prose__mention');
    expect(mentions).toHaveLength(1);
    expect(mentions[0]?.textContent).toBe('@Chloé Rivière');
    expect(mentions[0]?.tagName).toBe('SPAN');
    expect(container.textContent).toContain('@inconnu');
  });

  it('avec mentionHref, une mention connue est un lien vers le profil', () => {
    const { container } = render(
      <MarkdownView
        source="@alice"
        mentionables={people}
        mentionHref={(handle) => `/personnes/${handle}`}
      />,
    );
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/personnes/alice');
  });

  it('un texte saisi ne plante pas le rendu : 5 000 citations, 1 000 listes imbriquées, 5 000 gras', () => {
    const sources = [
      '>'.repeat(5000),
      Array.from({ length: 1000 }, (_, i) => `${'  '.repeat(i)}- n${i}`).join('\n'),
      `${'**a '.repeat(2500)}${'** '.repeat(2500)}`,
    ];
    for (const source of sources) {
      const { container, unmount } = render(<MarkdownView source={source} />);
      expect(container.querySelector('.ath-prose')).not.toBeNull();
      unmount();
    }
  });

  it('un retour à la ligne devient un saut de ligne', () => {
    const { container } = render(<MarkdownView source={'a\nb'} />);
    expect(container.querySelector('p br')).not.toBeNull();
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(
      <MarkdownView
        source={
          '# Titre\n\nTexte avec [lien](https://x.example), SAT1-REQ-0042 et @alice.\n\n- a\n  - b\n\n> citation\n\n```\ncode\n```'
        }
        mentionables={people}
        ticketHref={(key) => `/a/${key}`}
      />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});
