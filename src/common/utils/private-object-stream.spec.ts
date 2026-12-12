import { S3Client } from '@aws-sdk/client-s3';
import { streamPrivateObject } from './private-object-stream';

describe('Private object streaming', () => {
  const client = new S3Client({
    endpoint: 'https://storage.example.test',
    region: 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: 'synthetic-access', secretAccessKey: 'synthetic-secret' },
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => client.destroy());

  it('streams a single object using a 60-second signed GET to the configured storage origin', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('synthetic file'));
    const stream = await streamPrivateObject(client, 'private-files', 'synthetic/object');
    const [target, options] = fetchMock.mock.calls[0];
    const url = new URL(String(target));

    expect(url.origin).toBe('https://storage.example.test');
    expect(url.pathname).toBe('/private-files/synthetic/object');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('60');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
    expect(options).toMatchObject({ redirect: 'error', signal: expect.any(AbortSignal) });
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).toString()).toBe('synthetic file');
  });

  it('keeps upstream response bodies and signed URLs out of failures', async () => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('synthetic upstream diagnostics', { status: 404 }))
      .mockRejectedValueOnce(new Error('synthetic upstream URL with signature'));
    await expect(streamPrivateObject(client, 'private-files', 'synthetic/object')).rejects.toMatchObject({
      status: 404, message: 'Document binary is missing in storage',
    });
    await expect(streamPrivateObject(client, 'private-files', 'synthetic/object')).rejects.toMatchObject({
      status: 503, message: 'Document storage retrieval failed. Please try again later.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
