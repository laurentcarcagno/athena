import { Fragment, useMemo, type ReactNode } from 'react';
import { Link } from 'react-aria-components';
import { cx } from './cx';
import { KeyChip } from './KeyChip';
import { parseMarkdown, type Block, type Inline } from './markdown-model';

/** Une personne que l'on peut mentionner : `@identifiant` dans le texte, nom écrit à l'affichage. */
export interface Mentionable {
  /** Identifiant écrit après `@` (lettres, chiffres, point, tiret, soulignement), unique et sans casse. */
  handle: string;
  /** Nom complet, affiché à la place de l'identifiant dans un texte lu. */
  name: string;
}

const NO_PEOPLE: readonly Mentionable[] = [];

export interface MarkdownViewProps {
  /** Texte Markdown. Il n'est jamais interprété comme du HTML. */
  source: string;
  /** Personnes connues : une mention qui n'en fait pas partie reste du texte. */
  mentionables?: readonly Mentionable[];
  /** Adresse de la page d'un ticket : sans elle, une clé s'affiche en police à chasse fixe mais n'est pas un lien. */
  ticketHref?: (key: string) => string;
  /** Adresse du profil d'une personne : sans elle, une mention s'affiche sans être un lien. */
  mentionHref?: (handle: string) => string;
  /** Niveau du titre HTML qui correspond à `#` (3 par défaut : la page porte déjà un `h1` et des `h2`). Les suivants descendent, jusqu'à 6. */
  headingLevel?: 2 | 3 | 4 | 5;
  className?: string;
}

type Context = Required<Pick<MarkdownViewProps, 'headingLevel'>> &
  Pick<MarkdownViewProps, 'ticketHref' | 'mentionHref'> & {
    people: ReadonlyMap<string, Mentionable>;
  };

function inline(nodes: readonly Inline[], context: Context): ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={index}>{node.value}</Fragment>;
      case 'break':
        return <br key={index} />;
      case 'strong':
        return <strong key={index}>{inline(node.children, context)}</strong>;
      case 'em':
        return <em key={index}>{inline(node.children, context)}</em>;
      case 'code':
        return (
          <code key={index} className="ath-prose__code">
            {node.value}
          </code>
        );
      case 'link':
        return (
          <Link key={index} href={node.href} className="ath-prose__link" rel="noopener noreferrer">
            {inline(node.children, context)}
          </Link>
        );
      case 'mention': {
        const person = context.people.get(node.handle.toLowerCase());
        if (!person) return <Fragment key={index}>{`@${node.handle}`}</Fragment>;
        const chip = `@${person.name}`;
        return context.mentionHref ? (
          <Link
            key={index}
            href={context.mentionHref(person.handle)}
            className="ath-prose__mention"
          >
            {chip}
          </Link>
        ) : (
          <span key={index} className="ath-prose__mention">
            {chip}
          </span>
        );
      }
      case 'ticket':
        return context.ticketHref ? (
          <Link key={index} href={context.ticketHref(node.key)} className="ath-prose__link">
            <KeyChip>{node.key}</KeyChip>
          </Link>
        ) : (
          <KeyChip key={index}>{node.key}</KeyChip>
        );
    }
  });
}

function blocks(nodes: readonly Block[], context: Context, tight = false): ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'paragraph':
        // Dans un élément de liste, un paragraphe seul n'a pas d'enveloppe : les puces ne s'écartent pas.
        return tight && nodes.length === 1 ? (
          <Fragment key={index}>{inline(node.children, context)}</Fragment>
        ) : (
          <p key={index}>{inline(node.children, context)}</p>
        );
      case 'heading': {
        const level = Math.min(6, context.headingLevel + node.level - 1);
        const Tag = `h${level}` as 'h2';
        return (
          <Tag key={index} className="ath-prose__heading">
            {inline(node.children, context)}
          </Tag>
        );
      }
      case 'list': {
        const Tag = node.ordered ? 'ol' : 'ul';
        return (
          <Tag
            key={index}
            className="ath-prose__list"
            {...(node.ordered && node.start !== 1 ? { start: node.start } : {})}
          >
            {node.items.map((item, position) => (
              <li key={position}>{blocks(item, context, true)}</li>
            ))}
          </Tag>
        );
      }
      case 'quote':
        return (
          <blockquote key={index} className="ath-prose__quote">
            {blocks(node.children, context)}
          </blockquote>
        );
      case 'code':
        return (
          <pre
            key={index}
            className="ath-prose__pre"
            {...(node.lang ? { 'data-lang': node.lang } : {})}
          >
            <code>{node.value}</code>
          </pre>
        );
    }
  });
}

/**
 * Contenu Markdown mis en forme : la description d'un ticket, un commentaire, l'aperçu de l'éditeur. Il est écrit en éléments
 * React (aucun HTML brut) : une balise saisie reste du texte, une adresse qui n'est pas `http`, `https`, `mailto` ou relative
 * perd son lien. Gras et titres prennent le texte fort, un lien est souligné (la teinte seule n'est pas un signal), une clé de
 * ticket garde la chasse fixe, une mention montre le nom de la personne.
 */
export function MarkdownView({
  source,
  mentionables = NO_PEOPLE,
  ticketHref,
  mentionHref,
  headingLevel = 3,
  className,
}: MarkdownViewProps) {
  const tree = useMemo(() => parseMarkdown(source), [source]);
  const context = useMemo<Context>(
    () => ({
      headingLevel,
      people: new Map(mentionables.map((person) => [person.handle.toLowerCase(), person])),
      ...(ticketHref ? { ticketHref } : {}),
      ...(mentionHref ? { mentionHref } : {}),
    }),
    [headingLevel, mentionables, ticketHref, mentionHref],
  );
  return <div className={cx('ath-prose', className)}>{blocks(tree, context)}</div>;
}
