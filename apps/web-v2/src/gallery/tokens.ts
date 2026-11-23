import type { TokenName } from '@athena/tokens-v2';

/**
 * Jetons montrés par la galerie. Chaque nom est vérifié par le typage (`TokenName` vient du générateur) : un jeton retiré ou renommé
 * fait échouer `tsc` ici. Les clés (`validated`, `at-risk`…) sont aussi celles du dictionnaire de la galerie.
 */

export const SURFACES = [
  'canvas',
  'rail',
  'surface',
  'sunken',
  'field',
  'hover',
  'selected',
  'muted',
  'strong',
  'track',
  'disabled',
] as const;
export const surface = (key: (typeof SURFACES)[number]): TokenName => `--ath-color-bg-${key}`;

export const BORDERS = ['subtle', 'default', 'field', 'control', 'strong'] as const;
export const border = (key: (typeof BORDERS)[number]): TokenName => `--ath-color-border-${key}`;

export const TEXTS = ['strong', 'default', 'soft', 'muted', 'subtle', 'prose', 'disabled'] as const;
export const text = (key: (typeof TEXTS)[number]): TokenName => `--ath-color-text-${key}`;

/** Clé du jeton, clé du dictionnaire. */
export const STATES = [
  ['validated', 'validated'],
  ['in-progress', 'inProgress'],
  ['at-risk', 'atRisk'],
  ['blocking', 'blocking'],
  ['suspect', 'suspect'],
] as const;
export type StateKey = (typeof STATES)[number][0];
export type StatePart = 'bg' | 'fg' | 'border' | 'solid';
export const state = (key: StateKey, part: StatePart): TokenName =>
  `--ath-color-state-${key}-${part}`;

export const HUES = [
  'gray',
  'slate',
  'blue',
  'sky',
  'teal',
  'green',
  'lime',
  'yellow',
  'orange',
  'red',
  'pink',
  'purple',
] as const;
export type HueKey = (typeof HUES)[number];
export const hue = (key: HueKey, part: StatePart): TokenName => `--ath-color-hue-${key}-${part}`;

export const DATA_SERIES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const data = (n: (typeof DATA_SERIES)[number]): TokenName => `--ath-color-data-${n}`;

export const TYPOGRAPHY = [
  'kpi',
  'page-title',
  'view-title',
  'section-title',
  'card-title',
  'body',
  'body-strong',
  'control',
  'secondary',
  'label',
  'block-label',
  'mono',
  'mono-sm',
  'micro',
  'cell',
] as const;
export type TypographyKey = (typeof TYPOGRAPHY)[number];
export type TypographyPart = 'family' | 'size' | 'weight' | 'letter-spacing' | 'line-height';
export const typography = (key: TypographyKey, part: TypographyPart): TokenName =>
  `--ath-text-${key}-${part}`;

export const GAPS = ['hair', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl'] as const;
export const gap = (key: (typeof GAPS)[number]): TokenName => `--ath-gap-${key}`;

export const RADII = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl', 'full'] as const;
export const radius = (key: (typeof RADII)[number]): TokenName => `--ath-radius-${key}`;

export const ELEVATIONS = ['bulk-bar', 'palette'] as const;
export const elevation = (key: (typeof ELEVATIONS)[number]): TokenName => `--ath-elevation-${key}`;

export const MOTION = ['fast', 'base', 'slow'] as const;
export const motion = (key: (typeof MOTION)[number]): TokenName => `--ath-motion-duration-${key}`;

export const SHELL = [
  'rail',
  'rail-collapsed',
  'topbar',
  'search',
  'drawer',
  'drawer-max',
  'aside',
  'palette',
  'row',
  'row-rich',
] as const;
export type ShellKey = (typeof SHELL)[number];
export const shell = (key: ShellKey): TokenName => `--ath-size-${key}`;

/** Nom d'un jeton sans le préfixe `--ath-` : ce qu'on lit dans les sources et dans la documentation. */
export const stem = (name: TokenName): string => name.slice('--ath-'.length);

/** Clé d'exemple pour la ligne de tableau (format `SAT1-REQ-0042`). */
export const SAMPLE_KEY = 'SAT1-REQ-0042';
