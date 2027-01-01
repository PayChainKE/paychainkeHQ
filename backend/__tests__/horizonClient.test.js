import { jest } from '@jest/globals';
import http from 'http';

const horizon = await import('../utils/horizonClient.js');

// Two small local servers stand in for Horizon, so real HTTP is exercised.
const start = (respond) => new Promise((resolve) => {
  const s = http.createServer((req, res) => respond(req, res));
  s.hits = 0;
  s.on('request', () => { s.hits++; });
  s.listen(0, '127.0.0.1', () => { s.url = `http://127.0.0.1:${s.address().port}`; resolve(s); });
});
const ok = (req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ last_ledger: '7' })); };
const broken = (req, res) => { res.statusCode = 503; res.end('{}'); };
const read = () => horizon.withHorizon((server) => server.feeStats());

let servers; let events; let stop;
beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  servers = []; events = [];
  stop = horizon.onNetworkEvent((e) => events.push(e.type));
});
afterEach(() => { stop(); servers.forEach((s) => s.close()); jest.restoreAllMocks(); });
const up = async (...handlers) => {
  servers = await Promise.all(handlers.map(start));
  horizon.__setHorizonUrls(servers.map((s) => s.url));
};

test('uses only the main server while it works', async () => {
  await up(ok, ok);
  await expect(read()).resolves.toMatchObject({ last_ledger: '7' });
  expect(servers.map((s) => s.hits)).toEqual([1, 0]);
  expect(events).toEqual([]);
});

test('switches to the backup when the main server fails, and stays there while it is down', async () => {
  await up(broken, ok);
  await expect(read()).resolves.toMatchObject({ last_ledger: '7' });
  await read();
  expect(servers.map((s) => s.hits)).toEqual([1, 2]);
  expect(events).toEqual(['provider_error', 'failover']);
  expect(horizon.networkStatus().map((s) => [s.role, s.healthy, s.active])).toEqual([['primary', false, false], ['backup', true, true]]);
});

test('goes back to the main server after its cooldown', async () => {
  let healthy = false;
  await up((q, r) => (healthy ? ok : broken)(q, r), ok);
  await read();
  healthy = true;
  const now = Date.now();
  jest.spyOn(Date, 'now').mockReturnValue(now + 16_000);
  await read();
  expect(servers.map((s) => s.hits)).toEqual([2, 1]);
  expect(events).toEqual(['provider_error', 'failover', 'primary_retried', 'recovered']);
});

test('a single failing server is retried with growing waits, then gives up', async () => {
  await up(broken);
  await expect(read()).rejects.toThrow();
  expect(servers[0].hits).toBe(4);
  expect(events.filter((e) => e === 'retry')).toHaveLength(3);
  expect([0, 1, 2].map((n) => horizon.backoffDelay(n, () => 0))).toEqual([400, 800, 1600]);
});

test('"not found" is an answer, not a failure', async () => {
  await up((q, r) => { r.statusCode = 404; r.setHeader('content-type', 'application/json'); r.end('{"status":404}'); }, ok);
  await expect(horizon.withHorizon((s) => s.transactions().transaction('x').call())).rejects.toMatchObject({ response: { status: 404 } });
  expect(servers[1].hits).toBe(0);
  expect(events).toEqual([]);
});
