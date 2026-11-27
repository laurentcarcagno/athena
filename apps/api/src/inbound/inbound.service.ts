import { ITEM_KEY } from '../core/key';
import { randomBytes, randomUUID } from 'node:crypto';
import { ArtifactService } from '../core/artifact.service';
import { Db, type Actor } from '../core/db';
import { conflict, DomainError, forbidden, notFound, validation } from '../core/errors';
import { publicLockedError } from '../core/ticket-lock';
import { LinkService } from '../core/link.service';
import { audit } from '../core/tracker.service';
import { verify } from '../webhooks/signing';
import type { SecretStore } from '../webhooks/webhook.service';
import { MappingSchema, pointer, render, resolveValues, type Mapping } from './mapper';

export const inboundSecretPath = (organizationId: string, project: string, name: string) => `athena/${organizationId}/inbound/${project}/${name}`;

/** Délai après lequel une réservation d'événement restée `pending` (traitement interrompu) peut être reprise. */
const PENDING_SECONDS = 60;

export interface InboundResult {
  duplicate: boolean;
  action: string;
  key?: string;
}

/**
 * Webhooks entrants génériques : une source par projet, un secret HMAC (stocké dans le coffre), un mappage
 * déclaratif. Les commandes s'exécutent sous l'identité `inbound:<source>` avec le rôle minimal : validateurs
 * et conditions du workflow s'appliquent. Idempotence par clé (en-tête ou chemin de la charge utile).
 */
export class InboundService {
  constructor(
    private readonly db: Db,
    private readonly artifacts: ArtifactService,
    private readonly links: LinkService,
    private readonly secrets: SecretStore,
  ) {}

  async createSource(organizationId: string, projectKey: string, name: string, mapping: unknown, actor: Actor): Promise<{ secret: string; path: string }> {
    const parsed = MappingSchema.safeParse(mapping);
    if (!parsed.success) throw validation(parsed.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`));
    this.checkPaths(parsed.data);
    const secret = `inb_${randomBytes(32).toString('hex')}`;
    const orgKey = await this.db.tx(organizationId, async (c) => {
      const project = (await c.query('select id from project where key = $1', [projectKey])).rows[0];
      if (!project) throw notFound(`Projet ${projectKey}`);
      await c.query('insert into inbound_source (organization_id, project_id, name, mapping, created_by) values ($1,$2,$3,$4,$5)', [organizationId, project.id, name, JSON.stringify(parsed.data), actor.id]);
      await audit(c, organizationId, actor, 'inbound.create', `inbound:${projectKey}/${name}`);
      return (await c.query('select key from organization')).rows[0].key as string;
    });
    await this.secrets.put(inboundSecretPath(organizationId, projectKey, name), { secret });
    return { secret, path: `/hooks/in/source/${orgKey}/${projectKey}/${name}` };
  }

  async handle(
    organizationId: string, projectKey: string, name: string, rawBody: string, signature: string | undefined, idempotencyHeader: string | undefined,
  ): Promise<InboundResult> {
    const secret = (await this.secrets.get(inboundSecretPath(organizationId, projectKey, name)))?.['secret'];
    if (!secret || !signature || !verify(secret, signature, rawBody)) throw forbidden('Authentification du webhook refusée.');
    let payload: unknown;
    try { payload = JSON.parse(rawBody); } catch { throw validation(['corps JSON invalide']); }

    const source = await this.db.tx(organizationId, async (c) =>
      (await c.query('select s.id, s.mapping, s.active from inbound_source s join project p on p.id = s.project_id where p.key = $1 and s.name = $2', [projectKey, name])).rows[0],
    );
    if (!source || !source.active) throw forbidden('Authentification du webhook refusée.');
    const mapping = MappingSchema.parse(source.mapping);
    const idempotency = idempotencyHeader ?? (mapping.idempotencyKey ? String(pointer(payload, mapping.idempotencyKey) ?? '') : '');
    const eventKey = idempotency.slice(0, 200);
    // Jeton de cette réservation : lui seul marque l'événement fait ou rend sa clé (une réservation reprise par un autre traitement change de jeton).
    const claim = randomUUID();
    if (idempotency && (await this.claim(organizationId, source.id as string, eventKey, claim)) === 'duplicate') return { duplicate: true, action: mapping.action };
    const actor: Actor = { id: `inbound:${name}`, roles: ['athena-team-member'] };
    try {
      const result = { duplicate: false, ...(await this.execute(organizationId, projectKey, mapping, payload, actor)) };
      if (idempotency) await this.settle(organizationId, source.id as string, eventKey, claim);
      return result;
    } catch (error) {
      if (idempotency && error instanceof DomainError) {
        if (error.code === 'locked') {
          // Ticket verrouillé par une personne (D-39, réponse 423) : l'événement n'a pas été appliqué, la clé est rendue pour que le renvoi de l'expéditeur passe.
          await this.release(organizationId, source.id as string, eventKey, claim);
        } else {
          // Refus qui se reproduirait à l'identique au renvoi : l'événement reste consommé.
          await this.settle(organizationId, source.id as string, eventKey, claim);
        }
      }
      // Une panne imprévue laisse l'événement « en cours » : il se réserve de nouveau après `PENDING_SECONDS`.
      // Le webhook est public (l'expéditeur n'est pas une personne du projet) : le refus ne nomme pas le titulaire du verrou.
      if (error instanceof DomainError && error.code === 'locked') throw publicLockedError(error);
      throw error;
    }
  }

  /**
   * Réserve l'événement par sa clé d'idempotence. `duplicate` : il a déjà été appliqué. Un envoi arrivé pendant l'application du premier (état `pending`)
   * n'est pas un doublon : le premier peut encore échouer et rendre sa clé, donc il reçoit un 409 et l'expéditeur renvoie. Une réservation `pending`
   * plus vieille que `PENDING_SECONDS` (traitement interrompu) est reprise.
   */
  private async claim(organizationId: string, sourceId: string, eventKey: string, claim: string): Promise<'claimed' | 'duplicate'> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const outcome = await this.db.tx(organizationId, async (c) => {
        const inserted = (await c.query(
          "insert into inbound_event (organization_id, source_id, idempotency_key, state, claim) values ($1,$2,$3,'pending',$4) on conflict do nothing", [organizationId, sourceId, eventKey, claim])).rowCount;
        if (inserted) return 'claimed';
        const retaken = (await c.query(
          "update inbound_event set received_at = now(), claim = $4 where source_id = $1 and idempotency_key = $2 and state = 'pending' and received_at < now() - make_interval(secs => $3)",
          [sourceId, eventKey, PENDING_SECONDS, claim])).rowCount;
        if (retaken) return 'claimed';
        const row = (await c.query('select state from inbound_event where source_id = $1 and idempotency_key = $2', [sourceId, eventKey])).rows[0] as { state: 'pending' | 'done' } | undefined;
        return row?.state ?? 'gone';
      });
      if (outcome === 'claimed') return 'claimed';
      if (outcome === 'done') return 'duplicate';
      if (outcome === 'pending') throw conflict('Cet événement est en cours de traitement : renvoyez-le dans quelques secondes.');
      // 'gone' : le premier envoi a rendu sa clé entre-temps, on se réserve l'événement à notre tour.
    }
    throw conflict('Cet événement est en cours de traitement : renvoyez-le dans quelques secondes.');
  }

  /**
   * Marque l'événement fait, si la réservation est encore celle de ce traitement (sinon un autre l'a reprise : elle n'est plus à lui). Une
   * réservation sans jeton (`claim` nul) date d'avant la migration 098 : elle n'a pas de traitement concurrent connu, elle reste à qui la termine.
   */
  private async settle(organizationId: string, sourceId: string, eventKey: string, claim: string): Promise<void> {
    await this.db.tx(organizationId, (c) => c.query("update inbound_event set state = 'done' where source_id = $1 and idempotency_key = $2 and (claim is null or claim = $3)", [sourceId, eventKey, claim]));
  }

  /** Rend la clé d'idempotence (le renvoi de l'expéditeur sera appliqué), si la réservation est encore celle de ce traitement ou d'avant la migration 098. */
  private async release(organizationId: string, sourceId: string, eventKey: string, claim: string): Promise<void> {
    await this.db.tx(organizationId, (c) => c.query('delete from inbound_event where source_id = $1 and idempotency_key = $2 and (claim is null or claim = $3)', [sourceId, eventKey, claim]));
  }

  private async execute(org: string, project: string, mapping: Mapping, payload: unknown, actor: Actor): Promise<{ action: string; key?: string }> {
    switch (mapping.action) {
      case 'create': {
        const created = await this.artifacts.create(org, project, mapping.tracker, resolveValues(mapping.values, payload), actor);
        return { action: 'create', key: created.key };
      }
      case 'comment': {
        const key = this.key(mapping.key, payload);
        await this.links.addComment(org, project, key, render(mapping.body, payload), actor);
        return { action: 'comment', key };
      }
      case 'transition': {
        const key = this.key(mapping.key, payload);
        const current = await this.artifacts.get(org, project, key);
        await this.artifacts.transition(org, project, key, mapping.name, current.version, actor);
        return { action: 'transition', key };
      }
      case 'update': {
        const key = this.key(mapping.key, payload);
        const current = await this.artifacts.get(org, project, key);
        await this.artifacts.update(org, project, key, resolveValues(mapping.values, payload), current.version, actor);
        return { action: 'update', key };
      }
    }
  }

  private key(spec: string, payload: unknown): string {
    const key = spec.startsWith('$') ? String(pointer(payload, spec) ?? '') : spec;
    if (!ITEM_KEY.test(key)) throw validation(['clé d’ticket absente ou invalide dans la charge utile']);
    return key;
  }

  /** Valide les chemins à la création (une erreur de mappage se détecte avant le premier appel). */
  private checkPaths(mapping: Mapping): void {
    const specs: unknown[] = [];
    if ('values' in mapping) specs.push(...Object.values(mapping.values));
    if ('key' in mapping && mapping.key.startsWith('$')) specs.push(mapping.key);
    if (mapping.idempotencyKey) specs.push(mapping.idempotencyKey);
    for (const spec of specs) {
      const path = typeof spec === 'string' ? spec : typeof spec === 'object' && spec !== null ? (spec as { from: string }).from : null;
      if (path && path.startsWith('$') && !path.includes('{{')) {
        try { pointer({}, path); } catch (e) { throw validation([(e as Error).message]); }
      }
    }
  }
}
