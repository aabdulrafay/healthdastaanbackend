import {
  encryptCnic,
  decryptCnic,
  hashCnicHmac,
  isEncryptedCnic,
  formatCnic,
  maskCnic,
  parseEncryptionKey,
} from './cnic-crypto.util';
import * as crypto from 'crypto';

describe('CnicCryptoUtil', () => {
  const testKey32Char = '12345678901234567890123456789012'; // 32 chars
  const testKeyHex64 = crypto.randomBytes(32).toString('hex'); // 64 hex chars
  const testHmacSecret = 'test_hmac_secret_at_least_32_chars!';
  const rawCnic = '42101-1234567-1';
  const expectedDigits = '4210112345671';

  describe('Key Parsing', () => {
    it('should accept a 32-character UTF-8 string', () => {
      const buf = parseEncryptionKey(testKey32Char);
      expect(buf).toBeInstanceOf(Buffer);
      expect(buf.length).toBe(32);
    });

    it('should accept a 64-character hexadecimal string', () => {
      const buf = parseEncryptionKey(testKeyHex64);
      expect(buf).toBeInstanceOf(Buffer);
      expect(buf.length).toBe(32);
    });

    it('should accept a 32-byte Buffer', () => {
      const inputBuf = crypto.randomBytes(32);
      const buf = parseEncryptionKey(inputBuf);
      expect(buf).toBe(inputBuf);
    });

    it('should reject keys that are not 32 bytes', () => {
      expect(() => parseEncryptionKey('too-short')).toThrow(/32 bytes/);
      expect(() => parseEncryptionKey(crypto.randomBytes(16))).toThrow(/32 bytes/);
    });
  });

  describe('Encryption & Decryption (AES-256-GCM)', () => {
    it('should encrypt and decrypt a CNIC correctly using a 32-char key', () => {
      const encrypted = encryptCnic(rawCnic, testKey32Char);
      expect(encrypted.startsWith('v1:')).toBe(true);
      expect(isEncryptedCnic(encrypted)).toBe(true);

      const decrypted = decryptCnic(encrypted, testKey32Char);
      expect(decrypted).toBe(expectedDigits);
    });

    it('should encrypt and decrypt a CNIC correctly using a 64-hex key', () => {
      const encrypted = encryptCnic(rawCnic, testKeyHex64);
      const decrypted = decryptCnic(encrypted, testKeyHex64);
      expect(decrypted).toBe(expectedDigits);
    });

    it('should generate different nonces (IVs) and different ciphertexts for repeated encryptions', () => {
      const enc1 = encryptCnic(rawCnic, testKey32Char);
      const enc2 = encryptCnic(rawCnic, testKey32Char);
      const enc3 = encryptCnic(rawCnic, testKey32Char);

      expect(enc1).not.toBe(enc2);
      expect(enc2).not.toBe(enc3);

      const parts1 = enc1.split(':');
      const parts2 = enc2.split(':');
      expect(parts1[1]).not.toBe(parts2[1]); // Nonces must differ

      // Both must decrypt to the exact same CNIC
      expect(decryptCnic(enc1, testKey32Char)).toBe(expectedDigits);
      expect(decryptCnic(enc2, testKey32Char)).toBe(expectedDigits);
    });

    it('should reject tampered authentication tag', () => {
      const encrypted = encryptCnic(rawCnic, testKey32Char);
      const parts = encrypted.split(':');
      // Modify last char of tag
      const tamperedTag =
        parts[2].slice(0, -1) + (parts[2].endsWith('a') ? 'b' : 'a');
      const tamperedPayload = `${parts[0]}:${parts[1]}:${tamperedTag}:${parts[3]}`;

      expect(() => decryptCnic(tamperedPayload, testKey32Char)).toThrow(
        /tampered with|invalid/,
      );
    });

    it('should reject tampered ciphertext', () => {
      const encrypted = encryptCnic(rawCnic, testKey32Char);
      const parts = encrypted.split(':');
      // Modify last char of ciphertext
      const tamperedCipher =
        parts[3].slice(0, -1) + (parts[3].endsWith('0') ? '1' : '0');
      const tamperedPayload = `${parts[0]}:${parts[1]}:${parts[2]}:${tamperedCipher}`;

      expect(() => decryptCnic(tamperedPayload, testKey32Char)).toThrow(
        /tampered with|invalid/,
      );
    });

    it('should reject decryption with wrong key', () => {
      const wrongKey = 'wrongkeywrongkeywrongkeywrongke!';
      const encrypted = encryptCnic(rawCnic, testKey32Char);

      expect(() => decryptCnic(encrypted, wrongKey)).toThrow(/tampered with|invalid/);
    });

    it('should reject malformed or legacy payloads', () => {
      // Legacy HMAC-SHA256 hash (64 hex chars, no v1 prefix)
      const legacyHash = '7276553b16bed447ada19d2d357b7b72a87524ec2e72d57bb387f8d80df77b06';
      expect(isEncryptedCnic(legacyHash)).toBe(false);
      expect(() => decryptCnic(legacyHash, testKey32Char)).toThrow(
        /Invalid or unsupported CNIC encrypted payload format/,
      );

      // Malformed components
      expect(() => decryptCnic('v1:short:tag:data', testKey32Char)).toThrow(
        /Corrupted or malformed/,
      );
    });

    it('should reject invalid CNIC input format when encrypting', () => {
      expect(() => encryptCnic('12345', testKey32Char)).toThrow(/expected 13 digits/);
      expect(() => encryptCnic('', testKey32Char)).toThrow(/non-empty string/);
    });
  });

  describe('HMAC Lookup Hash', () => {
    it('should generate deterministic HMAC-SHA256 lookup hash', () => {
      const hash1 = hashCnicHmac('42101-1234567-1', testHmacSecret);
      const hash2 = hashCnicHmac('4210112345671', testHmacSecret);
      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64);
    });
  });

  describe('Formatting & Masking', () => {
    it('should format 13 digits into standard Pakistani format', () => {
      expect(formatCnic('4210112345671')).toBe('42101-1234567-1');
      expect(formatCnic('42101-1234567-1')).toBe('42101-1234567-1');
    });

    it('should mask CNIC correctly', () => {
      expect(maskCnic('42101-1234567-1')).toBe('42101-*******-1');
      expect(maskCnic('4210112345671')).toBe('42101-*******-1');
    });
  });
});
