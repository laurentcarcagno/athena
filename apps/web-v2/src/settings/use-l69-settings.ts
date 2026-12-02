import { useCallback } from 'react';
import { api } from '@athena/web-core';
import {
  readImportReport,
  readInboundCreated,
  type ImportReportView,
  type InboundCreated,
} from './l69-model';

/**
 * Les écritures des deux livrables de L69 (phase J) dans les Paramètres du projet : la source entrante de la
 * section Intégrations (`POST /v1/projects/:p/inbound-sources`) et l'import Jira/Tuleap de la section Import
 * (`POST /v1/projects/:p/import`). Toutes deux sont réservées au rôle `athena-admin` côté serveur.
 *
 * Règle de la phase J : l'aperçu d'impact est rendu avant « Valider » — pour la source entrante, calculé côté
 * client depuis le formulaire (B-25) ; pour l'import, c'est la simulation `dryRun` de l'API, dont le rapport est
 * affiché avant le bouton « Importer ».
 */

const enc = encodeURIComponent;

/** Les écritures de la section Intégrations (L66 + source entrante L69), réservées à `athena-admin`. */
export function useInboundWrites(project: string) {
  const base = `/v1/projects/${enc(project)}`;
  /** `POST …/inbound-sources` : crée la source ; renvoie `{ secret, path }` affichés une seule fois. */
  const createSource = useCallback(
    async (body: { name: string; mapping: unknown }): Promise<InboundCreated> => {
      const raw = await api<unknown>('POST', `${base}/inbound-sources`, body);
      const created = readInboundCreated(raw);
      if (created === null) throw new Error('Réponse illisible');
      return created;
    },
    [base],
  );
  return { createSource };
}

/** Les écritures de la section Import (L69), réservées à `athena-admin`. */
export function useImportWrites(project: string) {
  const base = `/v1/projects/${enc(project)}`;
  /** `POST …/import` : simulation (`dryRun` vrai, sans écriture) ou import appliqué ; renvoie le rapport. */
  const run = useCallback(
    async (body: Record<string, unknown>): Promise<ImportReportView> => {
      const raw = await api<unknown>('POST', `${base}/import`, body);
      return readImportReport(raw);
    },
    [base],
  );
  return { run };
}
