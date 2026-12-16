import { GetObjectCommand, S3Client } from 'npm:@aws-sdk/client-s3@3.990.0';
import { setting } from './services.ts';

export function mediaStore() {
  return {
    Bucket: setting('AXIS_MEDIA_BUCKET'),
    client: new S3Client({
      region: 'auto',
      endpoint: setting('AXIS_MEDIA_R2_ENDPOINT'),
      credentials: {
        accessKeyId: setting('AXIS_MEDIA_ACCESS_KEY_ID'),
        secretAccessKey: setting('AXIS_MEDIA_SECRET_ACCESS_KEY'),
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    }),
  };
}

export async function readMedia(objectKey: string, size: number) {
  const { Bucket, client } = mediaStore();
  try {
    const object = await client.send(new GetObjectCommand({ Bucket, Key: objectKey }));
    if (!object.Body || object.ContentLength !== size) throw new Error('Unexpected media length.');
    const bytes = await object.Body.transformToByteArray();
    if (bytes.length !== size) throw new Error('Unexpected media length.');
    return Uint8Array.from(bytes);
  } finally {
    client.destroy();
  }
}
