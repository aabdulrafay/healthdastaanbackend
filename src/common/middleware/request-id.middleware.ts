import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { safeRequestId } from '../utils/api-error.util';

export const REQUEST_ID_HEADER = 'x-request-id';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const rawHeader = req.headers[REQUEST_ID_HEADER];
    const incomingId = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    const requestId = safeRequestId(incomingId) ?? uuidv4();

    // Attach to request object for downstream controllers/filters
    (req as any).id = requestId;
    (req as any).requestId = requestId;

    // Set response header
    res.setHeader('X-Request-Id', requestId);

    next();
  }
}
