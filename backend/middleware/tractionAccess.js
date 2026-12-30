import crypto from 'crypto';

// The traction page is private: its figures are only sent to someone holding
// the access code in TRACTION_ACCESS_KEY. With no code set (or one too short to
// resist guessing) nobody gets in.
const MIN_LENGTH = 16;
const digest = (s) => crypto.createHash('sha256').update(s).digest();

export const requireTractionAccess = (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const key = String(process.env.TRACTION_ACCESS_KEY || '').trim();
  const given = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]?.trim() || '';
  if (key.length >= MIN_LENGTH && crypto.timingSafeEqual(digest(given), digest(key))) return next();
  return res.status(401).json({ message: 'This page is private.' });
};
