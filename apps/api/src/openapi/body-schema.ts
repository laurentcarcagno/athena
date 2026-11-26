import { SetMetadata } from '@nestjs/common';
import type { ZodType } from 'zod';

export const BODY_SCHEMA_KEY = 'athena:body-schema';
export const RAW_BODY_KEY = 'athena:raw-body';

/** Corps binaire brut (ex. envoi d'un fichier) : décrit comme `application/octet-stream`. */
export const RawBody = () => SetMetadata(RAW_BODY_KEY, true);

/** Déclare le schéma zod du corps d'une route : il alimente le document OpenAPI (la validation reste dans parseBody). */
export const BodySchema = (schema: ZodType) => SetMetadata(BODY_SCHEMA_KEY, schema);

export const LOCKED_KEY = 'athena:locked';

/**
 * Route qui peut répondre `423 Locked` : l'écriture porte sur un ticket dont une autre personne tient le verrou d'édition (D-39). `holder` : le corps nomme le
 * titulaire (routes de personnes) ; `public` : le corps ne donne que le ticket et l'échéance (webhook entrant, l'expéditeur n'est pas une personne du projet).
 */
export const Locked = (kind: 'holder' | 'public' = 'holder') => SetMetadata(LOCKED_KEY, kind);
