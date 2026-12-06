import * as crypto from 'crypto';

/**
 * ADR-BE-013: Reversible AES-256-GCM Encryption for Pakistani CNIC
 *
 * Encrypts CNIC with AES-256-GCM using unique 12-byte random nonces per operation.
 * Formats payload as versioned string: `v1:<nonce_hex>:<authTag_hex>:<ciphertext_hex>`.
 * Retains deterministic HMAC-SHA256 for lookup indexing and duplicate detection.
 */

export const CNIC_ENCRYPTION_VERSION = 'v1';

/**
 * Parses and verifies that the encryption key is exactly 32 bytes (256 bits).
 * Accepts either a 32-character UTF-8 string or a 64-character hexadecimal string.
 */
export function parseEncryptionKey(key: string | Buffer): Buffer {
  if (!key) {
    throw new Error('CNIC encryption key is required');
  }

  if (Buffer.isBuffer(key)) {
    if (key.length === 32) return key;
    if (key.length > 32) return key.subarray(0, 32);
    throw new Error(`CNIC encryption key buffer must be at least 32 bytes, got ${key.length}`);
  }

  if (typeof key === 'string') {
    if (key.length === 64 && /^[0-9a-fA-F]+$/.test(key)) {
      return Buffer.from(key, 'hex');
    }
    const buf = Buffer.from(key, 'utf8');
    if (buf.length === 32) {
      return buf;
    }
    if (buf.length > 32) {
      return buf.subarray(0, 32);
    }
  }

  throw new Error(
    'CNIC encryption key must be at least 32 bytes (either a 32+ character UTF-8 string or a 64-character hex string)',
  );
}

/**
 * Encrypts a Pakistani CNIC using AES-256-GCM.
 * Generates a fresh, cryptographically secure 12-byte random nonce for every call.
 * Returns a versioned string: `v1:<nonce_hex>:<authTag_hex>:<ciphertext_hex>`.
 */
export function encryptCnic(cnic: string, key: string | Buffer): string {
  if (!cnic || typeof cnic !== 'string') {
    throw new Error('CNIC to encrypt must be a non-empty string');
  }

  const keyBuf = parseEncryptionKey(key);
  const normalized = cnic.replace(/\D/g, '');

  if (normalized.length !== 13) {
    throw new Error(`Invalid Pakistani CNIC: expected 13 digits, got ${normalized.length}`);
  }

  const nonce = crypto.randomBytes(12); // Unique 12-byte nonce (IV)
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, nonce);

  const ciphertext = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag(); // 16-byte authentication tag

  return `${CNIC_ENCRYPTION_VERSION}:${nonce.toString('hex')}:${authTag.toString('hex')}:${ciphertext.toString('hex')}`;
}

/**
 * Decrypts a versioned AES-256-GCM encrypted CNIC payload.
 * Verifies authenticity with authentication tag and rejects tampered ciphertexts.
 * Returns the decrypted normalized 13-digit CNIC string.
 */
export function decryptCnic(payload: string, key: string | Buffer): string {
  if (!payload || typeof payload !== 'string') {
    throw new Error('Encrypted payload must be a non-empty string');
  }

  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== CNIC_ENCRYPTION_VERSION) {
    throw new Error('Invalid or unsupported CNIC encrypted payload format');
  }

  const [, nonceHex, tagHex, ciphertextHex] = parts;

  if (nonceHex.length !== 24 || tagHex.length !== 32 || ciphertextHex.length === 0) {
    throw new Error('Corrupted or malformed CNIC encryption components');
  }

  const keyBuf = parseEncryptionKey(key);
  const nonce = Buffer.from(nonceHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const ciphertext = Buffer.from(ciphertextHex, 'hex');

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, nonce);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new Error(
      'CNIC decryption failed: ciphertext or authentication tag is invalid or has been tampered with',
    );
  }
}

/**
 * Computes a deterministic HMAC-SHA256 lookup fingerprint for duplicate detection and index searches.
 * Note: Never used as primary storage for the CNIC.
 */
export function hashCnicHmac(cnic: string, secret: string): string {
  if (!secret) {
    throw new Error('HMAC secret is required for CNIC lookup hashing');
  }
  const digitsOnly = cnic.replace(/\D/g, '');
  return crypto.createHmac('sha256', secret).update(digitsOnly).digest('hex');
}

/**
 * Checks whether a given string is a versioned AES-256-GCM encrypted CNIC payload.
 */
export function isEncryptedCnic(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  return /^v1:[0-9a-fA-F]{24}:[0-9a-fA-F]{32}:[0-9a-fA-F]+$/.test(value);
}

/**
 * Formats a 13-digit CNIC into standard Pakistani format: `12345-1234567-1`.
 */
export function formatCnic(cnic: string): string {
  if (!cnic) return '';
  const digits = cnic.replace(/\D/g, '');
  if (digits.length === 13) {
    return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
  }
  return cnic;
}

/**
 * Masks a CNIC for secure logging and authorized API responses:
 * `12345-1234567-1` or `1234512345671` -> `12345-*******-1`.
 */
export function maskCnic(cnic: string): string {
  if (!cnic) return '';
  const digits = cnic.replace(/\D/g, '');
  if (digits.length === 13) {
    return `${digits.slice(0, 5)}-*******-${digits.slice(12)}`;
  }
  // Generic fallback if not 13 digits
  return cnic.replace(/^(\d{5}).*(\d)$/, '$1-*******-$2');
}

/**
 * Encrypts an arbitrary secret string (e.g. TOTP seed) using AES-256-GCM
 * with a fresh 12-byte random nonce and the same versioned format as CNIC encryption.
 */
export function encryptSecret(plaintext: string, key: string | Buffer): string {
  if (!plaintext || typeof plaintext !== 'string') {
    throw new Error('Secret to encrypt must be a non-empty string');
  }

  const keyBuf = parseEncryptionKey(key);
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, nonce);

  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${CNIC_ENCRYPTION_VERSION}:${nonce.toString('hex')}:${authTag.toString('hex')}:${ciphertext.toString('hex')}`;
}

/**
 * Decrypts a versioned AES-256-GCM encrypted secret string.
 */
export function decryptSecret(payload: string, key: string | Buffer): string {
  if (!payload || typeof payload !== 'string') {
    throw new Error('Encrypted secret payload must be a non-empty string');
  }

  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== CNIC_ENCRYPTION_VERSION) {
    throw new Error('Invalid or unsupported encrypted secret payload format');
  }

  const [, nonceHex, tagHex, ciphertextHex] = parts;
  if (nonceHex.length !== 24 || tagHex.length !== 32 || ciphertextHex.length === 0) {
    throw new Error('Corrupted or malformed encrypted secret components');
  }

  const keyBuf = parseEncryptionKey(key);
  const nonce = Buffer.from(nonceHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const ciphertext = Buffer.from(ciphertextHex, 'hex');

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, nonce);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new Error('Secret decryption failed: ciphertext or authentication tag is invalid');
  }
}
