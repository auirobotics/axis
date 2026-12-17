import { createHmac } from 'node:crypto';

const job = process.argv[2];
const base = process.env.AXIS_FUNCTION_URL;
const secret = process.env.AXIS_JOB_SECRET;
if (!job || !base || !secret) throw new Error('Configure the job name, endpoint and signing secret.');
const payload = JSON.stringify({ job });
const timestamp = String(Math.floor(Date.now() / 1000));
const signature = createHmac('sha256', secret).update(timestamp + '.' + payload).digest('hex');
const result = await fetch(new URL('jobs', new URL(base.endsWith('/') ? base : base + '/')), {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-axis-timestamp': timestamp,
    'x-axis-signature': signature,
  },
  body: payload,
  signal: AbortSignal.timeout(90_000),
});
if (!result.ok) throw new Error('Axis job failed with HTTP ' + result.status);
