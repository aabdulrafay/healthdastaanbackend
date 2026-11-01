import { Injectable, BadRequestException } from '@nestjs/common';
import * as dns from 'dns/promises';
import * as net from 'net';

/**
 * ADR-BE-008: Server-Side Request Forgery (SSRF) Defense on Outbound Calls
 * Validates external URLs and resolves destination IPs against private RFC 1918,
 * loopback, link-local, and cloud metadata (169.254.169.254) ranges.
 */
@Injectable()
export class SsrfFilterService {
  /**
   * Validates an outbound URL to prevent SSRF against internal infrastructure.
   * Throws BadRequestException if the URL resolves to a prohibited internal IP.
   */
  async validateOutboundUrl(targetUrl: string): Promise<string> {
    let parsed: URL;
    try {
      parsed = new URL(targetUrl);
    } catch {
      throw new BadRequestException(`Invalid outbound target URL: ${targetUrl}`);
    }

    // Protocol enforcement: only HTTPS and HTTP permitted
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new BadRequestException(
        `Prohibited outbound protocol '${parsed.protocol}'. Only HTTP(S) is permitted.`,
      );
    }

    const hostname = parsed.hostname.toLowerCase();

    // Direct check for loopbacks and metadata hostnames
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '169.254.169.254'
    ) {
      throw new BadRequestException(
        `Outbound connection to internal host '${hostname}' is forbidden`,
      );
    }

    // DNS Resolution check
    try {
      const lookupResult = await dns.lookup(hostname, { all: true });
      for (const entry of lookupResult) {
        if (this.isPrivateOrRestrictedIp(entry.address)) {
          throw new BadRequestException(
            `SSRF blocked: target host '${hostname}' resolves to private or cloud metadata IP ${entry.address}`,
          );
        }
      }
    } catch (err: any) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      throw new BadRequestException(
        `DNS resolution failed for host '${hostname}': ${err.message}`,
      );
    }

    return parsed.toString();
  }

  /**
   * Evaluates whether an IPv4 or IPv6 address is in a private, loopback, or metadata block.
   */
  isPrivateOrRestrictedIp(ip: string): boolean {
    const family = net.isIP(ip);
    if (family === 0) {
      return true; // Not a valid IP -> block
    }

    if (family === 4) {
      const parts = ip.split('.').map(Number);
      const [b0, b1] = parts;

      // 127.0.0.0/8 - Loopback
      if (b0 === 127) return true;

      // 10.0.0.0/8 - Private RFC 1918
      if (b0 === 10) return true;

      // 172.16.0.0/12 - Private RFC 1918 (172.16.0.0 - 172.31.255.255)
      if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;

      // 192.168.0.0/16 - Private RFC 1918
      if (b0 === 192 && b1 === 168) return true;

      // 169.254.0.0/16 - Link-local & Cloud Metadata (169.254.169.254)
      if (b0 === 169 && b1 === 254) return true;

      // 0.0.0.0/8 - Current network
      if (b0 === 0) return true;

      // 224.0.0.0/4 - Multicast
      if (b0 >= 224) return true;

      return false;
    }

    if (family === 6) {
      const lower = ip.toLowerCase();
      // ::1 - Loopback
      if (lower === '::1') return true;
      // fc00::/7 - Unique local address (private)
      if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
      // fe80::/10 - Link-local
      if (lower.startsWith('fe80:')) return true;
      return false;
    }

    return true;
  }
}

