import * as crypto from 'crypto';

/**
 * ADR-BE-011: Webhook Cryptographic Signature Verification
 * Constant-time HMAC-SHA256 signature verification helper.
 */
export function verifyWebhookSignature(
  rawBody: Buffer | string,
  secret: string,
  providedSignature: string,
): boolean {
  if (!rawBody || !secret || !providedSignature) {
    return false;
  }

  const cleanSignature = providedSignature.replace(/^sha256=/i, '').trim();

  const computedHash = crypto
    .createHmac('sha256', secret)
    .update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody)
    .digest('hex');

  const computedBuffer = Buffer.from(computedHash, 'utf8');
  const providedBuffer = Buffer.from(cleanSignature, 'utf8');

  if (computedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(computedBuffer, providedBuffer);
}

