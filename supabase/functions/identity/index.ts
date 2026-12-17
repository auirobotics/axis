import { caller, hex, hmac, response, service, setting } from '../_shared/services.ts';

const generic = { accepted: true };
const normalize = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validAddress = (value: string) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

async function sendLogin(email: string) {
  const admin = service();
  const { data: eligible, error } = await admin.rpc('login_identity', { email_address: email });
  if (error || !eligible?.[0]) return false;
  const identity = eligible[0];
  if (!identity.auth_id) {
    const { data: result, error: creation } = await admin.auth.admin.createUser({
      email: identity.email,
      email_confirm: true,
    });
    if (creation || !result.user) return false;
    const binding = await admin.rpc('bind_login_identity', {
      identity_id: identity.identity,
      auth_subject: result.user.id,
    });
    if (binding.error || !binding.data) return false;
  }
  const { error: delivery } = await caller().auth.signInWithOtp({
    email: identity.email,
    options: { shouldCreateUser: false, emailRedirectTo: new URL('/auth/confirm', setting('AXIS_SITE_URL')).href },
  });
  if (identity.send_invitation) {
    await admin.rpc('set_invite_delivery', { invite_id: identity.invitation, delivered: !delivery });
  }
  return !delivery;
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
    const email = normalize(body.email);
    if (!validAddress(email)) return response(202, generic, origin);
    const admin = service();
    const secret = setting('AXIS_RATE_LIMIT_KEY');
    const source = request.headers.get('cf-connecting-ip') ?? 'unavailable';
    const [addressLimit, sourceLimit] = await Promise.all([
      admin.rpc('limit_axis_request', { pseudonym: hex(await hmac(secret, 'email:' + email)), max_attempts: 5 }),
      admin.rpc('limit_axis_request', { pseudonym: hex(await hmac(secret, 'source:' + source)), max_attempts: 40 }),
    ]);
    if (!addressLimit.data || !sourceLimit.data) return response(202, generic, origin);

    if (body.action === 'sponsor-invite') {
      const grant = await caller(request).rpc('grant_sponsor_page',{
        page_id: body.page, contact_id: body.contact, expires_on: body.expires || null,
      });
      if (grant.error || !grant.data) return response(403,{ error: 'Sponsor grant unavailable.' },origin);
      const contact = await caller(request).from('contacts').select('email').eq('id',body.contact).maybeSingle();
      const sent = contact.data?.email === email && await sendLogin(email);
      return response(202,{ grant: grant.data,sent },origin);
    }
    if (body.action === 'invite') {
      const name = typeof body.display_name === 'string' ? body.display_name.trim() : '';
      if (!name || name.length > 120) return response(400, { error: 'Enter a name.' }, origin);
      const { data: invite, error } = await caller(request).rpc('issue_invite', {
        email_address: email, display_name: name, initial_role: body.role, office_name: body.office || null,
      });
      if (error || !invite) return response(403, { error: 'Invitation unavailable.' }, origin);
      const sent = await sendLogin(email);
      return response(202, { invite, sent }, origin);
    }

    if (body.action !== 'login') return response(400, {}, origin);
    // Separate the response from eligibility and mail timing where the runtime supports background work.
    const delivery = sendLogin(email).catch(() => false);
    const edge = (globalThis as typeof globalThis & { EdgeRuntime?: { waitUntil: (task: Promise<unknown>) => void } }).EdgeRuntime;
    if (edge) edge.waitUntil(delivery);
    else await delivery;
    return response(202, generic, origin);
  } catch {
    return response(503, { error: 'Axis is temporarily unavailable.' }, origin);
  }
});
