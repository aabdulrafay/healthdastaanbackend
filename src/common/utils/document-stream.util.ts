import { Readable } from 'stream';
import { Response } from 'express';

export interface DocumentStreamResult {
  stream: Readable;
  contentType: string;
  fileName: string;
  sizeBytes?: number;
}

export const ALLOWED_DOCUMENT_STREAM_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

/**
 * Pipes a verified clinical document binary stream to an Express response
 * with hardened content-type, caching, and disposition headers.
 */
export function pipeSecureDocumentResponse(
  res: Response,
  file: DocumentStreamResult,
  disposition?: string,
): void {
  const safeName = (file.fileName || 'document').replace(/["\r\n\\/]/g, '_');
  const safeDisposition = disposition === 'attachment' ? 'attachment' : 'inline';

  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `${safeDisposition}; filename="${safeName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  file.stream.on('error', () => {
    if (!res.headersSent) {
      res.status(503).json({
        success: false,
        statusCode: 503,
        errorCode: 'DOCUMENT_STREAM_ERROR',
        message: 'Document stream interrupted while reading from storage.',
      });
    } else {
      res.end();
    }
  });

  file.stream.pipe(res);
}
