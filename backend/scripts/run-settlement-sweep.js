// Runs the end-of-day Stellar settlement by hand, for everything waiting right
// now. The server already does this by itself at 23:59 Nairobi time.
//
//   node backend/scripts/run-settlement-sweep.js          (shows what is waiting)
//   node backend/scripts/run-settlement-sweep.js --yes    (settles it)
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url).pathname });
const { default: mongoose } = await import('mongoose');
const { default: StellarLedgerEntry } = await import('../models/StellarLedgerEntry.js');
const { runSettlementSweep } = await import('../services/stellarBatchService.js');

await mongoose.connect(process.env.MONGO_URI);
const now = new Date();
const waiting = await StellarLedgerEntry.find({ status: 'queued', createdAt: { $lte: now } }).select('merchantId kesAmount').lean();
console.log(`${waiting.length} payments waiting for ${new Set(waiting.map((e) => String(e.merchantId))).size} merchants, KES ${waiting.reduce((t, e) => t + e.kesAmount, 0).toFixed(2)}.`);
if (process.argv.includes('--yes')) console.log(await runSettlementSweep({ now, cutoff: now, trigger: 'manual' }));
else console.log('Nothing was sent. Add --yes to settle it now.');
await mongoose.disconnect();
