import * as StellarSdk from '@stellar/stellar-sdk';
import axios from 'axios';
import dotenv from 'dotenv';
import { decryptKey } from './cryptoHelper.js';

dotenv.config();

// Exported so every module that needs to recognise "is this a USDC trustline
// to our issuer" (e.g. walletAuditController) reads the exact same value —
// two independently-hardcoded copies of this address previously drifted,
// which made the wallet audit page misreport USDC trustlines as missing.
// Upper-cased so STELLAR_NETWORK=testnet behaves the same as TESTNET.
export const STELLAR_NETWORK = (process.env.STELLAR_NETWORK || 'TESTNET').trim().toUpperCase();
export const HORIZON_URL = process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';
export const USDC_ASSET_CODE = process.env.USDC_ASSET_CODE || 'USDC';
// Placeholder only — this fallback fails checksum validation unless
// USDC_ISSUER_ADDRESS is set, which crashes the process at import time.
// Set the real issuer via env for any environment that touches Stellar/USDC.
export const USDC_ISSUER_ADDRESS = process.env.USDC_ISSUER_ADDRESS || 'GCCS5HLSMPIHCFIJIEKBHAS6WXCBUATQ4APAV5LWJ7E2U2HPYPWZ6TAE';
const NETWORK = STELLAR_NETWORK;
const MASTER_SECRET_KEY = process.env.PAYCHAIN_MASTER_SECRET_KEY;

const server = new StellarSdk.Horizon.Server(HORIZON_URL);
const usdcAsset = new StellarSdk.Asset(USDC_ASSET_CODE, USDC_ISSUER_ADDRESS);

/**
 * Creates a new Stellar Keypair, funds it (if testnet), and establishes a trustline for USDC.
 * @returns {Promise<{ publicKey: string, secretKey: string }>}
 */
export const provisionMerchantWallet = async () => {
  const pair = StellarSdk.Keypair.random();
  const publicKey = pair.publicKey();
  const secretKey = pair.secret();

  console.log(`🌟 Provisioning new Stellar wallet for merchant: ${publicKey}`);

  // Fund the account on Testnet via Friendbot
  if (NETWORK === 'TESTNET') {
    try {
      console.log(`🤖 Funding via Friendbot...`);
      await axios.get(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
      console.log(`✅ Friendbot funding successful.`);
    } catch (e) {
      console.error('❌ Friendbot funding failed:', e.message);
      throw new Error('Failed to fund testnet account.');
    }
  } else {
    // In production, the master account would need to fund the new account using createAccount operation.
    console.warn('⚠️ Production wallet funding not implemented. Ensure account is funded externally.');
  }

  // Establish a trustline to the USDC issuer
  console.log(`🔗 Establishing USDC trustline (issuer ${USDC_ISSUER_ADDRESS.slice(0,8)}...)...`);
  try {
    const account = await server.loadAccount(publicKey);
    const networkPassphrase = NETWORK === 'PUBLIC' ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;

    const transaction = new StellarSdk.TransactionBuilder(account, {
      fee: await server.fetchBaseFee(),
      networkPassphrase,
    })
    .addOperation(StellarSdk.Operation.changeTrust({ asset: usdcAsset }))
    .setTimeout(30)
    .build();

    transaction.sign(pair);
    await server.submitTransaction(transaction);
    console.log(`✅ Trustline established.`);

  } catch (error) {
    const codes = error.response?.data?.extras?.result_codes;
    console.error('❌ Trustline error:', JSON.stringify(codes) || error.message);
    throw new Error('Trustline establishment failed.');
  }

  return { publicKey, secretKey };
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resultCodes = (error) => error?.response?.data?.extras?.result_codes;

// ── One transaction at a time per sending wallet ────────────────────────
// Every Stellar transaction uses up its source account's next sequence
// number, so two sent at once from the same wallet collide and only one
// lands. This queues them within this process; a collision with another
// process is handled by the tx_bad_seq rebuild in submitTracked.
const accountQueues = new Map();
export const withAccountLock = (key, fn) => {
  const previous = accountQueues.get(key) || Promise.resolve();
  const run = previous.then(fn);
  const tail = run.catch(() => {});
  accountQueues.set(key, tail);
  tail.then(() => { if (accountQueues.get(key) === tail) accountQueues.delete(key); });
  return run;
};

// How far the ledger clock must pass a transaction's expiry before its absence
// counts as proof that it never landed.
const EXPIRY_MARGIN_MS = 10_000;

/**
 * What happened to a transaction we submitted:
 *  'success' | 'failed' (on the ledger), 'expired' (not there, and past its
 *  time bounds so it never can be), or 'unknown' (may still land).
 * Throws if Horizon can't be reached.
 */
export const lookupTransaction = async (hash, expiresAt) => {
  // Ledger time is read BEFORE the lookup: a 404 that follows a ledger closed
  // after the expiry is conclusive, the other order would not be.
  const latest = await server.ledgers().order('desc').limit(1).call();
  const ledgerTime = new Date(latest.records[0].closed_at).getTime();
  try {
    const tx = await server.transactions().transaction(hash).call();
    return tx.successful ? 'success' : 'failed';
  } catch (error) {
    if (error.response?.status !== 404) throw error;
    return ledgerTime > new Date(expiresAt).getTime() + EXPIRY_MARGIN_MS ? 'expired' : 'unknown';
  }
};

/**
 * Builds, signs and submits a one-operation transaction, returning its hash
 * once it is on the ledger.
 *
 * hooks.onPrepared({ hash, expiresAt }) is awaited before each new transaction
 * is sent, so the caller can record it; if it throws, nothing is sent.
 * hooks.isCancelled() stops the confirmation loop once the caller gave up.
 */
const submitTracked = async (keypair, operation, { onPrepared, isCancelled = () => false } = {}) => {
  const networkPassphrase = NETWORK === 'PUBLIC' ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;

  for (let attempt = 1; ; attempt++) {
    const account = await server.loadAccount(keypair.publicKey());
    const transaction = new StellarSdk.TransactionBuilder(account, {
      fee: await server.fetchBaseFee(),
      networkPassphrase,
    }).addOperation(operation).setTimeout(30).build();
    transaction.sign(keypair);

    const hash = Buffer.from(transaction.hash()).toString('hex');
    const expiresAt = new Date(Number(transaction.timeBounds.maxTime) * 1000);
    await onPrepared?.({ hash, expiresAt });

    let submitError;
    try {
      return (await server.submitTransaction(transaction)).hash;
    } catch (error) {
      const codes = resultCodes(error);
      // Rejected outright because the sequence number was already used: this
      // transaction can never land, so building a fresh one can't pay twice.
      if (codes?.transaction === 'tx_bad_seq' && attempt < 4) {
        await sleep(1500);
        continue;
      }
      if (codes) throw error;
      submitError = error;
    }

    // No verdict (timeout, dropped connection): it may have landed. Only ever
    // re-send this same signed transaction, which can't be applied twice, and
    // trust the ledger rather than the errors that re-sending returns.
    console.warn(`⚠️ No confirmation for Stellar tx ${hash} (${submitError.message}). Checking the ledger...`);
    while (!isCancelled() && Date.now() < expiresAt.getTime() + 2 * EXPIRY_MARGIN_MS) {
      await sleep(1500);
      const outcome = await lookupTransaction(hash, expiresAt).catch(() => 'unknown');
      if (outcome === 'success') return hash;
      if (outcome === 'failed') throw new Error('rejected on the ledger: tx_failed');
      if (outcome === 'expired') throw new Error('expired without landing: tx_too_late');
      if (!isCancelled() && Date.now() < expiresAt.getTime()) {
        const resent = await server.submitTransaction(transaction).catch(() => null);
        if (resent) return resent.hash;
      }
    }
    throw submitError;
  }
};

/**
 * Settles a payment by sending USDC from the master funding wallet to the merchant's public key.
 * @param {string} destinationPublicKey - The merchant's Stellar public key
 * @param {number} amount - The amount in USDC to send
 * @param {object} [hooks] - See submitTracked. Callers must hold the sending
 *   wallet's withAccountLock.
 */
// Stellar only accepts amounts with up to 7 decimal places.
const toStellarAmount = (n) => parseFloat(n).toFixed(7);

export const settleInflationShield = async (destinationPublicKey, amount, hooks) => {
  if (!MASTER_SECRET_KEY) throw new Error('PAYCHAIN_MASTER_SECRET_KEY is not set.');

  const stellarAmount = toStellarAmount(amount);
  if (parseFloat(stellarAmount) <= 0) throw new Error('Swap amount too small (rounds to 0 USDC).');

  const masterKeypair = StellarSdk.Keypair.fromSecret(MASTER_SECRET_KEY);

  try {
    console.log(`🚀 Sending ${stellarAmount} USDC (issuer ${USDC_ISSUER_ADDRESS.slice(0,8)}) → ${destinationPublicKey}`);
    const hash = await submitTracked(masterKeypair, StellarSdk.Operation.payment({
      destination: destinationPublicKey,
      asset: usdcAsset,
      amount: stellarAmount,
    }), hooks);

    console.log(`✅ Settlement hash: ${hash}`);
    return hash;

  } catch (error) {
    const codes = error.response?.data?.extras?.result_codes;
    console.error('❌ Settlement error — result_codes:', JSON.stringify(codes), '| message:', error.message);
    const hint = codes?.operations?.includes('op_no_trust')
      ? 'Merchant wallet has no USDC trustline for this issuer.'
      : codes?.operations?.includes('op_underfunded')
      ? 'Master wallet has insufficient USDC balance.'
      : codes?.operations?.includes('op_no_destination')
      ? 'Destination account does not exist on the network.'
      : null;
    throw new Error(hint || `Blockchain settlement failed (${JSON.stringify(codes) || error.message}).`);
  }
};

/**
 * Fetches the real-time USDC balance for a given public key. Throws if it
 * can't be read: "unknown" must never be mistaken for an empty wallet. An
 * account that doesn't exist on the network does hold 0.
 * @param {string} publicKey 
 * @returns {Promise<number>}
 */
export const getWalletBalance = async (publicKey) => {
  try {
    const account = await server.loadAccount(publicKey);
    const balance = account.balances.find(b => 
      b.asset_type === 'credit_alphanum4' && 
      b.asset_code === USDC_ASSET_CODE && 
      b.asset_issuer === USDC_ISSUER_ADDRESS
    );
    return balance ? parseFloat(balance.balance) : 0;
  } catch (error) {
    if (error.response?.status === 404) return 0;
    console.error(`⚠️ Failed to load balance for ${publicKey}:`, error.message);
    throw new Error('Could not read the Stellar wallet balance.');
  }
};

/**
 * Recent USDC payments received from outside PayChain (not from our own master
 * wallet), newest first, one row per transaction. Throws if Horizon can't be
 * reached.
 * @returns {Promise<Array<{ hash: string, from: string, amount: number, memo: string|null, createdAt: Date }>>}
 */
export const getIncomingUsdcPayments = async (publicKey, { limit = 50 } = {}) => {
  const master = MASTER_SECRET_KEY ? StellarSdk.Keypair.fromSecret(MASTER_SECRET_KEY).publicKey() : null;
  let records;
  try {
    ({ records } = await server.payments().forAccount(publicKey).join('transactions').order('desc').limit(limit).call());
  } catch (error) {
    if (error.response?.status === 404) return [];
    throw error;
  }
  const byHash = new Map();
  for (const op of records) {
    const isUsdc = op.asset_code === USDC_ASSET_CODE && op.asset_issuer === USDC_ISSUER_ADDRESS;
    const isPayment = ['payment', 'path_payment_strict_send', 'path_payment_strict_receive'].includes(op.type);
    if (!isPayment || !isUsdc || op.transaction_successful === false) continue;
    if (op.to !== publicKey || op.from === publicKey || op.from === master) continue;
    const seen = byHash.get(op.transaction_hash);
    if (seen) { seen.amount += parseFloat(op.amount); continue; }
    byHash.set(op.transaction_hash, {
      hash: op.transaction_hash, from: op.from, amount: parseFloat(op.amount),
      memo: op.transaction_attr?.memo ?? null, createdAt: new Date(op.created_at),
    });
  }
  return [...byHash.values()].map((p) => ({ ...p, amount: Math.round(p.amount * 1e7) / 1e7 }));
};

/** What a customer's Stellar wallet needs to know to pay in our USDC. */
export const usdcPaymentDetails = () => ({
  assetCode: USDC_ASSET_CODE,
  assetIssuer: USDC_ISSUER_ADDRESS,
  networkPassphrase: NETWORK === 'PUBLIC' ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET,
});

/**
 * Sweeps USDC from the merchant's wallet back to the Master wallet.
 * @param {string} encryptedSecretKey - The merchant's encrypted Stellar secret key
 * @param {number} amount - The amount in USDC to send
 */
export const swapUsdcToKesOnChain = async (encryptedSecretKey, amount, hooks) => {
  if (!MASTER_SECRET_KEY) throw new Error('PAYCHAIN_MASTER_SECRET_KEY is not set.');

  const stellarAmount = toStellarAmount(amount);
  if (parseFloat(stellarAmount) <= 0) throw new Error('Swap amount too small (rounds to 0 USDC).');

  const merchantSecretKey = decryptKey(encryptedSecretKey);
  if (!merchantSecretKey) throw new Error('Could not decrypt merchant secret key.');

  const merchantKeypair = StellarSdk.Keypair.fromSecret(merchantSecretKey);
  const masterKeypair   = StellarSdk.Keypair.fromSecret(MASTER_SECRET_KEY);

  try {
    console.log(`🚀 Sweeping ${stellarAmount} USDC from ${merchantKeypair.publicKey()} → master`);
    const hash = await submitTracked(merchantKeypair, StellarSdk.Operation.payment({
      destination: masterKeypair.publicKey(),
      asset: usdcAsset,
      amount: stellarAmount,
    }), hooks);

    console.log(`✅ USDC sweep hash: ${hash}`);
    return hash;

  } catch (error) {
    const codes = error.response?.data?.extras?.result_codes;
    console.error('❌ USDC sweep error — result_codes:', JSON.stringify(codes), '| message:', error.message);
    const hint = codes?.operations?.includes('op_underfunded')
      ? 'Merchant wallet has insufficient USDC to sweep.'
      : codes?.operations?.includes('op_no_trust')
      ? 'Merchant wallet has no USDC trustline for this issuer.'
      : null;
    throw new Error(hint || `Blockchain sweep failed (${JSON.stringify(codes) || error.message}).`);
  }
};
