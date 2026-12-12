import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { AuditOutcome, Prisma, RefreshToken } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthRepository } from './auth.repository';
import { SessionExpiryCode, sessionException, SessionPolicy } from './session-policy';

@Injectable()
export class SessionService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly policy: SessionPolicy,
    private readonly audit: AuditService,
  ) {}

  async authenticate(userId: string, familyId: string, isAdmin: boolean, foreground: boolean, activeRole?: string) {
    const result = await this.repository.withSessionLock(userId, async (tx) => {
      const token = await tx.refreshToken.findFirst({
        where: { userId, familyId },
        orderBy: [{ revokedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
      });
      if (!token) return { error: new UnauthorizedException('Session is unavailable. Sign in again.') };

      const now = new Date();
      const legacyPortal = token.sessionPortal === null
        ? activeRole === 'practitioner' ? 'doctor' : activeRole === 'org_staff' ? 'org' : null
        : null;
      if (legacyPortal) token.sessionPortal = legacyPortal;
      const managed = this.policy.isManaged(token, isAdmin);
      if (token.revokedAt) {
        const error = managed || token.sessionExpiryCode
          ? sessionException(token.sessionExpiryCode === 'SESSION_IDLE_TIMEOUT'
            ? 'SESSION_IDLE_TIMEOUT' : 'SESSION_EXPIRED')
          : new UnauthorizedException('Session has been revoked.');
        return { error };
      }

      const code = this.policy.expiryCode(token, isAdmin, now);
      if (code) {
        if (managed) await this.expire(tx, token, code, isAdmin, now);
        return { error: managed ? sessionException(code) : new UnauthorizedException('Session has expired.') };
      }

      const activity = foreground && now > this.policy.lastActivityAt(token) ? now : undefined;
      if (activity || legacyPortal) {
        await tx.refreshToken.update({
          where: { id: token.id },
          data: { lastActivityAt: activity, sessionPortal: legacyPortal ?? undefined },
        });
        if (activity) token.lastActivityAt = activity;
      }
      return { mfaVerified: token.mfaVerified, status: this.policy.status(token, isAdmin, now) };
    });

    if (result.error) throw result.error;
    return result;
  }

  async expire(
    tx: Prisma.TransactionClient,
    token: RefreshToken,
    code: SessionExpiryCode,
    isAdmin: boolean,
    now: Date,
  ) {
    await tx.refreshToken.updateMany({
      where: { userId: token.userId, familyId: token.familyId, revokedAt: null },
      data: { revokedAt: now, sessionExpiryCode: code },
    });
    const event = {
      actorUserId: token.userId,
      resourceType: 'RefreshToken',
      resourceId: token.familyId,
      outcome: AuditOutcome.denied,
      metadata: { reason: code },
    };
    if (isAdmin && code === 'SESSION_IDLE_TIMEOUT') {
      await this.audit.logInTransaction(tx, { ...event, actionCode: 'ADMIN_SESSION_IDLE_EXPIRED' });
    }
    await this.audit.logInTransaction(tx, { ...event, actionCode: 'SESSION_REVOKED' });
  }

  async list(userId: string, currentFamilyId: string, isAdmin: boolean) {
    return this.repository.withSessionLock(userId, async (tx) => {
      const now = new Date();
      const tokens = await tx.refreshToken.findMany({
        where: { userId, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { sessionCreatedAt: 'desc' },
      });
      return tokens.filter((token) => !this.policy.expiryCode(token, isAdmin, now)).map((token) => ({
        id: token.familyId,
        device: token.userAgent?.slice(0, 512) || null,
        createdAt: this.policy.createdAt(token),
        lastActiveAt: this.policy.lastActivityAt(token),
        current: token.familyId === currentFamilyId,
      }));
    });
  }

  revokeOwn(userId: string, familyId: string) {
    return this.revoke(userId, userId, { familyId }, 'signed_out_session');
  }

  revokeLogout(userId: string, familyId: string) {
    return this.revoke(userId, userId, { familyId }, 'signed_out', false, true);
  }

  revokeOthers(userId: string, currentFamilyId: string) {
    return this.revoke(userId, userId, { familyId: { not: currentFamilyId } }, 'signed_out_other_sessions');
  }

  revokeAdmin(actorId: string, userId: string, reason: string) {
    if (actorId === userId) throw new NotFoundException('Select another administrator.');
    return this.revoke(actorId, userId, {}, reason, true);
  }

  private async revoke(
    actorId: string,
    userId: string,
    selection: Prisma.RefreshTokenWhereInput,
    reason: string,
    adminTarget = false,
    idempotent = false,
  ) {
    return this.repository.withSessionLock(userId, async (tx) => {
      if (adminTarget && !(await tx.adminProfile.findUnique({ where: { userId }, select: { userId: true } }))) {
        throw new NotFoundException('Administrator was not found.');
      }
      const tokens = await tx.refreshToken.findMany({
        where: { ...selection, userId, revokedAt: null },
        select: { id: true, familyId: true },
      });
      if (typeof selection.familyId === 'string' && tokens.length === 0) {
        if (idempotent) return { revokedCount: 0 };
        throw new NotFoundException('Session was not found.');
      }
      const { count } = await tx.refreshToken.updateMany({
        where: { userId, id: { in: tokens.map(({ id }) => id) } },
        data: { revokedAt: new Date(), sessionExpiryCode: 'SESSION_EXPIRED' },
      });
      await this.audit.logInTransaction(tx, {
        actorUserId: actorId,
        actionCode: 'SESSION_REVOKED',
        resourceType: 'RefreshToken',
        resourceId: typeof selection.familyId === 'string' ? selection.familyId : userId,
        metadata: { reason, targetUserId: userId, revokedCount: count },
      });
      return { revokedCount: count };
    }, actorId);
  }
}
