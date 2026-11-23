import { cx } from './cx';
import { Icon } from './icons/Icon';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  /** Nom complet de la personne : il donne les initiales et le nom accessible. */
  name: string;
  /** `sm` 22, `md` 28 (défaut), `lg` 34 : les jetons `size.avatar.*`. */
  size?: AvatarSize;
  /** `strong` : la personne connectée (aplat d'encre). `neutral` : les autres. */
  tone?: 'neutral' | 'strong';
  /** À poser quand le nom est déjà écrit à côté : l'avatar est alors ignoré des lecteurs d'écran. */
  decorative?: boolean;
  className?: string;
}

/**
 * Initiales d'un nom : la première lettre du premier et du dernier mot, ou les deux premières lettres d'un mot seul. Les lettres
 * sont prises par point de code (un nom accentué ou hors du plan de base reste entier), mises en capitales selon la langue de la page.
 */
export function initialsOf(name: string): string {
  // Un mot est une suite de lettres (avec leurs accents combinés) : le trait d'union et l'apostrophe séparent, les chiffres sont ignorés.
  const words = name.match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];
  const letters = (word: string) => Array.from(word);
  const first = words[0];
  const last = words[words.length - 1];
  if (!first || !last) return '';
  const raw =
    words.length === 1
      ? letters(first).slice(0, 2).join('')
      : (letters(first)[0] ?? '') + (letters(last)[0] ?? '');
  return raw.toLocaleUpperCase();
}

/** Avatar rond avec les initiales de la personne. Il n'est pas interactif ; la photo n'existe pas dans l'API. */
export function Avatar({
  name,
  size = 'md',
  tone = 'neutral',
  decorative,
  className,
}: AvatarProps) {
  const initials = initialsOf(name);
  return (
    <span
      className={cx(
        'ath-avatar',
        size !== 'md' && `ath-avatar--${size}`,
        tone === 'strong' && 'ath-avatar--strong',
        className,
      )}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name })}
    >
      {initials || <Icon name="user" size="sm" />}
    </span>
  );
}
