import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Link } from 'react-aria-components';
import { cx } from './cx';
import { edgePaths, limitLinks, type Edge, type LinkSide, type Rect } from './graph-model';
import { KeyChip } from './KeyChip';
import { StatePill, StatusPill, type StatusTone } from './Pill';

export interface GraphStatus {
  label: string;
  tone: StatusTone;
}

export interface GraphLink {
  /** Identifiant du lien (unique dans le graphe). */
  id: string;
  /** Clé du ticket relié. */
  key: string;
  title: string;
  /** Adresse de la fiche du ticket relié. */
  href: string;
  /**
   * Côté du flux de traçabilité : `upstream`, ce ticket précède le ticket central (colonne de gauche, la flèche va de lui au centre) ;
   * `downstream`, il le suit (colonne de droite, la flèche va du centre à lui). L'appelant décide quelle relation est en amont ou en
   * aval (une exigence parente en amont, un test ou une tâche en aval) : les flèches suivent toujours le sens de lecture, quel que
   * soit le verbe de la relation.
   */
  side: LinkSide;
  /** Nom de la relation, du point de vue du ticket central (« vérifiée par », « raffine »). Il est écrit sur le nœud. */
  relation: string;
  status?: GraphStatus;
  /** Lien suspect : liaison en tirets, nœud en pointillés et pastille « Suspect » (la teinte ne porte jamais seule). */
  suspect?: boolean;
}

export interface LinkGraphMessages {
  /** Nom du graphe (« Liens de SAT1-REQ-0042 »). */
  label: string;
  /** Titre du groupe de gauche (« En amont »). */
  upstream: string;
  /** Titre du groupe de droite (« En aval »). */
  downstream: string;
  /** Pastille d'un lien suspect. */
  suspect: string;
  /** Lu devant le ticket central (« Ticket affiché »). */
  current: string;
  /** Nœud qui résume les liens au-delà de `maxPerSide` (« + 3 autres liens »). */
  more: (count: number) => string;
}

export interface LinkGraphProps {
  /** Le ticket au centre. */
  center: { key: string; title: string; status?: GraphStatus };
  links: readonly GraphLink[];
  messages: LinkGraphMessages;
  /** Nombre maximal de nœuds par côté : au-delà, un nœud « + n autres liens » les résume. */
  maxPerSide?: number;
  /** Adresse de la liste complète des liens, quand des nœuds sont masqués. */
  moreHref?: string;
  className?: string;
}

const DEFAULT_MAX_PER_SIDE = 5;

interface Geometry {
  width: number;
  height: number;
  edges: Edge[];
}

const NO_GEOMETRY: Geometry = { width: 0, height: 0, edges: [] };

/**
 * Mesure les nœuds dans la page et en déduit le tracé des liaisons. La mise en page est celle de la feuille de style ; la mesure se
 * refait quand le conteneur ou un nœud change de taille (largeur de page, retour à la ligne, police chargée).
 */
function useEdges(
  root: RefObject<HTMLDivElement | null>,
  links: readonly { id: string; side: LinkSide; suspect: boolean }[],
): Geometry {
  const [geometry, setGeometry] = useState<Geometry>(NO_GEOMETRY);
  const last = useRef('');
  const signature = links.map((link) => `${link.id}:${link.side}:${link.suspect}`).join('|');

  const measure = useCallback(() => {
    const element = root.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const rectOf = (target: Element): Rect => {
      const rect = target.getBoundingClientRect();
      return {
        left: rect.left - box.left,
        top: rect.top - box.top,
        width: rect.width,
        height: rect.height,
      };
    };
    const centerElement = element.querySelector('[data-graph-center]');
    const edges =
      box.width > 0 && centerElement
        ? edgePaths(
            rectOf(centerElement),
            links.flatMap((link) => {
              const node = element.querySelector(`[data-graph-node="${CSS.escape(link.id)}"]`);
              return node
                ? [
                    {
                      id: link.id,
                      rect: rectOf(node),
                      side: link.side,
                      suspect: link.suspect,
                    },
                  ]
                : [];
            }),
          )
        : [];
    const next: Geometry = { width: box.width, height: box.height, edges };
    const key = JSON.stringify(next);
    if (key === last.current) return;
    last.current = key;
    setGeometry(next);
    // `links` ne change que par `signature` : la liste est recréée à chaque rendu de l'appelant.
  }, [root, signature]);

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element
      .querySelectorAll('[data-graph-node], [data-graph-center]')
      .forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [root, measure]);

  return geometry;
}

/**
 * Mini-graphe de liens d'un ticket : le ticket au centre, les tickets qui le précèdent à gauche (en amont), ceux qui le suivent à
 * droite (en aval), et une liaison fléchée dans le sens de lecture (amont, centre, aval).
 *
 * - **Le sens ne repose pas sur le dessin.** Chaque nœud écrit la relation (« vérifiée par »), chaque côté a son titre, et l'ordre de
 *   lecture est amont, centre, aval. Les liaisons (SVG, masquées aux lecteurs d'écran) renforcent ce que le texte dit déjà.
 * - **Chaque nœud est un lien** vers la fiche du ticket. Un lien suspect a une liaison en tirets, un nœud en pointillés et une
 *   pastille « Suspect » : la teinte n'est jamais seule.
 * - **Largeur** : trois colonnes quand elles tiennent (`size.graph-node`), sinon les groupes passent l'un sous l'autre sans liaison
 *   tracée. Le graphe n'est pas une carte à déplacer : pas de glisser, pas de zoom (le mini-graphe sert à lire, la matrice et la
 *   liste servent à agir).
 */
export function LinkGraph({
  center,
  links,
  messages,
  maxPerSide = DEFAULT_MAX_PER_SIDE,
  moreHref,
  className,
}: LinkGraphProps) {
  const root = useRef<HTMLDivElement>(null);
  const markers = useId().replace(/:/g, '');
  const upstream = useMemo(
    () =>
      limitLinks(
        links.filter((l) => l.side === 'upstream'),
        maxPerSide,
      ),
    [links, maxPerSide],
  );
  const downstream = useMemo(
    () =>
      limitLinks(
        links.filter((l) => l.side === 'downstream'),
        maxPerSide,
      ),
    [links, maxPerSide],
  );
  const shown = useMemo(
    () =>
      [...upstream.shown, ...downstream.shown].map((l) => ({
        id: l.id,
        side: l.side,
        suspect: l.suspect === true,
      })),
    [upstream.shown, downstream.shown],
  );
  const geometry = useEdges(root, shown);

  const group = (side: LinkSide, title: string, part: { shown: GraphLink[]; hidden: number }) =>
    part.shown.length === 0 && part.hidden === 0 ? null : (
      <div
        role="group"
        aria-labelledby={`${markers}-${side}`}
        className={cx('ath-graph__side', `ath-graph__side--${side}`)}
      >
        <p id={`${markers}-${side}`} className="ath-graph__heading">
          {title}
        </p>
        <ul className="ath-graph__list">
          {part.shown.map((link) => (
            <li key={link.id}>
              <Link
                href={link.href}
                data-graph-node={link.id}
                className={cx('ath-graph__node', link.suspect && 'ath-graph__node--suspect')}
              >
                <span className="ath-graph__relation">{link.relation}</span>
                <KeyChip>{link.key}</KeyChip>
                <span className="ath-graph__title">{link.title}</span>
                {link.status || link.suspect ? (
                  <span className="ath-graph__meta">
                    {link.status ? (
                      <StatusPill
                        tone={link.status.tone}
                        label={link.status.label}
                        appearance="dot"
                      />
                    ) : null}
                    {link.suspect ? <StatePill state="suspect" label={messages.suspect} /> : null}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
          {part.hidden > 0 ? (
            <li className="ath-graph__more">
              {moreHref ? (
                <Link href={moreHref} className="ath-graph__more-link">
                  {messages.more(part.hidden)}
                </Link>
              ) : (
                <span>{messages.more(part.hidden)}</span>
              )}
            </li>
          ) : null}
        </ul>
      </div>
    );

  return (
    <div ref={root} role="group" aria-label={messages.label} className={cx('ath-graph', className)}>
      <svg
        className="ath-graph__edges"
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          {(['edge', 'suspect'] as const).map((kind) => (
            <marker
              key={kind}
              id={`${markers}-${kind}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="4"
              markerHeight="4"
              orient="auto"
            >
              <path
                d="M 1 1 L 9 5 L 1 9 z"
                className={cx(
                  'ath-graph__arrow',
                  kind === 'suspect' && 'ath-graph__arrow--suspect',
                )}
              />
            </marker>
          ))}
        </defs>
        {geometry.edges.map((edge) => (
          <path
            key={edge.id}
            d={edge.d}
            className={cx('ath-graph__edge', edge.suspect && 'ath-graph__edge--suspect')}
            markerEnd={`url(#${markers}-${edge.suspect ? 'suspect' : 'edge'})`}
          />
        ))}
      </svg>
      {group('upstream', messages.upstream, upstream)}
      <div className="ath-graph__core">
        <div
          data-graph-center=""
          aria-current="true"
          className="ath-graph__node ath-graph__node--center"
        >
          <span className="ath-visually-hidden">{messages.current}</span>
          <KeyChip>{center.key}</KeyChip>
          <span className="ath-graph__title">{center.title}</span>
          {center.status ? (
            <span className="ath-graph__meta">
              <StatusPill tone={center.status.tone} label={center.status.label} appearance="dot" />
            </span>
          ) : null}
        </div>
      </div>
      {group('downstream', messages.downstream, downstream)}
    </div>
  );
}
