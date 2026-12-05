import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

/**
 * ADR-BE-012: Structured Logging Sanitization & PII/PHI Redaction Interceptor
 * Redacts passwords, access tokens, secrets, authorization headers, Pakistani CNIC,
 * and phone numbers from request/response logging contexts.
 */
@Injectable()
export class SanitizeLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  private static readonly SENSITIVE_KEYS = new Set([
    'password',
    'temporarypassword',
    'currentpassword',
    'newpassword',
    'token',
    'secret',
    'accesstoken',
    'refreshtoken',
    'secrethash',
    'authorization',
  ]);

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const { method, url } = req;
    const sanitizedBody = req.body ? SanitizeLogInterceptor.sanitize(req.body) : undefined;

    this.logger.log({
      type: 'INCOMING_REQUEST',
      method,
      url,
      body: sanitizedBody,
    });

    return next.handle().pipe(
      tap((data) => {
        const sanitizedResponse = data ? SanitizeLogInterceptor.sanitize(data) : undefined;
        this.logger.log({
          type: 'OUTGOING_RESPONSE',
          method,
          url,
          response: sanitizedResponse,
        });
      }),
    );
  }

  public static sanitize(value: any): any {
    if (value === null || value === undefined) {
      return value;
    }

    if (Array.isArray(value)) {
      return value.map((item) => SanitizeLogInterceptor.sanitize(item));
    }

    if (typeof value === 'object') {
      const result: Record<string, any> = {};
      for (const [key, val] of Object.entries(value)) {
        const lowerKey = key.toLowerCase();
        if (SanitizeLogInterceptor.SENSITIVE_KEYS.has(lowerKey)) {
          result[key] = '[REDACTED]';
        } else if (typeof val === 'string') {
          result[key] = SanitizeLogInterceptor.maskSensitivePatterns(val);
        } else if (typeof val === 'object') {
          result[key] = SanitizeLogInterceptor.sanitize(val);
        } else {
          result[key] = val;
        }
      }
      return result;
    }

    if (typeof value === 'string') {
      return SanitizeLogInterceptor.maskSensitivePatterns(value);
    }

    return value;
  }

  private static maskSensitivePatterns(str: string): string {
    // Mask Pakistani CNIC: 42101-1234567-1 -> 42101-*******-1
    str = str.replace(/\b(\d{5})-(\d{7})-(\d)\b/g, '$1-*******-$3');

    // Mask Pakistani CNIC without hyphens: 4210112345671 -> 42101-*******-1
    str = str.replace(/\b(\d{5})(\d{7})(\d)\b/g, '$1-*******-$3');

    // Mask Phone Number: +923001234567 -> +92300*****67 or 03001234567 -> 0300*****67
    str = str.replace(/\b(\+?92\d{3}|03\d{2})\d{5}(\d{2})\b/g, '$1*****$2');

    // Mask Bearer tokens
    str = str.replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer *****');

    return str;
  }
}
