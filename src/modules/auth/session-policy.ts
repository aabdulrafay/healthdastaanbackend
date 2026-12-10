import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RefreshToken } from '@prisma/client';
import { errorEntry } from 'src/common/utils/api-error.util';

export type SessionPortal = 'admin' | 'doctor' | 'org' | 'mobile';
export type SessionExpiryCode = 'SESSION_IDLE_TIMEOUT' | 'SESSION_EXPIRED';

export function sessionException(code: SessionExpiryCode): UnauthorizedException {
  return new UnauthorizedException({
    errorCode: code,
    message: errorEntry(code)!.messageEn,
  });
}

@Injectable()
export class SessionPolicy {
  constructor(private readonly config: ConfigService) {}

  createdAt(token: RefreshToken): Date {
    return token.sessionCreatedAt ?? token.createdAt;
  }

  lastActivityAt(token: RefreshToken): Date {
    return token.lastActivityAt ?? token.createdAt;
  }

  isManaged(token: RefreshToken, isAdmin: boolean): boolean {
    return isAdmin || token.sessionPortal === 'doctor' || token.sessionPortal === 'org';
  }

  deadlines(token: RefreshToken, isAdmin: boolean) {
    const idleMinutes = isAdmin
      ? this.config.get<number>('app.sessions.adminIdleMinutes', 15)
      : token.sessionPortal === 'doctor' || token.sessionPortal === 'org'
        ? this.config.get<number>('app.sessions.portalIdleMinutes', 30)
        : null;
    const maxHours = this.config.get<number>('app.sessions.adminMaxHours', 8);
    return {
      idle: idleMinutes === null ? null : +this.lastActivityAt(token) + idleMinutes * 60_000,
      maxAge: isAdmin ? +this.createdAt(token) + maxHours * 3_600_000 : null,
    };
  }

  expiryCode(token: RefreshToken, isAdmin: boolean, now: Date): SessionExpiryCode | null {
    const { idle, maxAge } = this.deadlines(token, isAdmin);
    if (
      token.expiresAt <= now ||
      (maxAge !== null && maxAge <= +now)
    ) return 'SESSION_EXPIRED';
    if (idle !== null && idle <= +now) return 'SESSION_IDLE_TIMEOUT';
    return null;
  }

  status(token: RefreshToken, isAdmin: boolean, now: Date) {
    const { idle, maxAge } = this.deadlines(token, isAdmin);
    const remaining = (deadline: number) => Math.max(0, Math.ceil((deadline - +now) / 1000));
    return {
      idleRemainingSeconds: idle === null ? null : remaining(idle),
      maxAgeRemainingSeconds: maxAge === null ? null : remaining(maxAge),
      remainingSeconds: remaining(Math.min(+token.expiresAt, idle ?? Infinity, maxAge ?? Infinity)),
    };
  }
}
