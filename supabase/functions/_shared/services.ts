import { createClient } from 'npm:@supabase/supabase-js@2.95.3';

export function setting(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error('Configuration unavailable');
  return value;
}

export function service() {
  return createClient(setting('SUPABASE_URL'), setting('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function caller(request?: Request) {
  const authorization = request?.headers.get('Authorization');
  return createClient(setting('SUPABASE_URL'), setting('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: authorization ? { Authorization: authorization } : {} },
  });
}

export function response(status: number, body: unknown, origin?: string) {
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, x-client-info, content-type');
    headers.set('Vary', 'Origin');
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

const encoder = new TextEncoder();
export async function hmac(secret: string | Uint8Array<ArrayBuffer>, message: string) {
  const key = await crypto.subtle.importKey(
    'raw', typeof secret === 'string' ? encoder.encode(secret) : secret,
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

export function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function match(first: string, second: string) {
  if (first.length !== second.length) return false;
  let differences = 0;
  for (let i = 0; i < first.length; i++) differences |= first.charCodeAt(i) ^ second.charCodeAt(i);
  return differences === 0;
}
