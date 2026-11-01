import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';

/**
 * ADR-BE-001: Payload Normalization Interceptor
 * Recursively normalizes incoming request bodies by:
 * - Trimming leading/trailing whitespace on strings
 * - Removing empty string "" or null properties from optional fields to prevent regex validation failures on blank inputs
 */
@Injectable()
export class PayloadNormalizationInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    if (req?.body && typeof req.body === 'object') {
      req.body = this.normalize(req.body);
    }
    return next.handle();
  }

  private normalize(value: any): any {
    if (Array.isArray(value)) {
      return value.map((item) => this.normalize(item));
    }

    if (value !== null && typeof value === 'object') {
      const normalized: Record<string, any> = {};
      for (const [key, val] of Object.entries(value)) {
        if (val === '' || val === null) {
          // Omit empty string / null so class-validator @IsOptional doesn't trigger format errors
          continue;
        } else if (typeof val === 'string') {
          normalized[key] = val.trim();
        } else if (typeof val === 'object') {
          normalized[key] = this.normalize(val);
        } else {
          normalized[key] = val;
        }
      }
      return normalized;
    }

    return value;
  }
}

