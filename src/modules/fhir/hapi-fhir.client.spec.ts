import { ConfigService } from '@nestjs/config';
import { HapiFhirClient } from './hapi-fhir.client';

describe('HapiFhirClient outbound controls', () => {
  const target = 'https://fhir.example.test/fhir';
  const client = new HapiFhirClient(new ConfigService({ app: { fhir: { hapiBaseUrl: target } } }));
  afterEach(() => jest.restoreAllMocks());

  it('rejects an invalid resource ID before dispatch and uses the configured origin for valid requests', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ resourceType: 'Patient', id: 'synthetic-id' })),
    );
    await expect(client.getResource('Patient', '..')).rejects.toThrow('Invalid FHIR resource reference.');
    expect(fetchMock).not.toHaveBeenCalled();
    await client.getResource('Patient', 'synthetic-id');
    expect(fetchMock).toHaveBeenCalledWith(target + '/Patient/synthetic-id', expect.objectContaining({
      redirect: 'error', signal: expect.any(AbortSignal),
    }));
  });

  it('drops upstream error bodies when a request fails', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('synthetic private response', { status: 502 }));
    await expect(client.getResource('Patient', 'synthetic-id')).rejects.toThrow(/^HAPI FHIR GET failed \(HTTP 502\)$/);
  });
});
