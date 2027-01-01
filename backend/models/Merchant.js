import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { generateRandomMerchantCode } from '../utils/ncbaValidators.js';
import RetiredMerchantCode from './RetiredMerchantCode.js';
import { normalizeKraPin, isValidKraPin, KRA_PIN_FORMAT_HINT } from '../utils/kraPinValidator.js';
import { normalizeNationalId, isValidNationalId, NATIONAL_ID_FORMAT_HINT } from '../utils/nationalIdValidator.js';
import { broadcastMerchantEvent } from '../utils/merchantEventStream.js';
import { incrementMerchantsEverCreated } from './PlatformSettings.js';

const merchantSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Please add a name'],
  },
  // Self-serve signup captures the registrant's name as three parts
  // (First Name/Surname required, Other Names optional) and computes `name`
  // above from them (see merchantAuthController.js's registerMerchant) —
  // every existing reader of `name` keeps working unchanged. Admin/officer-
  // created merchants don't populate these (they only ever set `name`
  // directly), so all three stay optional/nullable rather than required.
  firstName: {
    type: String,
    trim: true,
    default: null,
  },
  surname: {
    type: String,
    trim: true,
    default: null,
  },
  otherNames: {
    type: String,
    trim: true,
    default: null,
  },
  email: {
    type: String,
    required: [true, 'Please add an email'],
    unique: true,
    // Linear-time shape check (mirrors utils/emailValidator.js's
    // EMAIL_SHAPE_REGEX) — the previous pattern here
    // (/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/) has ambiguous
    // nested quantifiers on both sides of the @ and catastrophically
    // backtracks (multi-second-to-effectively-infinite CPU spin, blocking
    // the whole Node event loop) on a plain, realistic email whose domain
    // ends in a segment longer than 3 characters after the last dot (e.g.
    // anything@company.internal) — confirmed live, 2026-09-04. This was a
    // single-request DoS reachable from the public, unauthenticated
    // POST /api/auth/merchant/register endpoint.
    match: [
      /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/,
      'Please add a valid email',
    ],
  },
  phone: {
    type: String,
    required: [true, 'Please add a phone number'],
  },
  businessName: {
    type: String,
    required: [true, 'Please add a business name'],
  },
  // National ID number of the individual registering the account (the
  // `name` field above) — not the same thing as a kybDocuments national_id
  // *photo*, which proves a document exists but never captures the number
  // on it. Unique so a duplicate-identity self-signup is rejected outright
  // at registration, rather than only being caught after the fact by
  // documentReuseDetection.js's photo-hash comparison. Required for new
  // (web) signups only — see registerMerchant's own doc comment on the
  // legacy mobile request shape this isn't enforced against yet.
  // No `default: null` on purpose: a sparse unique index still indexes an
  // explicit null, so the second merchant created without a national ID (e.g.
  // through the admin "create merchant" form, which never sets one) was
  // rejected as a duplicate. Left unset it is simply absent and skipped.
  nationalId: {
    type: String,
    unique: true,
    sparse: true,
    set: (v) => normalizeNationalId(v),
    validate: {
      validator: function (v) {
        if (!v) return true;
        if (typeof this.isModified === 'function' && !this.isModified('nationalId')) return true;
        return isValidNationalId(v);
      },
      message: `Invalid National ID number. ${NATIONAL_ID_FORMAT_HINT}`,
    },
  },
  // Uniqueness is enforced by the partial index declared below the schema,
  // not by `unique + sparse`: sparse still indexes an explicit null, so every
  // merchant without a business number collided on null and the unique index
  // could never be built in production (E11000 on boot).
  businessNumber: {
    type: String,
    default: null,
  },
  // Uniqueness comes from the partial index declared below the schema (same
  // reason as businessNumber: sparse still indexes an explicit null, so the
  // old unique+sparse index could never be built in production).
  kraPin: {
    type: String,
    default: null,
    set: (v) => normalizeKraPin(v),
    // Only enforced when kraPin is actually being set/changed — every
    // controller path that writes this field already normalizes+validates
    // before assignment (see utils/kraPinValidator.js), this is
    // defense-in-depth for anywhere that isn't. Skipping unmodified values
    // means a merchant record saved before this validator existed, with a
    // PIN in an old/nonstandard shape, never fails validation just because
    // some *other* field on it changed.
    validate: {
      validator: function (v) {
        if (!v) return true;
        // `this` is the document on a normal save/create; on a
        // findOneAndUpdate with runValidators it's the query instead
        // (no isModified) — a value present in an update payload is by
        // definition the one being set, so validate it unconditionally
        // in that case rather than assuming `this.isModified` exists.
        if (typeof this.isModified === 'function' && !this.isModified('kraPin')) return true;
        return isValidKraPin(v);
      },
      message: `Invalid KRA PIN format. ${KRA_PIN_FORMAT_HINT}`,
    },
  },
  isKRAVerified: {
    type: Boolean,
    default: false,
  },
  // Distinct from isKRAVerified above (which just means "the PIN's format
  // passed validation" and auto-sets the moment a merchant types a
  // well-formed one). This is an actual admin confirming the KRA PIN is
  // real — set only via the admin panel, never automatically. Also
  // distinct from kybChecklist.kraPinVerified below, which only exists on
  // officer-submitted applications and gates that specific application's
  // approval (controllers/officerController.js) — this field instead
  // covers any merchant, including self-signup/admin-created/waitlist-
  // converted ones that never go through that checklist at all.
  kraAdminVerified: {
    type: Boolean,
    default: false,
  },
  kraAdminVerifiedAt: {
    type: Date,
    default: null,
  },
  kraAdminVerifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  // Same idea for the Business/License Number — no automatic equivalent
  // exists for this field, so this is purely admin-set.
  businessNumberAdminVerified: {
    type: Boolean,
    default: false,
  },
  businessNumberAdminVerifiedAt: {
    type: Date,
    default: null,
  },
  businessNumberAdminVerifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  // One-time feature walkthrough shown on a new merchant's first dashboard
  // login, never again after. Defaults to false for every merchant Mongoose
  // hydrates (including ones that predate this field) — scripts/backfill-
  // onboarding-walkthrough-seen.js must be run once after this ships so
  // existing merchants are marked as already seen and don't get surprised
  // with a tour on their next login; only genuinely new signups should see
  // it starting from a true false default.
  hasSeenOnboardingWalkthrough: {
    type: Boolean,
    default: false,
  },
  // Same one-time-tour pattern, scoped to the My Accounts page (Generate QR
  // + Download Sticker) instead of the whole dashboard. Also needs a
  // backfill (see scripts/backfill-onboarding-walkthrough-seen.js) so
  // existing merchants aren't shown it retroactively.
  hasSeenAccountsWalkthrough: {
    type: Boolean,
    default: false,
  },
  // Same one-time-tour pattern, scoped to the Security section of Profile
  // (Enable Biometrics, Change Password, Change PIN). Also needs a backfill
  // (see scripts/backfill-onboarding-walkthrough-seen.js) so existing
  // merchants aren't shown it retroactively.
  hasSeenSecurityWalkthrough: {
    type: Boolean,
    default: false,
  },
  // Same pattern, scoped to the Profile/Identity section (name, phone,
  // KRA PIN, Business Number, Update Global Profile) — on web this section
  // shares a page with Security above, so the frontend sequences the two
  // (Profile tour first, Security tour only once Profile's is done) rather
  // than popping both at once.
  hasSeenProfileWalkthrough: {
    type: Boolean,
    default: false,
  },
  // Same pattern, scoped to the Transactions page's statement export flow.
  hasSeenTransactionsWalkthrough: {
    type: Boolean,
    default: false,
  },
  password: {
    type: String,
    // Optional at create time so admin-onboarded merchants can be created
    // without a password and complete it via the setup-password link.
    required: false,
    minlength: 8,
    select: false,
  },
  // Setup / reset token (sha256 hex of the raw token sent by email).
  passwordResetToken: {
    type: String,
    select: false,
    default: null,
  },
  passwordResetExpires: {
    type: Date,
    select: false,
    default: null,
  },
  invitedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  certificateUrl: {
    type: String,
    // Enforced as mandatory in registerMerchant's controller logic (with a
    // tailored error message), not here — this field stays optional at the
    // schema level because other Merchant.create() call sites (officer
    // invite, waitlist conversion, admin-created accounts) legitimately
    // create merchants without a self-serve upload, via their own KYB flow.
    required: [false, 'Certificate URL is not mandatory yet'],
  },
  // What certificateUrl actually is — set by self-serve signup only (see
  // registerMerchant). Null for merchants created any other way.
  certificateDocumentType: {
    type: String,
    enum: ['certificate_of_registration', 'business_permit', 'license', 'other'],
    default: null,
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  status: {
    type: String,
    enum: ['active', 'locked'],
    default: 'active',
    index: true,
  },
  lockedAt: {
    type: Date,
    default: null,
  },
  lockedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  // Manually pin-dropped by an admin on the Merchants Map view (no
  // geocoding — merchants don't have any address/town field to derive this
  // from). Absent entirely for merchants nobody has placed yet, which is
  // how the map endpoint knows to skip them rather than plotting a bogus
  // default location.
  mapLocation: {
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    label: { type: String, default: '', trim: true },
    setAt: { type: Date, default: null },
    setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  // Suspicious-activity flag. Manual, set by an admin with a written reason.
  // Reversible — `unflag` clears all four fields. Separate from `status`
  // (locked) because flagging is a label/review-marker, not access denial.
  flagged: {
    type: Boolean,
    default: false,
    index: true,
  },
  flagReason: {
    type: String,
    default: null,
  },
  flaggedAt: {
    type: Date,
    default: null,
  },
  flaggedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  // PayChain's 8-digit half of the NCBA Virtual Account number — NCBA
  // concatenates its own 4-digit institution prefix with this to form the
  // full 12-digit virtual account merchants receive M-Pesa/EFT/PesaLink
  // funds on (e.g. prefix "9868" + this "00000001" -> "986800000001").
  // Zero-padded, exactly 8 digits, auto-assigned on merchant creation (see
  // the pre-save hook below) — this is how inbound NCBA reconciliation
  // pushes are matched back to a merchant. See utils/ncbaValidators.js.
  ncbaMerchantCode: {
    type: String,
    default: null,
    unique: true,
    sparse: true,
  },
  // Deprecated — used to cache NCBA's own Dynamic QR image (a link to
  // NCBA's c2bportal.ncbagroup.com checkout, not a native M-PESA prompt).
  // Replaced by checkoutQrCodeDataUri below; left in place (unread) rather
  // than migrated, since any old value here is now simply stale, not
  // reused for anything.
  ncbaAccountQrCodeDataUri: {
    type: String,
    default: null,
  },
  // Cached, PayChain-branded QR (PayChain logo composited in the center)
  // encoding a link to this merchant's own /pay/account/:code checkout page
  // — same open-amount "Scan to Pay" QR (Wallet / My Accounts), but hosted
  // and controlled entirely by PayChain rather than depending on NCBA's own
  // QR product. Content is fixed once ncbaMerchantCode is assigned, so it's
  // generated once and cached here (see mpesaController.js#generateAccountQr)
  // rather than re-rendered on every page/modal load.
  checkoutQrCodeDataUri: {
    type: String,
    default: null,
  },
  settlementMobile: {
    type: String,
    default: null,
  },
  // Deprecated — bulk pay used to be guarded by its own separate PIN.
  // Nothing writes or checks this field anymore; every money-movement flow
  // (including bulk-pay authorization) now shares the single `appPin`
  // below, same as an M-Pesa or bank card PIN confirms every transaction.
  // Kept only so any legacy hash already on a document isn't silently
  // dropped by a schema change.
  bulkPayPin: {
    type: String,
    select: false,
    default: null,
  },
  appPin: {
    type: String,
    select: false,
    default: null,
  },
  // Account-level PIN brute-force lockout — IP rate limiting alone is
  // bypassable via botnets/proxies and doesn't protect a single targeted
  // account. See utils/pinLockout.js for the read/write helpers; every PIN
  // check in the app (payment PIN, bulk-pay PIN) goes through it.
  failedPinAttempts: {
    type: Number,
    select: false,
    default: 0,
  },
  pinLockedUntil: {
    type: Date,
    select: false,
    default: null,
  },
  // Same account-level lockout as the PIN fields above, but for OTP
  // brute-forcing — per-IP rate limiting alone doesn't stop a distributed
  // attacker from spreading guesses across many IPs against one account.
  // See utils/otpLockout.js.
  failedOtpAttempts: {
    type: Number,
    select: false,
    default: 0,
  },
  otpLockedUntil: {
    type: Date,
    select: false,
    default: null,
  },
  // Separate PIN for the Developer API's unattended payout endpoint — never
  // the same value as appPin. appPin is meant for lockout-protected,
  // human-paced mobile entry; reusing it here would mean that same secret
  // also lives in a third party's server config. Deliberately its own
  // field, own hash, own lockout counters (see utils/apiPayoutPinLockout.js
  // — pinLockout.js is hardcoded to appPin's field names and can't be
  // reused as-is for a second PIN).
  apiPayoutPin: {
    type: String,
    select: false,
    default: null,
  },
  apiPayoutEnabled: {
    type: Boolean,
    default: false,
  },
  apiPayoutCaps: {
    perTransactionKes: { type: Number, default: 0 },
    dailyKes: { type: Number, default: 0 },
  },
  failedApiPayoutPinAttempts: {
    type: Number,
    select: false,
    default: 0,
  },
  apiPayoutPinLockedUntil: {
    type: Date,
    select: false,
    default: null,
  },
  // Verifies a Developer account's claim to control this merchant when
  // linking (see developerMerchantLinkController.js). Deliberately separate
  // from the login otp/otpExpires fields above — sharing them would let a
  // link-merchant request racing a merchant's own in-flight login silently
  // overwrite each other's pending code.
  developerLinkOtp: {
    type: String,
    select: false,
    default: null,
  },
  developerLinkOtpExpires: {
    type: Date,
    select: false,
    default: null,
  },
  // Step-up confirmation for a large payout attempted from a device
  // MerchantLoginDevice hasn't seen for long (see utils/payoutStepUpGuard.js).
  // Deliberately separate from the login otp/otpExpires fields above and from
  // developerLinkOtp — same reasoning as that field's own comment: a payout
  // step-up racing a concurrent login/reset OTP for the same merchant must
  // not silently overwrite either one's pending code. payoutStepUpAttempts
  // is scoped to this flow only too, so it can't be tripped by unrelated
  // login-OTP mistakes and vice versa.
  payoutStepUpOtp: {
    type: String,
    select: false,
    default: null,
  },
  payoutStepUpOtpExpires: {
    type: Date,
    select: false,
    default: null,
  },
  payoutStepUpAttempts: {
    type: Number,
    select: false,
    default: 0,
  },
  // "Forgot PIN" recovery code (merchantAuthController.js#sendPinResetOtp /
  // resetPinWithOtp). Separate from the login otp/otpExpires fields for the
  // same reason as developerLinkOtp/payoutStepUpOtp above. Stored as a
  // sha256 hash, never the raw code.
  pinResetOtpHash: {
    type: String,
    select: false,
    default: null,
  },
  pinResetOtpExpires: {
    type: Date,
    select: false,
    default: null,
  },
  // Payouts paused until this time after a credential recovery (password
  // reset, PIN reset by code, admin contact change) — see utils/payoutHold.js.
  payoutHoldUntil: {
    type: Date,
    default: null,
  },
  payoutHoldReason: {
    type: String,
    default: null,
  },
  registrationSource: {
    type: String,
    enum: ['web', 'mobile'],
    default: 'web',
  },
  // Set only by adminController.js's createMerchant when an admin explicitly
  // marks a merchant as a demo/evidence account (Stellar grant deliverable
  // pipeline) — never by self-serve signup. Two things key off this: (1) a
  // Stellar testnet wallet is auto-provisioned at creation instead of the
  // normal opt-in activate-wallet flow, and (2) the M-Pesa confirmationURL
  // webhook auto-converts every incoming payment to on-chain USDC regardless
  // of the global AUTO_INFLATION_SHIELD_ENABLED flag (see mpesaController.js)
  // — real merchants are completely unaffected either way.
  isDemoMerchant: {
    type: Boolean,
    default: false,
  },
  // The one account app-store reviewers log into (matched at login time
  // against APP_REVIEW_BYPASS_EMAIL — see merchantAuthController.js) is
  // seeded with realistic-looking demo balance/transactions so a reviewer
  // sees a working app. That data is exactly as fake as isDemoMerchant's,
  // so every real-money admin total (Pool Reconciliation, merchant balance
  // lists, revenue KPIs, bookkeeping P&L) must exclude it the same way —
  // see utils/demoMerchantExclusion.js.
  isAppReviewAccount: {
    type: Boolean,
    default: false,
  },
  // Auto-set by utils/outboundVelocityGuard.js the instant a merchant
  // attempts a 3rd ad-hoc outbound transfer (bank payout, M-Pesa, bill pay
  // — NOT Bulk Pay, a different already-controlled pattern) within 5
  // minutes — the signature of an account being rapidly drained after a
  // takeover. Deliberately narrower than `status: 'locked'`: login,
  // balance/history viewing, and everything else stays unaffected, only
  // money actually leaving the account is blocked, so a false positive
  // doesn't strand a real merchant out of their own account. Self-clears
  // 15 minutes after outboundLockedAt (see outboundVelocityGuard.js) — no
  // admin action required, though the OTP-gated 'unlock_outbound' admin
  // action (adminController.js) can still clear it early.
  outboundLocked: {
    type: Boolean,
    default: false,
  },
  outboundLockedAt: {
    type: Date,
    default: null,
  },
  outboundLockReason: {
    type: String,
    default: null,
  },
  // Admin "Block incoming payments" (OTP-gated 'lock_inbound' /
  // 'unlock_inbound' in adminController.js). The opposite of outboundLocked:
  // the merchant can still sign in and use the app, but no one can pay them.
  // No new STK prompt, QR, payment link, checkout or API collect is created,
  // and direct paybill deposits aren't credited (they're parked for admin
  // review instead). The full lock (status 'locked') blocks payments too.
  // See utils/merchantPaymentAcceptance.js.
  inboundLocked: {
    type: Boolean,
    default: false,
  },
  inboundLockedAt: {
    type: Date,
    default: null,
  },
  inboundLockedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  // Shown to the merchant in-app and in the SMS/email notice. Completes the
  // sentence "...temporarily paused due to ___".
  inboundLockReason: {
    type: String,
    default: null,
  },
  // Set when a block also disabled the account: the merchant keeps sign-in,
  // history and withdrawals, but its payment links, checkout pages and API
  // keys are off too. See services/merchantDisableService.js.
  accountDisabledAt: {
    type: Date,
    default: null,
  },
  accountDisabledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  // ── Onboarding-Officer KYC pipeline (unset for self-serve merchants) ──
  // kybStatus has NO default — it must stay genuinely absent on every
  // merchant created by self-serve signup or the admin direct-onboard flow,
  // so `Merchant.find({ kybStatus: { $exists: true } })` scopes the officer
  // queue to officer-originated applications only, permanently, with no
  // migration/backfill needed for pre-existing merchants.
  businessType: {
    type: String,
    default: null,
    trim: true,
  },
  // Collected at self-serve signup (Login.jsx/Login.tsx's business-details
  // step) — previously gathered client-side and silently discarded, never
  // sent to or accepted by this endpoint. Free-text like businessType
  // above (not an enum) so it stays valid regardless of which list the
  // frontend currently offers; registerMerchant still validates against
  // the canonical option set before persisting.
  county: {
    type: String,
    default: null,
    trim: true,
  },
  businessArea: {
    type: String,
    default: null,
    trim: true,
  },
  // Ward within businessArea (constituency) — optional, finer-grained than
  // county/businessArea. Free-text like businessArea above (validated
  // against KENYA_COUNTY_WARDS by registerMerchant before persisting, not
  // enforced at the schema level), so it stays valid regardless of which
  // list the frontend currently offers.
  ward: {
    type: String,
    default: null,
    trim: true,
  },
  // Street/estate/landmark — free text, sourced from the signup form's
  // optional live place search (see merchantAuthController.js's
  // searchSignupPlaces) or typed directly. Unlike county/businessArea/ward,
  // there's no fixed list a street name could be validated against, so
  // whatever the merchant picks or types is stored as-is.
  street: {
    type: String,
    default: null,
    trim: true,
  },
  employeeCount: {
    type: String,
    default: null,
    trim: true,
  },
  isEcommerce: {
    type: Boolean,
    default: null,
  },
  // Consent record for the Privacy Policy / Terms of Service checkbox on
  // signup — a real compliance requirement, not just a client-side submit
  // gate. registerMerchant rejects signup outright when this isn't true.
  agreedToTerms: {
    type: Boolean,
    default: false,
  },
  agreedToTermsAt: {
    type: Date,
    default: null,
  },
  kybStatus: {
    type: String,
    enum: ['pending', 'requires_revision', 'approved', 'rejected'],
  },
  kybDocuments: {
    type: [{
      // national_id_front/national_id_back: the two-photo alternative to a
      // single national_id entry, stored as two separate array entries
      // when captured via the front/back camera flow — see
      // kybRequirements.js's ALL_KYB_DOC_TYPES doc comment.
      type: { type: String, enum: ['business_registration', 'kra_pin', 'national_id', 'national_id_front', 'national_id_back', 'address_proof', 'business_permit_or_license'], required: true },
      url: { type: String, required: true },
      uploadedAt: { type: Date, default: Date.now },
      status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
      note: { type: String, default: null },
      // sha256 of the uploaded file's raw bytes — lets
      // utils/documentReuseDetection.js catch the same ID photo/CR12 scan
      // being reused across two different merchant accounts (a strong
      // signal of a fraud ring reusing one stolen identity), which nothing
      // previously checked for at all. Indexed, not unique — a genuine
      // re-upload of one's own document (e.g. after a rejection) must
      // still be allowed; only a match against a DIFFERENT merchant is
      // the actual signal.
      contentHash: { type: String, default: null, index: true },
      // Set by services/kycDocumentRetentionService.js once the underlying
      // Cloudinary file has been deleted under the 90-day rejected-
      // application retention policy. `url` is left as the sentinel string
      // 'purged' rather than cleared (kept `required: true` above, and a
      // dead placeholder is a clearer signal than an empty string) —
      // status/note/contentHash and the rejection itself all stay intact
      // for the fraud-dedup check and the audit trail; only the file goes.
      purgedAt: { type: Date, default: null },
    }],
    default: [],
  },
  // Optional evidence an onboarding officer photographs on-site (e.g. the
  // shopfront) as due-diligence proof the business physically exists.
  // Unlike kybDocuments these aren't a required checklist item and carry no
  // approve/reject workflow — they're supplementary, admin-reviewed only.
  businessPhotos: {
    type: [{
      url: { type: String, required: true },
      uploadedAt: { type: Date, default: Date.now },
    }],
    default: [],
  },
  kybChecklist: {
    legalNameMatch: { type: Boolean, default: false },
    ubosIdentified: { type: Boolean, default: false },
    kraPinVerified: { type: Boolean, default: false },
    tillVerified: { type: Boolean, default: false },
    businessTypeCompliant: { type: Boolean, default: false },
  },
  riskTier: {
    type: String,
    enum: ['low', 'medium', 'high'],
  },
  onboardingOfficerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  claimedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  claimedAt: {
    type: Date,
    default: null,
  },
  kybNotes: {
    type: [{
      authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
      authorName: { type: String, default: null },
      note: { type: String, required: true },
      createdAt: { type: Date, default: Date.now },
    }],
    default: [],
  },
  // Set when an officer approved this merchant on site, at the visit, instead
  // of the application waiting for an admin (see services/fieldApprovalService.js).
  // reviewStatus is the admin's after-the-fact check: 'pending_review' until
  // an admin confirms it or freezes the account. Stays null (approvedAt null)
  // for every merchant who was not approved on site.
  fieldApproval: {
    approvedAt: { type: Date, default: null },
    officerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    riskTier: { type: String, enum: ['low', 'medium', 'high', null], default: null },
    reviewStatus: { type: String, enum: ['pending_review', 'confirmed', 'frozen', null], default: null },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    reviewNote: { type: String, default: null, maxlength: 500 },
    detailsSmsAt: { type: Date, default: null },
    detailsSmsCount: { type: Number, default: 0 },
  },
  // Emails a reviewer sent to the applicant from the KYC screen (see
  // officerController.js#messageApplicant) — kept as a record of what was
  // asked of them. Unlike kybNotes these ARE seen by the applicant.
  kybMessages: {
    type: [{
      authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
      authorName: { type: String, default: null },
      authorEmail: { type: String, default: null },
      subject: { type: String, required: true },
      message: { type: String, required: true },
      sentAt: { type: Date, default: Date.now },
    }],
    default: [],
  },
  submittedAt: {
    type: Date,
    default: null,
  },
  reviewedAt: {
    type: Date,
    default: null,
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null,
  },
  resubmissionCount: {
    type: Number,
    default: 0,
  },
  // Set once services/kycDocumentRetentionService.js has purged this
  // rejected application's Cloudinary files (see kybDocuments.purgedAt
  // above and certificateUrl below) — lets the sweep's query skip
  // merchants it's already processed instead of rescanning every rejected
  // application on every run. Purely a sweep bookmark, never shown in the
  // UI; select: false keeps it out of default merchant responses.
  kybDocumentsPurgedAt: {
    type: Date,
    default: null,
    select: false,
  },
  // Public resubmission link token (sha256 hex at rest) — same shape as
  // passwordResetToken above. Lets an applicant fix flagged KYC documents
  // without officer involvement or re-entering everything from scratch.
  kybResubmitToken: {
    type: String,
    select: false,
    default: null,
  },
  kybResubmitTokenExpires: {
    type: Date,
    select: false,
    default: null,
  },
  // Authoritative for "has at least one real WebAuthn passkey registered
  // on the web dashboard" — written ONLY by webauthnController.js (true on
  // first passkey registration, false when the last one is deleted). Never
  // write this from the mobile app's local Face/Touch ID toggle below —
  // that's a completely different, device-local feature (no WebAuthn
  // credential involved at all) and the two were previously sharing this
  // one flag, which let a mobile-only merchant show as "biometrics
  // enabled" on web with zero actual passkeys — the web onboarding prompt
  // would then silently never offer to set one up, and biometric web login
  // would have nothing to authenticate against.
  biometricsEnabled: {
    type: Boolean,
    default: false,
  },
  // Mobile app's own Face ID/Touch ID *device unlock* toggle (via
  // expo-local-authentication) — gates re-entering the already-authenticated
  // app locally, not a login credential. Deliberately separate from
  // biometricsEnabled above; see that field's comment for why they were
  // merged before and why that was wrong.
  mobileBiometricUnlockEnabled: {
    type: Boolean,
    default: false,
  },
  // Set once, the first time apps/merchant-dashboard's `appinstalled` event
  // fires (src/hooks/useInstallPrompt.js) — i.e. the merchant actually
  // added the web app (PWA) to their home screen, not just visited it in a
  // browser. Never cleared back to null once set (an uninstall doesn't
  // reliably fire any browser event PayChain could listen for), so this is
  // "installed at least once," not "currently installed." Distinct from
  // apps/mobile-app, the separate native app — this only tracks the PWA.
  pwaInstalledAt: {
    type: Date,
    default: null,
  },
  // Set when the merchant uses the unsubscribe link in a PayChain newsletter
  // (see controllers/newsletterController.js#unsubscribeConfirm). Excludes
  // them from newsletters and automated marketing-style emails only —
  // transactional mail (payment confirmations, security alerts, password
  // resets) is never affected.
  newsletterOptOut: {
    type: Boolean,
    default: false,
  },
  newsletterOptOutAt: {
    type: Date,
    default: null,
  },
  // Last time an admin used the "Resend Install Link" action (Merchants
  // page) to nudge a merchant who hasn't installed the PWA yet.
  pwaInstallReminderSentAt: {
    type: Date,
    default: null,
  },
  settlementBankName: {
    type: String,
    default: null,
  },
  settlementBankAccount: {
    type: String,
    default: null,
  },
  // NCBA bank clearing code (see config/kenyanBankCodes.js) for
  // settlementBankAccount — required to route a merchant's own bank
  // withdrawal through NCBA PesaLink/RTGS.
  settlementBankCode: {
    type: String,
    default: null,
  },
  kesBalance: {
    type: Number,
    default: 0,
  },
  // Grandfathering (Brandon, 2026-09-03, revised same day): null for every
  // merchant by default, meaning "track the live Transaction Tariffs sheet,
  // exactly like always" — that stays true forever for any merchant created
  // from now on, however many times an admin edits tariffs later. The ONLY
  // merchants that ever get this populated are the ones that already
  // existed before this feature shipped — migrations/backfillMerchantTariffLocks.js
  // runs exactly once, ever (guarded by
  // PlatformSettings.merchantTariffBackfillCompletedAt, not by this field
  // being null — see that file), and freezes that one cohort to the rates
  // they were already on. When set, every fee calculation for this merchant
  // reads THIS snapshot instead of the live global cache — see
  // services/tariffCardCache.js#withMerchantTariffLock.
  tariffLock: {
    type: mongoose.Schema.Types.Mixed,
    default: null,
  },
  tariffLockedAt: {
    type: Date,
    default: null,
  },
  features: {
    // Both default to off as of 2026-08-11 — every new merchant signs up
    // without Digital Wallet or Inflation Shield visible at all, until an
    // admin explicitly turns it on for that merchant (Merchants.jsx's
    // "Feature Access" panel → PATCH /api/admin/merchants/:id/features).
    // Same pattern cashAdvanceForm already used below.
    digitalWallet: {
      type: Boolean,
      default: false
    },
    inflationShield: {
      type: Boolean,
      default: false
    },
    // Defaults to off — Cash Advance is a credit product that likely falls
    // under CBK's Digital Credit Providers Regulations, 2022, and licensing
    // status hasn't been confirmed. Re-enable per-merchant (or flip this
    // default back) once that's resolved, not before.
    cashAdvanceForm: {
      type: Boolean,
      default: false
    }
  },
  stellarPublicKey: {
    type: String,
    unique: true,
    sparse: true,
  },
  stellarEncryptedSecretKey: {
    type: String,
    select: false,
  },
  usdcBalance: {
    type: Number,
    default: 0,
  },
  // Stellar pilot merchants only (isDemoMerchant): how each incoming M-Pesa
  // payment is routed. stellarSharePercent of the net credit is auto-converted
  // to testnet USDC in the merchant's Stellar wallet; the rest stays liquid in
  // KES. Ignored for everyone else. See services/stellarSettlementService.js.
  settlementRule: {
    enabled: { type: Boolean, default: false },
    stellarSharePercent: { type: Number, default: 0, min: 0, max: 100 },
    // instant: each payment on its own. daily: one batch at 23:59 Nairobi time.
    schedule: { type: String, enum: ['instant', 'daily'], default: 'instant' },
  },
  // WebAuthn Passkeys — each device gets its own entry.
  // credentialID is base64url, publicKey is base64.
  // `select: false` keeps passkey data out of every normal query.
  passkeys: {
    type: [{
      credentialID: { type: String, required: true },
      publicKey:    { type: String, required: true },
      counter:      { type: Number, required: true, default: 0 },
      deviceType:   { type: String, default: 'singleDevice' },
      backedUp:     { type: Boolean, default: false },
      transports:   [String],
      userAgent:    { type: String, default: null },
      platform:     { type: String, default: null },
      // Merchant-assigned name (e.g. "My iPhone", "Work Laptop") — falls
      // back to the auto-derived userAgent/platform label on the frontend
      // when unset, but a real name survives a browser/OS update changing
      // the user-agent string, which the auto label doesn't.
      label:        { type: String, default: null, trim: true, maxlength: 60 },
      createdAt:    { type: Date, default: Date.now },
      lastUsed:     { type: Date, default: null },
    }],
    select: false,
    default: [],
  },
  // Temporary WebAuthn challenge stored server-side between options and
  // verify calls. currentChallengeAt lets verify calls reject a stale
  // challenge (e.g. a browser tab left open mid-flow) instead of trusting
  // one indefinitely — defense-in-depth on top of the challenge itself
  // already being single-use (cleared right after a successful verify).
  currentChallenge: {
    type: String,
    select: false,
    default: null,
  },
  currentChallengeAt: {
    type: Date,
    select: false,
    default: null,
  },
  // Identity-recovery security questions. Answers are bcrypt-hashed and
  // never returned to the client — only the question text is exposed.
  securityQuestions: {
    type: [{
      question:   { type: String, required: true },
      answerHash: { type: String, required: true },
    }],
    select: false,
    default: [],
  },
  // select: false — a live OTP is a bearer credential for login/password-reset.
  // Previously selectable by default, which meant ANY endpoint that returned
  // a full Merchant document without an explicit field allowlist (e.g. the
  // officer KYB application-detail view) leaked the merchant's current
  // pending OTP verbatim, letting anyone who could read that response
  // complete the merchant's login or password reset. Every call site that
  // legitimately needs these now explicitly `.select('+otp +otpExpires')`.
  otp: {
    type: String,
    select: false,
    default: null,
  },
  otpExpires: {
    type: Date,
    select: false,
    default: null,
  },
  // Which channel the currently-pending `otp` was dispatched through — set
  // whenever a fresh OTP is minted (login/resend) so "resend" can repeat the
  // same channel the merchant originally received without the client having
  // to track/re-send that context itself. Not itself a secret, but kept
  // alongside otp/otpExpires since it's meaningless without them.
  otpChannel: {
    type: String,
    enum: ['email', 'sms'],
    select: false,
    default: 'email',
  },
  lastLogin: {
    type: Date,
    default: null,
  },
  loginCount: {
    type: Number,
    default: 0,
  },
  // Bumped whenever "Sign Out All Devices" runs. Embedded in every issued JWT
  // (see generateToken) — a token whose tokenVersion doesn't match this value
  // is treated as revoked, even though JWTs are otherwise stateless.
  tokenVersion: {
    type: Number,
    default: 0,
  },
  // One-shot markers for the dormancy email reminders (see
  // services/dormancyReminderService.js) — set when a notice goes out,
  // cleared automatically the next time the merchant is active again, so a
  // merchant who goes dormant more than once gets reminded every time, not
  // just the first.
  dormancyReminderSentAt: {
    type: Date,
    default: null,
  },
  dormancyFinalWarningSentAt: {
    type: Date,
    default: null,
  },
  // Cooldown marker for the MANUAL Dormant Accounts admin feature (see
  // controllers/dormantAccountsController.js) — separate from the two
  // automated fields above. Claimed atomically (findOneAndUpdate against
  // this field) immediately before a reminder actually goes out, so a
  // double-click on "Confirm & Send" or two overlapping requests can never
  // both win the race and message the same merchant twice.
  dormantManualReminderSentAt: {
    type: Date,
    default: null,
  },
}, {
  timestamps: true
});

// Encrypt password using bcrypt
merchantSchema.pre('save', async function() {
  if (!this.isModified('password')) {
    return;
  }

  // 12 rounds = OWASP 2024 recommendation. Existing rounds=10 hashes still
  // verify correctly via bcrypt.compare (rounds are embedded in the hash).
  // Trimmed for the same reason matchPassword below trims the candidate —
  // copying a password out of an email often drags along a trailing
  // space/newline invisibly, which typing the same password never does.
  // Hashing and comparing on the same trimmed string keeps both paths
  // consistent regardless of which one was used when the password was set.
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(String(this.password).trim(), salt);
});

// Auto-assign an NCBA merchant code to every new merchant. Random rather
// than sequential (see generateRandomMerchantCode) so codes don't read as
// "00000001, 00000002, ..." to a customer paying by hand. Checked against
// the DB before assigning — the unique index on ncbaMerchantCode is the
// final backstop if two signups ever raced on the same random value.
merchantSchema.pre('save', async function() {
  if (!this.isNew || this.ncbaMerchantCode) {
    return;
  }

  const MAX_ATTEMPTS = 10;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = generateRandomMerchantCode();
    const [exists, retired] = await Promise.all([
      this.constructor.exists({ ncbaMerchantCode: candidate }),
      RetiredMerchantCode.exists({ type: 'ncbaMerchantCode', code: candidate }),
    ]);
    if (!exists && !retired) {
      this.ncbaMerchantCode = candidate;
      return;
    }
  }
  throw new Error('Failed to generate a unique NCBA merchant code after multiple attempts');
});

// Match user entered password to hashed password in database.
// Trimmed — a password pasted from an email/password-manager can carry an
// invisible trailing space or newline that typing the same password never
// produces, which otherwise fails bcrypt.compare even though it "looks"
// identical to the user.
// Unique only when a real (non-empty string) business number is present.
merchantSchema.index(
  { businessNumber: 1 },
  { unique: true, partialFilterExpression: { businessNumber: { $type: 'string', $gt: '' } } }
);

// Same for the KRA PIN.
merchantSchema.index(
  { kraPin: 1 },
  { unique: true, partialFilterExpression: { kraPin: { $type: 'string', $gt: '' } } }
);

merchantSchema.methods.matchPassword = async function(enteredPassword) {
  return await bcrypt.compare(String(enteredPassword).trim(), this.password);
};

// Live-push the merchant dashboard/web app the instant this merchant's own
// record changes, however it changed — an admin action (KYC verdict,
// verification status, business name correction, install reminder,
// flag/unflag, feature toggle) or the merchant's own request (Bulk Pay's
// balance debit, profile edit). Deliberately broadcasts on every save
// rather than trying to detect which fields actually changed and whether
// they're dashboard-visible — same trade-off Transaction.js's identical
// hook already accepts: an occasional redundant refetch costs one harmless
// extra request, far cheaper than auditing every one of the ~15 admin
// mutation points (and every future one) to remember to broadcast
// individually. Frontend just needs "something changed, go refetch," never
// the actual document. Never let a broadcast failure break the save.
merchantSchema.post('save', function(doc) {
  try {
    broadcastMerchantEvent(doc._id, 'profile', {});
  } catch (err) {
    console.error('Merchant event broadcast failed:', err?.message || err);
  }
});

// Captures whether this document was brand new BEFORE Mongoose flips
// isNew to false partway through save() — post('save') below can't read
// doc.isNew directly for that reason. Scratch instance property, not a
// schema path, so it's never persisted to Mongo.
merchantSchema.pre('save', async function() {
  this.$wasNew = this.isNew;
});

// Permanent, never-decremented tally of every real merchant account this
// platform has ever had — see PlatformSettings.js's merchantsEverCreated
// doc comment for why this exists (Merchant.countDocuments() and the Trash
// page both undercount "since day one" once an account is deleted and/or
// its 90-day trash window lapses). Demo/pilot merchants (isDemoMerchant)
// are deliberately excluded — they were never a real onboarded business.
merchantSchema.post('save', function(doc) {
  if (!doc.$wasNew || doc.isDemoMerchant) return;
  incrementMerchantsEverCreated().catch((err) => console.error('merchantsEverCreated increment failed:', err?.message || err));
});

const Merchant = mongoose.model('Merchant', merchantSchema);

export default Merchant;
