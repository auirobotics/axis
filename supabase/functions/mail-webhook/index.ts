import { hmac, match, response, service, setting } from '../_shared/services.ts';

Deno.serve(async request => {
  if (request.method !== 'POST') return response(405, {});
  try {
    const body = await request.text();
    if (body.length > 256_000) return response(413, {});
    const stamp = request.headers.get('svix-timestamp') || '';
    const id = request.headers.get('svix-id') || '';
    const signatures = request.headers.get('svix-signature') || '';
    if (!id || !/^\d{10}$/.test(stamp) || Math.abs(Date.now() / 1000 - Number(stamp)) > 300) {
      return response(403, {});
    }
    const secret = Uint8Array.from(atob(setting('RESEND_WEBHOOK_SECRET').replace(/^whsec_/, '')), c => c.charCodeAt(0));
    const hash = await hmac(secret, id + '.' + stamp + '.' + body);
    const expected = 'v1,' + btoa(String.fromCharCode(...hash));
    if (!signatures.split(' ').some(candidate => match(candidate, expected))) return response(403, {});
    const event = JSON.parse(body);
    const type = event.type === 'email.complained' ? 'complaint'
      : event.type === 'email.bounced' ? 'bounce' : null;
    if (!type) return response(200, { ok: true });
    if (type === 'bounce' && event.data?.bounce?.type?.toLowerCase() !== 'permanent') {
      return response(200, { ok: true });
    }
    if (!Array.isArray(event.data?.to) || event.data.to.length !== 1 || typeof event.data.to[0] !== 'string') {
      return response(400, {});
    }
    const { error } = await service().rpc('record_mail_webhook', {
      event_id: id, provider: event.data.email_id, address: event.data.to[0], category: type,
    });
    return response(error ? 503 : 200, { ok: !error });
  } catch {
    return response(400, {});
  }
});
