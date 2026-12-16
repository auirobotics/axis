import { hex, hmac, response, service, setting } from '../_shared/services.ts';

Deno.serve(async request => {
  const origin = new URL(setting('AXIS_SITE_URL')).origin;
  if (request.headers.get('Origin') !== origin) return response(403, {});
  if (request.method === 'OPTIONS') return response(204, null, origin);
  if (request.method !== 'POST') return response(405, {}, origin);
  try {
    const text = await request.text();
    if (text.length > 12_000) return response(413, {}, origin);
    const { details, token } = JSON.parse(text);
    if (typeof token !== 'string' || !token || token.length > 2048 ||
      !details || details.acknowledged !== true || typeof details.email !== 'string') {
      return response(400, {}, origin);
    }
    const address = details.email.trim().toLowerCase();
    const source = request.headers.get('cf-connecting-ip') || 'unavailable';
    const secret = setting('AXIS_RATE_LIMIT_KEY');
    const admin = service();
    const limit = await admin.rpc('limit_axis_request', {
      pseudonym: hex(await hmac(secret, 'application-source:' + source)), max_attempts: 30,
    });
    if (!limit.data) return response(429, {}, origin);
    const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', signal: AbortSignal.timeout(5000),
      body: new URLSearchParams({ secret: setting('AXIS_TURNSTILE_SECRET'), response: token }),
    });
    const result = await check.json();
    if (result.success !== true || result.hostname !== new URL(origin).hostname || result.action !== 'axis-apply') {
      return response(403, { error: 'Refresh the security check and try again.' }, origin);
    }
    const addressLimit = await admin.rpc('limit_axis_request', {
      pseudonym: hex(await hmac(secret, 'application-email:' + address)), max_attempts: 5,
    });
    if (!addressLimit.data) return response(202, { accepted: true }, origin);
    const saved = await admin.rpc('submit_axis_application', {
      details: { ...details, email: address }, notice: setting('AXIS_APPLICATION_NOTICE_REVISION'),
    });
    return saved.error ? response(400, { error: 'Check the application fields.' }, origin)
      : response(202, { accepted: true }, origin);
  } catch {
    return response(503, { error: 'Intake is temporarily unavailable.' }, origin);
  }
});
