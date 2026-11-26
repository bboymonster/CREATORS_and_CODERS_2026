import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('ответы, QR, внешние источники, метрики и CRM согласованы', async (t) => {
  const data = await mkdtemp(join(tmpdir(), 'ges2-test-'));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], {
    env: { ...process.env, PORT: '0', GES2_HOST: '127.0.0.1', GES2_PUBLIC_URL: '', GES2_DATA_DIR: data,
      GES2_ADMIN_KEY: 'qa-admin', GES2_INGEST_KEY: 'qa-ingest' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(async () => {
    if (child.exitCode === null) {
      const closed = once(child, 'exit');
      child.kill();
      await closed;
    }
    await rm(data, { recursive: true, force: true, maxRetries: 3 });
  });
  const [ready] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(([code]) => { throw new Error(`Server startup failed (${code})`); }),
  ]);
  const base = ready.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(base);

  async function request(url, { data, headers, status = 200 } = {}) {
    const result = await fetch(base + url, data === undefined ? { headers } : {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
    });
    assert.equal(result.status, status, `${url}: ${result.status} instead of ${status}`);
    return result;
  }
  const cookies = res => ({ Cookie: res.headers.get('Set-Cookie').split(';')[0] });
  const report = '/api/analytics?mode=live&days=7';
  const crm = '/api/export?mode=live&days=7';

  await request(report, { status: 401 });
  await request('/api/ingest/sensor', { data: {}, status: 401 });
  const staff = cookies(await request('/api/session', { data: { key: 'qa-admin' } }));
  const day = (await (await request('/api/guest')).json()).today;
  const empty = await (await request(report, { headers: staff })).json();
  assert.equal(empty.estimate, null);
  assert.equal(empty.unique, 0);
  const sample = await (await request('/api/analytics?days=7')).json();
  assert.ok(sample.estimate > 0);
  assert.ok(sample.visits.total > 0);

  const qr = await (await request('/api/qr?point=exit', { headers: staff })).json();
  const qrUrl = new URL(qr.href);
  assert.equal(qrUrl.pathname, '/inside');
  const svg = await request('/api/qr.svg?point=exit&download', { headers: staff });
  assert.match(svg.headers.get('Content-Disposition'), /ges2-exit\.svg/);
  assert.match(await svg.text(), /<svg[^>]+/);

  const point = qrUrl.searchParams.get('point');
  const sig = qrUrl.searchParams.get('sig');
  const guest = cookies(await request('/api/respond', { data: { kind: 'plan', scenario: 'friends', planDay: day } }));
  const restored = await (await request('/api/guest', { headers: guest })).json();
  assert.equal(restored.plan.scenario, 'friends');
  assert.equal(restored.plan.planDay, day);
  await request('/api/respond', { data: { kind: 'visit', scenario: 'art', email: 'test@example.invalid' }, headers: guest, status: 400 });
  await request('/api/respond', { data: { kind: 'visit', scenario: 'walk', point, sig: 'invalid' }, headers: guest });
  const invalid = await (await request(report, { headers: staff })).json();
  assert.equal(invalid.qr, 0);
  await request('/api/respond', { data: { kind: 'visit', scenario: 'friends', point, sig, email: 'test@example.invalid', consent: true }, headers: guest });
  await request('/api/respond', { data: { kind: 'visit', scenario: 'walk' }, headers: guest });

  const source = { Authorization: 'Bearer qa-ingest' };
  const sensor = { records: [{ date: day, count: 142 }] };
  await request('/api/ingest/sensor', { data: { records: [...sensor.records, { date: '2001-02-29', count: 10 }] }, headers: source, status: 400 });
  assert.equal((await (await request(report, { headers: staff })).json()).raw, null);
  assert.equal((await (await request('/api/ingest/sensor', { data: sensor, headers: source })).json()).changed, 1);
  assert.equal((await (await request('/api/ingest/sensor', { data: sensor, headers: source })).json()).unchanged, 1);
  const csv = `\uFEFFid;date;sensor;manual;children\r\n"control-1";${day};78;90;12\r\n`;
  assert.equal((await (await request('/api/ingest/calibration', { data: { csv }, headers: staff })).json()).changed, 1);
  const tickets = { records: [{ id: 'scan-a', date: day }, { id: 'scan-a', date: day }] };
  assert.equal((await (await request('/api/ingest/tickets', { data: tickets, headers: source })).json()).changed, 1);

  const actual = await (await request(report, { headers: staff })).json();
  assert.equal(actual.raw, 142);
  assert.equal(actual.estimate, 164);
  assert.equal(actual.coveredDays, 1);
  assert.equal(actual.sample.children, 12);
  assert.equal(actual.tickets, 1);
  assert.equal(actual.visits.total, 1);
  assert.equal(actual.visits.entries[0].key, 'walk');
  assert.equal(actual.unique, 1);
  assert.equal(actual.plans.total, 1);
  assert.equal(actual.qr, 1);
  assert.equal(actual.coverage, 1 / 164);
  assert.equal(actual.linked, 1);
  assert.equal(actual.contacts, 1);
  assert.match(await (await request(`${crm}&scenario=friends`, { headers: staff })).text(), /test@example\.invalid/);
  assert.doesNotMatch(await (await request(`${crm}&scenario=walk`, { headers: staff })).text(), /test@example\.invalid/);
  await request(crm, { status: 401 });

  const forgotten = await (await request('/api/forget', { data: {}, headers: guest })).json();
  assert.deepEqual(forgotten, { responses: 2, contacts: 1 });
  const after = await (await request(report, { headers: staff })).json();
  assert.equal(after.unique, 0);
  assert.equal(after.linked, 0);
  assert.equal(after.contacts, 0);
  assert.equal(after.estimate, 164);
});
