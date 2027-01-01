import * as StellarSdk from '@stellar/stellar-sdk';
import dotenv from 'dotenv';

dotenv.config();

// Every call to Stellar goes through here, so one Horizon server being slow or
// down doesn't stop settlements. STELLAR_HORIZON_URL is the main server;
// STELLAR_FALLBACK_HORIZON_URLS (comma-separated) are used while it is failing.
// Only list servers you trust: what they say about a transaction decides
// whether a merchant is refunded.

const CALL_TIMEOUT_MS = Number(process.env.STELLAR_RPC_TIMEOUT_MS) || 8_000;
const SUBMIT_TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 4;
const BACKOFF_MS = 400;
const COOLDOWN_MS = 15_000;
const MAX_COOLDOWN_MS = 5 * 60_000;

const primaryUrl = process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';
const fallbackUrls = (process.env.STELLAR_FALLBACK_HORIZON_URLS || '').split(',').map((u) => u.trim()).filter(Boolean);

const makeEndpoint = (url) => ({
  url,
  host: new URL(url).host,
  server: new StellarSdk.Horizon.Server(url, { allowHttp: /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url) }),
  failures: 0,
  downUntil: 0,
  lastError: null,
});
let endpoints = [...new Set([primaryUrl, ...fallbackUrls])].map(makeEndpoint);
let active = endpoints[0];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** 400 ms, 800 ms, 1.6 s ... plus up to 25% so retries don't arrive together. */
export const backoffDelay = (attempt, random = Math.random) => Math.round(BACKOFF_MS * 2 ** attempt * (1 + random() / 4));

// ── Events (failovers, retries, fee bumps) ──────────────────────────────
const listeners = new Set();
export const onNetworkEvent = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const emitNetworkEvent = (type, data = {}) => {
  const event = { type, at: new Date(), ...data };
  console.log(`[STELLAR_NETWORK] ${type} ${JSON.stringify(data)}`);
  for (const fn of listeners) { try { fn(event); } catch { /* a listener can't break a payment */ } }
};

/** True when the server itself failed, rather than answering "no" to the request. */
export const isProviderFault = (err) => {
  const status = err?.response?.status;
  return !status || status === 429 || status >= 500;
};

const callTimeout = (promise, ms) => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

const pick = () => {
  const now = Date.now();
  const next = endpoints.find((e) => e.downUntil <= now) || endpoints.reduce((a, b) => (b.downUntil < a.downUntil ? b : a));
  if (next !== active) {
    emitNetworkEvent(next === endpoints[0] ? 'primary_retried' : 'failover', { from: active.host, to: next.host });
    active = next;
  }
  return next;
};
const markUp = (endpoint) => {
  if (endpoint.failures) emitNetworkEvent('recovered', { host: endpoint.host });
  Object.assign(endpoint, { failures: 0, downUntil: 0, lastError: null });
};
const markDown = (endpoint, err) => {
  endpoint.failures++;
  endpoint.downUntil = Date.now() + Math.min(COOLDOWN_MS * 2 ** (endpoint.failures - 1), MAX_COOLDOWN_MS);
  endpoint.lastError = err.message;
  emitNetworkEvent('provider_error', { host: endpoint.host, error: err.message });
};

/**
 * Runs a read against the first healthy server. Moves to the next one at once
 * when there is one, otherwise waits (longer each time) and tries again. Real
 * answers such as "not found" are returned to the caller straight away.
 */
export async function withHorizon(read) {
  for (let attempt = 0; ; attempt++) {
    const endpoint = pick();
    try {
      const result = await callTimeout(read(endpoint.server), CALL_TIMEOUT_MS);
      markUp(endpoint);
      return result;
    } catch (err) {
      if (!isProviderFault(err)) { markUp(endpoint); throw err; }
      markDown(endpoint, err);
      if (attempt + 1 >= MAX_ATTEMPTS) throw err;
      if (!endpoints.some((e) => e.downUntil <= Date.now())) {
        const waitMs = backoffDelay(attempt);
        emitNetworkEvent('retry', { attempt: attempt + 2, waitMs });
        await sleep(waitMs);
      }
    }
  }
}

/**
 * Sends a transaction once. Never repeated here: without a clear answer it may
 * have landed, so the caller has to check the ledger first.
 */
export async function submitOnce(transaction) {
  const endpoint = pick();
  try {
    const result = await callTimeout(endpoint.server.submitTransaction(transaction), SUBMIT_TIMEOUT_MS);
    markUp(endpoint);
    return result;
  } catch (err) {
    if (isProviderFault(err)) markDown(endpoint, err);
    throw err;
  }
}

export const networkStatus = () => endpoints.map((e, i) => ({
  host: e.host,
  role: i === 0 ? 'primary' : 'backup',
  healthy: e.downUntil <= Date.now() && e.failures === 0,
  active: e === active,
}));

/** Test hook: replaces the configured servers. */
export const __setHorizonUrls = (urls) => { endpoints = urls.map(makeEndpoint); [active] = endpoints; };
