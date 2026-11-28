/**
 * Icônes : tracés locaux sur une grille de 24, à lire avec un trait de `size.icon-stroke` (2), des extrémités et des jointures
 * arrondies, sans remplissage. Aucune bibliothèque d'icônes, aucune requête réseau. Une icône qui n'a que des points
 * (`more`, `list`) s'écrit avec des segments de longueur nulle (`h.01`) que le trait arrondi rend en disque.
 * Un nom est en minuscules et tirets : c'est lui que le reste de la v2 écrit (`<Icon name="search" />`).
 */
const CIRCLE_R9 = 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z';

export const ICON_PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M20 20l-4.2-4.2',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12 M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-up': 'M6 15l6-6 6 6',
  'chevron-left': 'M15 6l-6 6 6 6',
  'chevron-right': 'M9 6l6 6-6 6',
  'arrow-up': 'M12 19V5 M6 11l6-6 6 6',
  'arrow-down': 'M12 5v14 M6 13l6 6 6-6',
  'arrow-left': 'M19 12H5 M11 6l-6 6 6 6',
  'arrow-right': 'M5 12h14 M13 6l6 6-6 6',
  maximize: 'M14 4h6v6 M10 20H4v-6 M20 4l-7 7 M4 20l7-7',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  grip: 'M9 5h.01 M9 12h.01 M9 19h.01 M15 5h.01 M15 12h.01 M15 19h.01',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  'panel-left': 'M4 5h16v14H4z M9 5v14',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z M10 21h4',
  clock: `${CIRCLE_R9} M12 7v5l3 2`,
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  filter: 'M4 5h16l-6 7.5V19l-4 2v-8.5z',
  sliders: 'M4 7h10 M18 7h2 M4 17h2 M10 17h10 M16 4v6 M8 14v6',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8z M5 20c0-3.5 3-6 7-6s7 2.5 7 6',
  inbox: 'M4 13l2-8h12l2 8v6H4z M4 13h5l1 2h4l1-2h5',
  'layout-grid': 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  list: 'M9 6h11 M9 12h11 M9 18h11 M4 6h.01 M4 12h.01 M4 18h.01',
  board: 'M4 5h4v14H4z M10 5h4v9h-4z M16 5h4v12h-4z',
  chart: 'M4 4v16h16 M8 16v-5 M12 16V8 M16 16v-3',
  calendar: 'M5 5h14v15H5z M5 10h14 M9 3v4 M15 3v4',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  file: 'M6 3h8l4 4v14H6z M14 3v4h4',
  info: `${CIRCLE_R9} M12 11v5 M12 8h.01`,
  'alert-circle': `${CIRCLE_R9} M12 8v5 M12 16h.01`,
  'alert-triangle': 'M12 4l9 16H3z M12 10v4 M12 17h.01',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  edit: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3',
  copy: 'M9 9h11v11H9z M5 15V4h11',
  'external-link': 'M14 4h6v6 M20 4l-9 9 M18 14v5H5V6h5',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
  download: 'M12 4v11 M7 11l5 5 5-5 M5 20h14',
  upload: 'M12 16V5 M7 9l5-5 5 5 M5 20h14',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14 M16 5v14',
  stop: 'M7 7h10v10H7z',
  lock: 'M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3',
  'log-out': 'M10 5H5v14h5 M15 8l4 4-4 4 M19 12H9',
  'wifi-off':
    'M4 4l16 16 M12 19h.01 M8.5 15.5a5 5 0 0 1 7 0 M5 12a10 10 0 0 1 3.5-2.3 M19 12a10 10 0 0 0-3-2.2',
  refresh: 'M20 11a8 8 0 0 0-14-4L4 9 M4 4v5h5 M4 13a8 8 0 0 0 14 4l2-2 M20 20v-5h-5',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7z M7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M10 5h7 M7 19h7 M14 5l-4 14',
  code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5',
  quote: 'M5 5v14 M10 8h10 M10 12h10 M10 16h6',
  users:
    'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7z M2.5 20c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14.8c2.2.6 3.5 2.3 3.5 5.2',
  briefcase: 'M3 8h18v12H3z M9 8V5h6v3 M3 13h18',
  wallet: 'M3 7h15a3 3 0 0 1 3 3v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 7l2-3h11 M16 14h.01',
  shield: 'M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z',
  gauge: 'M4 17a8 8 0 1 1 16 0 M12 17l4-5',
  keyboard: 'M3 6h18v12H3z M7 10h.01 M11 10h.01 M15 10h.01 M19 10h.01 M7 14h10',
  puzzle: 'M5 9h4V6a2 2 0 1 1 4 0v3h4v4h-3a2 2 0 1 0 0 4h3v3H5z',
  'panel-left-close': 'M4 5h16v14H4z M9 5v14 M16 9l-3 3 3 3',
  'panel-left-open': 'M4 5h16v14H4z M9 5v14 M13 9l3 3-3 3',
  'list-ordered':
    'M10 6h10 M10 12h10 M10 18h10 M4 6l2-1.5V9 M4 14.5c0.3-1 2.5-1 2.5 0.3 0 1.3-2.5 2-2.5 3.2h2.7',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export const ICON_NAMES = Object.keys(ICON_PATHS) as IconName[];
