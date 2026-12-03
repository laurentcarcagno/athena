/**
 * Gabarits proposés et application (L82, phase L) : `GET /v1/me/dashboard/templates?…portée` (`Dashboard_proposed` : les gabarits
 * visibles du type de la portée, ciblant un de mes rôles, filtrés par la nature du projet et mon rôle dans le projet) et
 * `POST /v1/me/dashboard/templates/:clé/apply?…portée` (`Dashboard_apply`, corps `{ mode }`) : `add` ajoute ses onglets après les
 * miens (refusé au-delà de 8 onglets nommés), `replace` remplace tout mon tableau de bord (son premier onglet devient l'onglet
 * principal). Réponse : `{ mode, tabs: [{ id, title }], truncated }` (`truncated` : cartes répétées non posées, faute de place).
 */

export const MAX_NAMED_TABS = 8;

export interface ProposedTemplate {
  key: string;
  name: string;
  description: string;
  tabs: { name: string; cards: number }[];
}

export type ApplyMode = 'add' | 'replace';

export function readProposed(raw: unknown): ProposedTemplate[] | null {
  const list = (raw as { templates?: unknown } | null)?.templates;
  if (!Array.isArray(list)) return null;
  return list.flatMap((t) => {
    if (!t || typeof t !== 'object') return [];
    const o = t as Record<string, unknown>;
    if (typeof o['key'] !== 'string' || typeof o['name'] !== 'string') return [];
    const tabs = Array.isArray(o['tabs'])
      ? (o['tabs'] as unknown[]).flatMap((tab) => {
          const x = tab as { name?: unknown; widgets?: unknown } | null;
          return x && typeof x.name === 'string'
            ? [{ name: x.name, cards: Array.isArray(x.widgets) ? x.widgets.length : 0 }]
            : [];
        })
      : [];
    return [
      {
        key: o['key'],
        name: o['name'],
        description: typeof o['description'] === 'string' ? o['description'] : '',
        tabs,
      },
    ];
  });
}

export interface ApplyResult {
  mode: ApplyMode;
  tabs: { id: string; title: string | null }[];
  truncated: number;
}

export function readApplyResult(raw: unknown): ApplyResult | null {
  const o = raw as { mode?: unknown; tabs?: unknown; truncated?: unknown } | null;
  if (!o || (o.mode !== 'add' && o.mode !== 'replace') || !Array.isArray(o.tabs)) return null;
  return {
    mode: o.mode,
    tabs: o.tabs.flatMap((t) => {
      const x = t as { id?: unknown; title?: unknown } | null;
      return x && typeof x.id === 'string'
        ? [{ id: x.id, title: typeof x.title === 'string' ? x.title : null }]
        : [];
    }),
    truncated: typeof o.truncated === 'number' ? o.truncated : 0,
  };
}

/** Le nombre de cartes d'un gabarit, tous onglets. */
export const cardsOf = (t: ProposedTemplate): number => t.tabs.reduce((n, tab) => n + tab.cards, 0);

/** Vrai si « Ajouter ses onglets » est permis : mes onglets nommés plus les siens tiennent dans le classeur. */
export const canAdd = (t: ProposedTemplate, namedTabs: number): boolean =>
  namedTabs + t.tabs.length <= MAX_NAMED_TABS;

/** L'onglet à ouvrir après l'application : le premier ajouté (`add`), l'onglet principal (`replace`). */
export const tabAfterApply = (result: ApplyResult): string =>
  result.mode === 'add' ? (result.tabs[0]?.id ?? '') : '';
