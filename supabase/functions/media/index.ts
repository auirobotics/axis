import { DeleteObjectCommand, PutObjectCommand } from 'npm:@aws-sdk/client-s3@3.990.0';
import { getSignedUrl } from 'npm:@aws-sdk/s3-request-presigner@3.990.0';
import { ImageMagick, initializeImageMagick, MagickFormat } from 'npm:@imagemagick/magick-wasm@0.0.35';
import { caller, hex, response, service, setting } from '../_shared/services.ts';
import { mediaStore, readMedia } from '../_shared/r2.ts';
import { imageDimensions } from '../_shared/image-format.ts';

let initialized: Promise<void> | undefined;
async function prepare(bytes: Uint8Array, mime: string, maxLength: number) {
  const [width,height] = imageDimensions(bytes,mime);
  if (width < 1 || height < 1 || width * height > 16_000_000) throw new Error('Image dimensions exceed the upload limit.');
  initialized ??= Deno.readFile(
    new URL('magick.wasm', import.meta.resolve('npm:@imagemagick/magick-wasm@0.0.35')),
  ).then(wasm => initializeImageMagick(wasm));
  await initialized;
  return await ImageMagick.read(bytes, image => {
    if (image.width * image.height > 16_000_000) throw new Error('Image exceeds the pixel limit.');
    image.autoOrient();
    const scale = Math.min(1, maxLength / Math.max(image.width,image.height));
    if (scale < 1) image.resize(Math.max(1,Math.round(image.width * scale)),Math.max(1,Math.round(image.height * scale)));
    image.strip();
    image.quality = 82;
    return image.write(MagickFormat.WebP, result => ({
      bytes: Uint8Array.from(result), width: image.width, height: image.height,
    }));
  });
}

Deno.serve(async request => {
  const origin = new URL(setting('AXIS_SITE_URL')).origin;
  if (request.headers.get('Origin') !== origin) return response(403, {});
  if (request.method === 'OPTIONS') return response(204, null, origin);
  if (request.method !== 'POST') return response(405, {}, origin);
  try {
    const raw = await request.text();
    if (raw.length > 4096) return response(413, {}, origin);
    const body = JSON.parse(raw);
    const user = caller(request);
    if (body.action === 'read-sponsor') {
      const permission = await user.rpc('sponsor_asset_allowed', { asset_id: body.id });
      if (permission.error || !permission.data) return response(404, {}, origin);
      const pointer = await service().rpc('sponsor_asset_object', { asset_id: body.id });
      if (pointer.error || !pointer.data) return response(404, {}, origin);
      const bytes = await readMedia(pointer.data.key,pointer.data.bytes);
      const stillAllowed = await user.rpc('sponsor_asset_allowed',{ asset_id: body.id });
      if (stillAllowed.error || !stillAllowed.data ||
        hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))) !== pointer.data.digest) {
        return response(404,{},origin);
      }
      return new Response(Uint8Array.from(bytes),{ headers: {
        'Content-Type': 'image/webp', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': origin,
        'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin',
      } });
    }
    if (body.action === 'stage') {
      const reservation = await user.rpc('reserve_axis_image', {
        image_purpose: body.purpose, parent_id: body.parent, mime_type: body.mime,
        file_size: body.size, checksum: body.digest, alt_text: body.alt,
      });
      if (reservation.error || !reservation.data) return response(403, {}, origin);
      const { client, Bucket } = mediaStore();
      try {
        const checksum = btoa(String.fromCharCode(...(body.digest.match(/.{2}/g) as string[]).map(part => parseInt(part,16))));
        const upload = await getSignedUrl(client, new PutObjectCommand({
          Bucket, Key: reservation.data.key, ContentType: body.mime, ContentLength: body.size, ChecksumSHA256: checksum,
        }), { expiresIn: 60, signableHeaders: new Set(['content-type','content-length']),
          unhoistableHeaders: new Set(['x-amz-checksum-sha256']) });
        return response(200, { id: reservation.data.id, upload, checksum }, origin);
      } finally {
        client.destroy();
      }
    }
    if (!['commit','read'].includes(body.action)) return response(400, {}, origin);
    const permission = await user.rpc('axis_image_access', { image_id: body.id, pending: body.action === 'commit' });
    if (permission.error || !permission.data) return response(404, {}, origin);
    const entry = permission.data;
    const bytes = await readMedia(entry.key, entry.bytes);
    const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
    if (hash !== entry.digest) return response(409, {}, origin);
    if (body.action === 'read') {
      const renewed = await user.rpc('axis_image_access', { image_id: body.id, pending: false });
      if (renewed.error || renewed.data?.key !== entry.key) return response(404, {}, origin);
      return new Response(Uint8Array.from(bytes), { headers: {
        'Content-Type': 'image/webp', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': origin,
        'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin',
      } });
    }
    const converted = await prepare(bytes,entry.mime,entry.purpose === 'receipt' ? 2400 : 1920);
    if (converted.bytes.length > 1_048_576) return response(413, {}, origin);
    const verified = await user.rpc('axis_image_access', { image_id: body.id, pending: true });
    if (verified.error || verified.data?.key !== entry.key) return response(404, {}, origin);
    const outputDigest = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', converted.bytes)));
    const { client, Bucket } = mediaStore();
    try {
      await client.send(new PutObjectCommand({
        Bucket, Key: 'media/' + body.id + '/' + outputDigest + '.webp',
        Body: converted.bytes, ContentType: 'image/webp', CacheControl: 'no-store',
      }));
      const finalized = await service().rpc('finish_axis_image', {
        image_id: body.id, staging_digest: hash, output_digest: outputDigest,
        output_size: converted.bytes.length, pixel_width: converted.width, pixel_height: converted.height,
      });
      if (!finalized.data || finalized.error) return response(409, {}, origin);
      await client.send(new DeleteObjectCommand({ Bucket, Key: entry.key })).catch(() => {});
      return response(200, { id: body.id }, origin);
    } finally {
      client.destroy();
    }
  } catch {
    return response(422, { error: 'Image unavailable or could not be verified.' }, origin);
  }
});
