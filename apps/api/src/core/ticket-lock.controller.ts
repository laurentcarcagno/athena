import { Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { Locked } from '../openapi/body-schema';
import { Roles, type AuthedRequest } from '../auth/auth.guard';
import { OrgResolver } from './http';
import { MemberService } from './member.service';
import { TicketLockService } from './ticket-lock.service';

/**
 * Verrou d'édition d'un ticket (L24b, D-39) : lire, prendre ou renouveler, rendre, reprendre de force. Mêmes rôles que l'écriture d'un ticket ; la reprise forcée
 * est réservée au chef du projet et à l'administrateur. Un verrou tenu par une autre personne se dit par `423 Locked` et le corps `{ error: 'locked', message, details, lock }`.
 */
@Controller('v1/projects')
export class TicketLockController {
  constructor(
    @Inject(TicketLockService) private readonly locks: TicketLockService,
    @Inject(MemberService) private readonly members: MemberService,
    @Inject(OrgResolver) private readonly orgs: OrgResolver,
  ) {}

  /** Verrou courant : `{ lock: null }` sans verrou (ou verrou échu). */
  @Roles('athena-team-member', 'athena-admin')
  @Get(':project/artifacts/:key/lock')
  async get(@Req() request: AuthedRequest, @Param('project') project: string, @Param('key') key: string) {
    const { organizationId, actor } = await this.orgs.resolve(request.principal!);
    return { lock: await this.locks.get(organizationId, project, key, actor) };
  }

  /** Prend le verrou, ou le renouvelle (cinq minutes de plus) quand la personne le tient déjà. 423 quand une autre personne le tient. */
  @Locked()
  @Roles('athena-team-member', 'athena-admin')
  @HttpCode(200)
  @Put(':project/artifacts/:key/lock')
  async acquire(@Req() request: AuthedRequest, @Param('project') project: string, @Param('key') key: string) {
    const { organizationId, actor } = await this.orgs.resolve(request.principal!);
    return { lock: await this.locks.acquire(organizationId, project, key, actor) };
  }

  /** Rend le verrou (idempotent). 423 quand le verrou est celui d'une autre personne : il ne se rend pas, il se reprend. */
  @Locked()
  @Roles('athena-team-member', 'athena-admin')
  @HttpCode(204)
  @Delete(':project/artifacts/:key/lock')
  async release(@Req() request: AuthedRequest, @Param('project') project: string, @Param('key') key: string) {
    const { organizationId, actor } = await this.orgs.resolve(request.principal!);
    await this.locks.release(organizationId, project, key, actor);
  }

  /** Reprise forcée par le chef du projet ou l'administrateur ; journalisée (audit). La personne qui reprend devient titulaire. */
  @Locked()
  @Roles('athena-admin', 'athena-pm')
  @HttpCode(200)
  @Post(':project/artifacts/:key/lock/takeover')
  async takeover(@Req() request: AuthedRequest, @Param('project') project: string, @Param('key') key: string) {
    const { organizationId, actor } = await this.orgs.resolve(request.principal!);
    await this.members.requireManager(organizationId, project, actor);
    return this.locks.takeover(organizationId, project, key, actor);
  }
}
