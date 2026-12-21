// Synthetic-data tests for the operations preflight and workflow wiring.
// Run with: node --test scripts/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const SYNTHETIC = 'synthetic-value-7f3a9c-do-not-print';

function preflight(args, env = {}) {
  const clean = { PATH: process.env.PATH, ...env };
  const run = spawnSync('bash', [new URL('scripts/ops-preflight.sh', root).pathname, ...args], {
    env: clean, encoding: 'utf8',
  });
  return { code: run.status, out: run.stdout + run.stderr };
}

test('fails closed and names every missing variable and secret', () => {
  const { code, out } = preflight(['variable:AXIS_FUNCTION_URL', 'secret:AXIS_JOB_SECRET']);
  assert.equal(code, 1);
  assert.match(out, /::error title=Missing operations configuration::.*missing variable AXIS_FUNCTION_URL\./);
  assert.match(out, /missing secret AXIS_JOB_SECRET\./);
  assert.doesNotMatch(out, /passed/);
});

test('treats blank and whitespace-only values as missing', () => {
  const { code, out } = preflight(['variable:AXIS_FUNCTION_URL', 'secret:AXIS_JOB_SECRET'], {
    AXIS_FUNCTION_URL: '', AXIS_JOB_SECRET: ' \n\t ',
  });
  assert.equal(code, 1);
  assert.match(out, /missing variable AXIS_FUNCTION_URL/);
  assert.match(out, /missing secret AXIS_JOB_SECRET/);
});

test('reports only the missing name and never prints a present value', () => {
  const { code, out } = preflight(['variable:AXIS_FUNCTION_URL', 'secret:AXIS_JOB_SECRET'], {
    AXIS_FUNCTION_URL: 'https://example.invalid/functions/v1', AXIS_JOB_SECRET: SYNTHETIC,
  });
  assert.equal(code, 0);
  assert.ok(!out.includes(SYNTHETIC));
  assert.ok(!out.includes('example.invalid'));

  const partial = preflight(['secret:AXIS_JOB_SECRET', 'variable:AXIS_R2_ENDPOINT'], { AXIS_JOB_SECRET: SYNTHETIC });
  assert.equal(partial.code, 1);
  assert.ok(!partial.out.includes(SYNTHETIC));
  assert.doesNotMatch(partial.out, /AXIS_JOB_SECRET/);
  assert.match(partial.out, /missing variable AXIS_R2_ENDPOINT/);
});

test('rejects misuse instead of passing', () => {
  assert.equal(preflight([]).code, 2);
  for (const bad of ['AXIS_JOB_SECRET', 'token:AXIS_JOB_SECRET', 'secret:lower', 'secret:A::error::x', 'secret:']) {
    const { code, out } = preflight([bad], { AXIS_JOB_SECRET: SYNTHETIC });
    assert.equal(code, 2, bad);
    assert.ok(!out.includes(SYNTHETIC));
    assert.doesNotMatch(out, /::error::x/);
  }
});

function steps(workflow) {
  return read(workflow).split(/\n(?=      - )/).slice(1);
}
const names = step => [...step.matchAll(/^\s+(AXIS_[A-Z0-9_]+): \$\{\{ (secrets|vars)\.(AXIS_[A-Z0-9_]+) \}\}$/gm)]
  .map(([, env, scope, source]) => { assert.equal(env, source); return (scope === 'vars' ? 'variable:' : 'secret:') + env; });

for (const [workflow, consumer] of [
  ['.github/workflows/nightly.yml', 'Encrypt and verify backup'],
  ['.github/workflows/daily.yml', 'Check health and dispatch due digest'],
]) {
  test(workflow + ' runs preflight first and covers every consumed name', () => {
    const all = steps(workflow);
    const index = all.findIndex(step => step.includes('name: Preflight operations environment'));
    const use = all.findIndex(step => step.includes('name: ' + consumer));
    assert.ok(index >= 0 && use > index);
    assert.ok(all.slice(0, index).every(step => step.includes('actions/checkout@')), 'only checkout may precede preflight');
    const consumed = names(all[use]).sort();
    assert.deepEqual(names(all[index]).sort(), consumed);
    const args = all[index].split(/\brun:/)[1].match(/(?:variable|secret):AXIS_[A-Z0-9_]+/g).sort();
    assert.deepEqual(args, consumed);
  });

  test(workflow + ' keeps expressions out of run scripts', () => {
    for (const step of steps(workflow)) {
      const run = step.split(/\brun:/)[1];
      if (run) assert.doesNotMatch(run, /\$\{\{/);
    }
  });
}

test('nightly preflight covers every name backup.sh requires', () => {
  const required = [...read('scripts/backup.sh').matchAll(/\$\{(AXIS_[A-Z0-9_]+):\?\}/g)].map(match => match[1]);
  const nightly = read('.github/workflows/nightly.yml');
  for (const name of new Set(required)) assert.match(nightly, new RegExp(':' + name + '\\n'));
});

test('CI and README use the isolated Deno check command', () => {
  const command = 'deno check --no-config --lock=deno.lock --frozen --node-modules-dir=none supabase/functions/*/index.ts';
  assert.ok(read('.github/workflows/ci.yml').includes('run: ' + command + '\n'));
  assert.ok(read('README.md').includes('`' + command + '`'));
});
