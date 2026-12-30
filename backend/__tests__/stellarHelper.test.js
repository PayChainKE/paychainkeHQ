import { jest } from '@jest/globals';
import * as StellarSdk from '@stellar/stellar-sdk';

const master = StellarSdk.Keypair.random();
const dest = StellarSdk.Keypair.random().publicKey();
process.env.PAYCHAIN_MASTER_SECRET_KEY = master.secret();
process.env.USDC_ISSUER_ADDRESS = StellarSdk.Keypair.random().publicKey();
process.env.STELLAR_NETWORK = 'testnet';

const stellar = await import('../utils/stellarHelper.js');
const server = StellarSdk.Horizon.Server.prototype;

const httpError = (status, resultCodes) => Object.assign(new Error(`status ${status}`), {
  response: { status, data: resultCodes ? { extras: { result_codes: resultCodes } } : {} },
});
// What Horizon reports: the latest ledger's time, and the transaction (or a 404).
const mockLedger = ({ closedAt = new Date(), tx = null }) => {
  jest.spyOn(server, 'ledgers').mockReturnValue({
    order: () => ({ limit: () => ({ call: async () => ({ records: [{ closed_at: closedAt.toISOString() }] }) }) }),
  });
  jest.spyOn(server, 'transactions').mockReturnValue({
    transaction: () => ({ call: async () => { if (!tx) throw httpError(404); return tx; } }),
  });
};

beforeEach(() => {
  for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
  jest.spyOn(server, 'fetchBaseFee').mockResolvedValue(100);
  jest.spyOn(server, 'loadAccount').mockImplementation(async () => new StellarSdk.Account(master.publicKey(), '1'));
});
afterEach(() => jest.restoreAllMocks());

test('network name is case-insensitive', () => {
  expect(stellar.STELLAR_NETWORK).toBe('TESTNET');
});

describe('getWalletBalance', () => {
  test('throws when the network is down instead of reporting 0', async () => {
    server.loadAccount.mockRejectedValue(new Error('socket hang up'));
    await expect(stellar.getWalletBalance(dest)).rejects.toThrow(/could not read/i);
  });
  test('an account that does not exist holds 0', async () => {
    server.loadAccount.mockRejectedValue(httpError(404));
    await expect(stellar.getWalletBalance(dest)).resolves.toBe(0);
  });
});

describe('withAccountLock', () => {
  test('runs one at a time per wallet, and a failure does not block the queue', async () => {
    let running = 0; let max = 0;
    const job = (fail) => async () => {
      max = Math.max(max, ++running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (fail) throw new Error('x');
      return 'ok';
    };
    const results = await Promise.allSettled([job(), job(true), job()].map((j) => stellar.withAccountLock('A', j)));
    expect(max).toBe(1);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  });
});

describe('lookupTransaction', () => {
  const now = Date.now();
  test.each([
    ['success', { tx: { successful: true } }, now],
    ['failed', { tx: { successful: false } }, now],
    ['unknown', { closedAt: new Date(now) }, now + 20_000],
    ['unknown', { closedAt: new Date(now) }, now - 5_000], // inside the safety margin
    ['expired', { closedAt: new Date(now) }, now - 60_000],
  ])('%s', async (expected, ledger, expiresAt) => {
    mockLedger(ledger);
    await expect(stellar.lookupTransaction('h', new Date(expiresAt))).resolves.toBe(expected);
  });
});

describe('sending', () => {
  test('a used sequence number is rebuilt, and the new hash is recorded first', async () => {
    jest.spyOn(server, 'submitTransaction')
      .mockRejectedValueOnce(httpError(400, { transaction: 'tx_bad_seq' }))
      .mockResolvedValueOnce({ hash: 'landed' });
    const onPrepared = jest.fn();
    await expect(stellar.settleInflationShield(dest, 1, { onPrepared })).resolves.toBe('landed');
    expect(onPrepared).toHaveBeenCalledTimes(2);
  });
  test('nothing is sent if the hash could not be recorded', async () => {
    const submit = jest.spyOn(server, 'submitTransaction');
    await expect(stellar.settleInflationShield(dest, 1, { onPrepared: async () => { throw new Error('db down'); } })).rejects.toThrow(/db down/);
    expect(submit).not.toHaveBeenCalled();
  });
  test('a lost response is settled from the ledger, never by a second payment', async () => {
    mockLedger({ tx: { successful: true } });
    const submit = jest.spyOn(server, 'submitTransaction').mockRejectedValue(new Error('timeout'));
    let hash;
    await expect(stellar.settleInflationShield(dest, 1, { onPrepared: (p) => { hash = p.hash; } })).resolves.toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(submit).toHaveBeenCalledTimes(1);
  });
});

describe('getIncomingUsdcPayments', () => {
  const op = (over) => ({
    type: 'payment', transaction_hash: 'h1', transaction_successful: true, from: 'GCUSTOMER', to: dest, amount: '10.5000000',
    asset_code: 'USDC', asset_issuer: process.env.USDC_ISSUER_ADDRESS, created_at: '2026-12-30T10:00:00Z', transaction_attr: { memo: 'PC1' }, ...over,
  });
  const mockPayments = (records) => {
    const q = { forAccount: () => q, join: () => q, order: () => q, limit: () => q, call: async () => ({ records }) };
    jest.spyOn(server, 'payments').mockReturnValue(q);
  };
  test('keeps only customer USDC received by this wallet, one row per transaction', async () => {
    mockPayments([
      op(), op({ amount: '2.0000000' }), op({ transaction_hash: 'h2', amount: '1.0000000' }),
      op({ transaction_hash: 'x1', from: master.publicKey() }), // our own settlement
      op({ transaction_hash: 'x2', from: dest, to: 'GOTHER' }), // paid out
      op({ transaction_hash: 'x3', asset_issuer: 'GFAKE' }), // fake "USDC"
      op({ transaction_hash: 'x4', transaction_successful: false }),
      op({ transaction_hash: 'x5', type: 'create_account' }),
    ]);
    const rows = await stellar.getIncomingUsdcPayments(dest);
    expect(rows.map((r) => [r.hash, r.amount])).toEqual([['h1', 12.5], ['h2', 1]]);
    expect(rows[0].memo).toBe('PC1');
  });
});
