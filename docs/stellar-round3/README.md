# Stellar round three: evidence

Everything here is on **Stellar testnet**. The ten businesses are invented test accounts, the customer payments were created by a script, and M-PESA payouts are simulated. No real money or customers are involved.

**Video:** [walkthrough](walkthrough.mp4) (4 min 27 s, with [subtitles](walkthrough.srt)).

## Deliverable 1: end-of-day batch settlement

| Asked for | Where |
|---|---|
| Many payments in one Stellar transaction | `backend/services/stellarBatchService.js`, `settleBatch` in `backend/utils/stellarHelper.js` |
| Automatic run at 23:59 Nairobi time | `runSettlementSweep`, checked every 30 seconds by `backend/server.js`. A server that was down at 23:59 catches up when it starts |
| Instant or end-of-day switch for merchants | Settlement Rule card, `apps/demo/src/components/stellar/SettlementRuleCard.jsx` |
| Screenshot of the switch | [settlement-schedule.jpg](screenshots/settlement-schedule.jpg) |
| Batch logs | [batch-logs.jpg](screenshots/batch-logs.jpg), [pilot-run-report.md](pilot-run-report.md), and the End-of-day batches table in the admin portal |

A batch holds one payment per merchant, up to 100. The merchant's KES is taken only when the batch is created. If the batch fails, the KES is returned and the payments are tried again. A wallet that cannot receive USDC is removed, so it does not hold up the others. [batch-test.log](batch-test.log) covers these cases with a real database and a simulated ledger.

## Deliverable 2: connection recovery

| Asked for | Where |
|---|---|
| Backup Horizon server, waits that grow between retries | `backend/utils/horizonClient.js`, set with `STELLAR_FALLBACK_HORIZON_URLS` |
| Fees that follow demand, and fee bumps | `suggestFee` and `submitTracked` in `backend/utils/stellarHelper.js` |
| Webhook health log | Connection Health card, `apps/demo/src/components/stellar/ConnectionHealth.jsx` |
| Health log screenshots | [connection-health.jpg](screenshots/connection-health.jpg), [connection-events.jpg](screenshots/connection-events.jpg) |
| Failover test run | [failover-test.log](failover-test.log) |

In the failover test, the main server's faults and the "fee too low" rejection are simulated. The payments, the backup server and the fee-bumped transaction are real testnet ones.

## Deliverable 3: pilot run and statements

| Asked for | Where |
|---|---|
| Ten merchants, 100+ testnet transactions | [pilot-run-report.md](pilot-run-report.md): 111 transactions, each linked |
| Filtered statements as CSV and PDF | [All merchants, CSV](statement-all-pilots.csv), [all merchants, PDF](statement-all-pilots.pdf), [one merchant, PDF](statement-one-merchant.pdf) |

## Good to know

- In the pilot run and the video, the end-of-day settlement was started by hand instead of waiting for 23:59.
- Payment fees show KES 0.00 because the current tariff charges nothing on these payments.
- The pilot ran on a local database with a test USDC issued for it.
- The new screens are in the demo app and admin portal. Only Stellar pilot accounts can use them.
- The code does not use Redis or a PostgreSQL replica. Waiting payments are kept in the existing MongoDB database.
- Stellar resets its test network from time to time. After a reset, these links stop working.

## Run it again

```
node backend/scripts/stellar-batch-test.js       # needs a local test database
node backend/scripts/stellar-failover-test.js    # needs the testnet master wallet
node backend/scripts/stellar-pilot-run.js --mode=live --out=docs/stellar-round3
```
