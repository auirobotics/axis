import { caller, hex, response, setting } from '../_shared/services.ts';
import { csvRows, mappedRows } from '../_shared/csv.ts';

Deno.serve(async request => {
  const origin = new URL(setting('AXIS_SITE_URL')).origin;
  if (request.headers.get('Origin') !== origin) return response(403, {});
  if (request.method === 'OPTIONS') return response(204, null, origin);
  if (request.method !== 'POST') return response(405, {}, origin);
  try {
    const api = caller(request);
    const account = await api.rpc('axis_context');
    if (account.error || !account.data?.board) return response(403, {}, origin);
    const text = await request.text();
    if (text.length > 800_000) return response(413, {}, origin);
    const { csv, columns, submit, merge } = JSON.parse(text);
    if (typeof csv !== 'string' || !columns || typeof columns !== 'object') return response(400, {}, origin);
    const rows = mappedRows(csvRows(csv), columns);
    const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(csv))));
    const { data, error } = await api.rpc('import_axis_companies', {
      digest: hash, rows, commit_import: submit === true, merge_matches: merge === true,
    });
    return error ? response(409, {}, origin) : response(200, data, origin);
  } catch (error) {
    return response(400, { error: error instanceof Error ? error.message : 'Invalid file.' }, origin);
  }
});
