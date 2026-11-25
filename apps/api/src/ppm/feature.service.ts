import { CanActivate, ExecutionContext, Inject, Injectable, NotFoundException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthedRequest } from '../auth/auth.guard';
import { Db, type Actor } from '../core/db';
import { OrgResolver } from '../core/http';
import { validation } from '../core/errors';
import { audit } from '../core/tracker.service';

/**
 * Fonctionnalités PPM activables par organisation, avec leur valeur par défaut. Le socle livré (portefeuilles, équipes) est actif ;
 * ce qui n'est pas encore construit (finances, demandes) est inactif. Ajouter une clé ici suffit à la rendre pilotable.
 * `ppm.capacity` (capacité, allocations, dépendances, temps passé) n'est pas dans cette liste : le module est toujours actif, il
 * n'a pas d'interrupteur et une ligne `organization_feature` à son nom est ignorée (B-07).
 * `ui.v2` n'est pas un module : c'est la bascule de l'interface (B-01, refonte). Inactive, l'organisation reste sur l'ancienne
 * interface ; active, l'ancienne interface renvoie vers la nouvelle (`/v2/`). Aucune route de l'API ne dépend d'elle.
 */
export const FEATURES = {
  'ppm.portfolios': true,
  'ppm.roadmap': true,
  'ppm.finance': false,
  'ppm.demand': false,
  'ui.v2': false,
} as const;
export type FeatureKey = keyof typeof FEATURES;
export const isFeatureKey = (key: string): key is FeatureKey => Object.prototype.hasOwnProperty.call(FEATURES, key);
/** Modules sans interrupteur : toujours actifs, hors de la liste exposée, et refusés par `set`. */
export const ALWAYS_ON = ['ppm.capacity'] as const;

/** Interrupteurs de l'organisation : la ligne de l'organisation l'emporte, sinon la valeur par défaut. */
@Injectable()
export class FeatureService {
  constructor(private readonly db: Db) {}

  async all(organizationId: string): Promise<Record<FeatureKey, boolean>> {
    const rows = await this.db.tx(organizationId, async (c) => (await c.query('select key, enabled from organization_feature')).rows as Array<{ key: string; enabled: boolean }>);
    const out: Record<string, boolean> = { ...FEATURES };
    for (const r of rows) if (isFeatureKey(r.key)) out[r.key] = r.enabled;
    return out as Record<FeatureKey, boolean>;
  }

  async enabled(organizationId: string, key: FeatureKey): Promise<boolean> {
    return (await this.all(organizationId))[key];
  }

  async set(organizationId: string, key: string, enabled: boolean, actor: Actor): Promise<Record<FeatureKey, boolean>> {
    if ((ALWAYS_ON as readonly string[]).includes(key)) throw validation([`module toujours actif, sans interrupteur : ${key}`]);
    if (!isFeatureKey(key)) throw validation([`fonctionnalité inconnue : ${key}`]);
    await this.db.tx(organizationId, async (c) => {
      await c.query(
        `insert into organization_feature (organization_id, key, enabled, updated_by) values ($1,$2,$3,$4)
         on conflict (organization_id, key) do update set enabled = excluded.enabled, updated_by = excluded.updated_by, updated_at = now()`,
        [organizationId, key, enabled, actor.id]);
      await audit(c, organizationId, actor, 'feature.set', `feature:${key}`, { enabled });
    });
    return this.all(organizationId);
  }
}

export const FEATURE_KEY = 'athena:feature';
/** Marque une route ou un contrôleur : sans la fonctionnalité, la route est introuvable (404), comme si elle n'existait pas. */
export const RequiresFeature = (key: FeatureKey) => SetMetadata(FEATURE_KEY, key);

@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(FeatureService) private readonly features: FeatureService,
    @Inject(OrgResolver) private readonly orgs: OrgResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<FeatureKey | undefined>(FEATURE_KEY, [context.getHandler(), context.getClass()]);
    if (!key) return true;
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    if (!request.principal) return true; // la garde d'authentification a déjà refusé les requêtes anonymes
    const { organizationId } = await this.orgs.resolve(request.principal);
    if (!(await this.features.enabled(organizationId, key))) throw new NotFoundException();
    return true;
  }
}
