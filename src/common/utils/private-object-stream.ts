import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';

/** Consume a short-lived storage URL inside the backend after the caller authorizes access. */
export async function streamPrivateObject(
  client: S3Client,
  bucket: string,
  key: string,
): Promise<Readable> {
  let response: Response;
  try {
    const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
      expiresIn: 60,
    });
    response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new ServiceUnavailableException('Document storage retrieval failed. Please try again later.');
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 404) {
      throw new NotFoundException('Document binary is missing in storage');
    }
    throw new ServiceUnavailableException('Document storage retrieval failed. Please try again later.');
  }
  if (!response.body) {
    throw new NotFoundException('Document object is empty or missing in storage');
  }
  return Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
}
