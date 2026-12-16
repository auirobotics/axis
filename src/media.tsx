import { useEffect, useState } from 'react';
import { api } from './data.ts';
import { imageDimensions } from '../supabase/functions/_shared/image-format.ts';

async function browserImage(file: File, purpose: string) {
  if (file.size > 5_242_880 || file.size < 1) throw new Error('Choose an image up to 5 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const [width,height] = imageDimensions(bytes,file.type);
  if (width * height > 16_000_000) throw new Error('Choose an image under 16 megapixels.');
  const max = purpose === 'receipt' ? 2400 : 1920;
  if (Math.max(width,height) <= max) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const scale = max / Math.max(bitmap.width,bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(bitmap.width * scale));
    canvas.height = Math.max(1,Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing is unavailable.');
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const processed = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve,'image/webp',.92));
    if (!processed) throw new Error('The image could not be resized.');
    return processed;
  } finally {
    bitmap.close();
  }
}

export async function uploadImage(file: File, purpose: string, parent: string, alt: string) {
  const processed = await browserImage(file,purpose);
  const sum = await crypto.subtle.digest('SHA-256',await processed.arrayBuffer());
  const digest = [...new Uint8Array(sum)].map(byte => byte.toString(16).padStart(2,'0')).join('');
  const staged = await api.functions.invoke<{ id: string; upload: string; checksum: string }>('media', {
    body: { action: 'stage', purpose, parent, mime: processed.type, size: processed.size, digest, alt },
  });
  if (staged.error || !staged.data) throw new Error('Axis couldn’t start the image upload.');
  const result = await fetch(staged.data.upload, {
    method: 'PUT', body: processed, headers: {
      'Content-Type': processed.type, 'x-amz-checksum-sha256': staged.data.checksum,
    },
  });
  if (!result.ok) throw new Error('Upload unavailable. Try again.');
  const complete = await api.functions.invoke<{ id: string }>('media', {
    body: { action: 'commit', id: staged.data.id },
  });
  if (complete.error || !complete.data) throw new Error('Axis couldn’t verify the image. Try a clearer or smaller file.');
  return complete.data.id;
}

export function PrivateImage({ id, alt }: { id: string; alt: string }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setUrl(''); setFailed(false);
    void api.functions.invoke<Blob>('media', { body: { action: 'read', id } }).then(result => {
      if (!active) return;
      if (result.error || !(result.data instanceof Blob)) { setFailed(true); return; }
      objectUrl = URL.createObjectURL(result.data);
      setUrl(objectUrl);
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  return url ? <img src={url} alt={alt} /> : <span role="status">{failed ? 'Image unavailable' : 'Loading image…'}</span>;
}
