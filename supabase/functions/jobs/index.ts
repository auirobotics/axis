import { hex, hmac, match, response, service, setting } from '../_shared/services.ts';

const templates: Record<string, [string, string, string]> = {
  assignment: ['You have a new task', 'You have a new task. Open it in Axis.', '/tasks/'],
  mention: ['You were mentioned in Axis', 'You were mentioned in a comment.', '/tasks/'],
  purchase_approved: ['Purchase request approved', 'Your purchase request was approved.', '/requests/'],
  purchase_rejected: ['Purchase request rejected', 'Your purchase request was rejected.', '/requests/'],
  digest: ['Your Axis digest', 'Open Axis to review overdue and upcoming work.', '/me/tasks'],
};

async function authenticated(request: Request, body: string) {
  const stamp = request.headers.get('x-axis-timestamp') || '';
  const provided = request.headers.get('x-axis-signature') || '';
  if (!/^\d{10}$/.test(stamp) || Math.abs(Date.now() / 1000 - Number(stamp)) > 120) return false;
  return match(hex(await hmac(setting('AXIS_JOB_SECRET'), stamp + '.' + body)), provided);
}

async function dispatch(admin: ReturnType<typeof service>) {
  const { data, error } = await admin.rpc('claim_mail');
  if (error) throw error;
  for (const item of data || []) {
    const permitted = await admin.rpc('confirm_mail', { delivery_id: item.id });
    const template = templates[item.kind];
    let state = 'suppressed';
    let errorCode: string | null = template ? 'access_or_preference' : 'unknown_template';
    let provider: string | null = null;
    if (permitted.error) throw permitted.error;
    if (permitted.data && template) {
      const [subject, copy, path] = template;
      const link = new URL(path + (path.endsWith('/') ? item.target_id : ''), setting('AXIS_SITE_URL')).href;
      state = 'failed';
      errorCode = 'delivery_uncertain';
      try {
        const result = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + setting('RESEND_API_KEY'),
            'Content-Type': 'application/json',
            'Idempotency-Key': 'axis-' + item.id,
          },
          body: JSON.stringify({
            from: setting('AXIS_EMAIL_FROM'), to: [item.email], subject, text: copy + '\n\n' + link,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (result.ok) {
          const details = await result.json();
          if (typeof details.id === 'string') {
            state = 'sent';
            errorCode = null;
            provider = details.id;
          }
        } else if (result.status === 429) {
          errorCode = 'transient';
        } else if (result.status < 500) {
          errorCode = 'provider_rejected';
        }
      } catch {
        // A network timeout may follow acceptance. Reconcile before replay.
      }
    }
    const saved = await admin.rpc('finish_mail', {
      delivery_id: item.id, delivery_state: state, delivery_error: errorCode, provider,
    });
    if (saved.error) throw saved.error;
  }
}

Deno.serve(async request => {
  if (request.method !== 'POST') return response(405, {});
  try {
    const body = await request.text();
    if (body.length > 1024 || !await authenticated(request, body)) return response(403, {});
    const { job } = JSON.parse(body);
    const admin = service();
    if (job === 'digest') {
      const digest = await admin.rpc('queue_daily_digest');
      const prune = await admin.rpc('prune_axis_metadata');
      if (digest.error || prune.error) throw new Error('Digest failed');
      await dispatch(admin);
    } else if (job === 'dispatch') {
      await dispatch(admin);
    } else if (job === 'verify-backup') {
      const backup = await admin.rpc('record_axis_backup');
      if (backup.error) throw backup.error;
    } else if (job !== 'health') {
      return response(400, {});
    }
    if (job === 'health') {
      const { data, error } = await admin.rpc('axis_health');
      if (error || !data.board_ready) return response(503, {});
      return response(200, { ok: true });
    }
    return response(200, { ok: true });
  } catch {
    return response(503, { ok: false });
  }
});
