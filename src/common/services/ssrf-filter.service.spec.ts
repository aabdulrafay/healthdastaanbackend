import { BadRequestException } from '@nestjs/common';
import { SsrfFilterService } from './ssrf-filter.service';
import { verifyWebhookSignature } from '../utils/webhook-signature.util';
import * as crypto from 'crypto';

describe('SsrfFilterService & WebhookSignature', () => {
  describe('SsrfFilterService', () => {
    let service: SsrfFilterService;

    beforeEach(() => {
      service = new SsrfFilterService();
    });

    it('should identify private and restricted IPs', () => {
      expect(service.isPrivateOrRestrictedIp('127.0.0.1')).toBe(true);
      expect(service.isPrivateOrRestrictedIp('10.0.1.5')).toBe(true);
      expect(service.isPrivateOrRestrictedIp('172.16.0.1')).toBe(true);
      expect(service.isPrivateOrRestrictedIp('172.31.255.255')).toBe(true);
      expect(service.isPrivateOrRestrictedIp('192.168.1.1')).toBe(true);
      expect(service.isPrivateOrRestrictedIp('169.254.169.254')).toBe(true);
      expect(service.isPrivateOrRestrictedIp('::1')).toBe(true);
      expect(service.isPrivateOrRestrictedIp('fe80::1')).toBe(true);
      expect(service.isPrivateOrRestrictedIp('8.8.8.8')).toBe(false);
      expect(service.isPrivateOrRestrictedIp('1.1.1.1')).toBe(false);
    });

    it('should reject local loopback URL directly', async () => {
      await expect(service.validateOutboundUrl('http://127.0.0.1:8080/internal')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.validateOutboundUrl('http://localhost:3000')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.validateOutboundUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should reject non-http(s) protocols', async () => {
      await expect(service.validateOutboundUrl('file:///etc/passwd')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.validateOutboundUrl('gopher://internal:70')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('verifyWebhookSignature', () => {
    const secret = 'webhook_secret_key_12345';
    const body = JSON.stringify({ event: 'payment.success', amount: 5000 });

    it('should verify valid HMAC-SHA256 signature', () => {
      const validSignature = crypto.createHmac('sha256', secret).update(body).digest('hex');
      expect(verifyWebhookSignature(body, secret, validSignature)).toBe(true);
      expect(verifyWebhookSignature(body, secret, `sha256=${validSignature}`)).toBe(true);
    });

    it('should reject invalid or tampered signature', () => {
      expect(verifyWebhookSignature(body, secret, 'invalid_signature_hex_value')).toBe(false);
      expect(verifyWebhookSignature(body + 'tampered', secret, 'valid_signature')).toBe(false);
    });

    it('should return false if parameters are missing', () => {
      expect(verifyWebhookSignature('', secret, 'sig')).toBe(false);
      expect(verifyWebhookSignature(body, '', 'sig')).toBe(false);
      expect(verifyWebhookSignature(body, secret, '')).toBe(false);
    });
  });
});

