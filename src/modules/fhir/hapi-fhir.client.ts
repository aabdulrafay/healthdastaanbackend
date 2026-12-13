import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FhirResourceBase } from './types/fhir-r4.types';

@Injectable()
export class HapiFhirClient {
  private readonly logger = new Logger(HapiFhirClient.name);
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly username?: string;
  private readonly password?: string;

  constructor(private readonly configService: ConfigService) {
    let url = this.configService
      .get<string>('app.fhir.hapiBaseUrl', 'https://fhir.healthdastaan.com/fhir')
      .replace(/\/+$/, '');
    if (!url.endsWith('/fhir')) {
      url = `${url}/fhir`;
    }
    this.baseUrl = url;
    this.apiKey = this.configService.get<string>('app.fhir.apiKey');
    this.username = this.configService.get<string>('app.fhir.username');
    this.password = this.configService.get<string>('app.fhir.password');
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/fhir+json',
      Accept: 'application/fhir+json',
    };
    if (this.username && this.password) {
      const basicToken = Buffer.from(`${this.username}:${this.password}`).toString('base64');
      headers['Authorization'] = `Basic ${basicToken}`;
    } else if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  private resourceUrl(resourceType: string, id: string): string {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(resourceType) || !/^[A-Za-z0-9.-]{1,64}$/.test(id) || id === '.' || id === '..') {
      throw new Error('Invalid FHIR resource reference.');
    }
    return this.baseUrl + '/' + resourceType + '/' + id;
  }

  /**
   * Health check / ping against HAPI FHIR CapabilityStatement (GET /metadata)
   */
  async checkHealth(): Promise<{ status: 'up' | 'down'; latencyMs: number; error?: string }> {
    const start = Date.now();
    try {
      const response = await fetch(`${this.baseUrl}/metadata`, {
        method: 'GET',
        headers: this.getHeaders(),
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });

      const latencyMs = Date.now() - start;
      if (response.ok) {
        return { status: 'up', latencyMs };
      }
      return { status: 'down', latencyMs, error: `HAPI FHIR responded with ${response.status}` };
    } catch {
      return { status: 'down', latencyMs: Date.now() - start, error: 'FHIR server connection failed' };
    }
  }

  /**
   * Upsert a resource to HAPI FHIR server via PUT /<resourceType>/<id>
   */
  async putResource<T extends FhirResourceBase>(resource: T): Promise<T> {
    if (!resource.id) {
      throw new Error(`Cannot PUT FHIR resource without an id: ${resource.resourceType}`);
    }

    const url = this.resourceUrl(resource.resourceType, resource.id);

    try {
      const response = await fetch(url, {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(resource),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`HAPI FHIR PUT failed (HTTP ${response.status})`);
      }

      return (await response.json()) as T;
    } catch (error: any) {
      this.logger.error('HAPI FHIR PUT request failed.');
      throw error;
    }
  }

  /**
   * Retrieve a live resource from HAPI FHIR via GET /<resourceType>/<id>
   */
  async getResource<T extends FhirResourceBase>(
    resourceType: string,
    id: string,
  ): Promise<T | null> {
    const url = this.resourceUrl(resourceType, id);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: this.getHeaders(),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });

      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`HAPI FHIR GET failed (HTTP ${response.status})`);
      }

      return (await response.json()) as T;
    } catch (error: any) {
      this.logger.error('HAPI FHIR GET request failed.');
      throw error;
    }
  }

  /**
   * Soft-delete or remove a resource on HAPI FHIR via DELETE /<resourceType>/<id>
   */
  async deleteResource(resourceType: string, id: string): Promise<boolean> {
    const url = this.resourceUrl(resourceType, id);
    try {
      const response = await fetch(url, {
        method: 'DELETE',
        headers: this.getHeaders(),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });

      return response.ok || response.status === 204;
    } catch (error: any) {
      this.logger.error('HAPI FHIR DELETE request failed.');
      return false;
    }
  }
}
