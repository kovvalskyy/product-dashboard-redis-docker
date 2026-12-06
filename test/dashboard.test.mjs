import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));

async function waitFor(check, description, timeout = 45_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

test('stores products, updates cached statistics and delivers events to the worker', { timeout: 300_000 }, async (t) => {
  const project = `dashboard-test-${randomUUID().slice(0, 8)}`;
  const directory = await mkdtemp(path.join(tmpdir(), 'product-dashboard-test-'));
  const env = {
    ...process.env,
    APP_VERSION: project,
    POSTGRES_DB: 'products',
    REDIS_URL: 'redis://redis:6379',
    COMPOSE_PROFILES: '',
    COMPOSE_DISABLE_ENV_FILE: '1'
  };
  const docker = (args, timeout = 60_000) =>
    exec('docker', args, { cwd: directory, env, timeout, maxBuffer: 8 * 1024 * 1024 });
  const compose = (...args) => docker(
    ['compose', '-f', 'docker-compose.yml', '-f', 'compose.test.yml', '--project-name', project, ...args],
    args[0] === 'up' ? 180_000 : 60_000
  );
  let starting = false;
  t.after(async () => {
    try {
      if (starting) {
        await compose('down', '--volumes', '--remove-orphans');
        const { stdout } = await docker([
          'image', 'ls', '--filter', `reference=*:${project}`, '--format', '{{.Repository}}:{{.Tag}}'
        ]);
        const tags = stdout.trim().split(/\s+/).filter(Boolean);
        if (tags.length) await docker(['image', 'rm', '--no-prune', ...tags]);
      }
    } finally {
      await rm(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  }, { timeout: 90_000 });

  for (const name of ['docker-compose.yml', 'nginx.conf', '.env.common', '.dockerignore']) {
    await cp(path.join(root, name), path.join(directory, name));
  }
  for (const component of ['backend', 'frontend', 'worker']) {
    await cp(path.join(root, component), path.join(directory, component), {
      recursive: true,
      filter: (source) => !['node_modules', 'dist', '.git', '.env'].includes(path.basename(source))
    });
  }
  await mkdir(path.join(directory, 'secrets'));
  for (const name of ['db_user.txt', 'db_password.txt']) {
    await cp(path.join(root, 'secrets', `${name}.example`), path.join(directory, 'secrets', name));
  }
  await writeFile(path.join(directory, 'compose.test.yml'),
    'services:\n  nginx:\n    ports:\n      - target: 80\n        host_ip: 127.0.0.1\n');

  starting = true;
  await compose('up', '-d', '--build');
  const { stdout } = await compose('port', 'nginx', '80');
  const address = stdout.trim();
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  const api = (resource, options) => fetch(`http://${address}/api/${resource}`, {
    ...options,
    signal: AbortSignal.timeout(4500)
  });
  await waitFor(async () => {
    const response = await api('health').catch(() => undefined);
    if (!response) return false;
    await response.body?.cancel();
    return response.ok;
  }, 'API and its dependencies');

  const createProduct = async (name) => {
    const response = await api('items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    assert.equal(response.status, 201);
    return response.json();
  };

  const initial = await api('stats');
  assert.equal(initial.status, 200);
  const { totalItems } = await initial.json();
  const cached = await api('stats');
  assert.equal(cached.headers.get('x-cache'), 'HIT');
  await cached.body?.cancel();

  const product = await createProduct('Integration test product');
  const list = await api('items');
  assert.equal(list.status, 200);
  const { items } = await list.json();
  assert.ok(items.some(({ id, name }) => id === product.id && name === product.name));

  const refreshed = await api('stats');
  assert.equal(refreshed.status, 200);
  assert.equal((await refreshed.json()).totalItems, totalItems + 1);
  await waitFor(async () => {
    const { stdout: logs } = await compose('logs', '--no-color', 'worker');
    return logs.split('\n').some((line) => line.includes('item_created') && line.includes(product.name));
  }, 'worker log for item_created');

  await compose('stop', '-t', '3', 'redis');
  const offlineProduct = await createProduct('Saved while Redis was unavailable');
  const uncached = await api('stats');
  assert.equal(uncached.status, 200);
  assert.equal(uncached.headers.get('x-cache'), 'BYPASS');
  assert.equal((await uncached.json()).totalItems, totalItems + 2);
  assert.ok(offlineProduct.id);
});
