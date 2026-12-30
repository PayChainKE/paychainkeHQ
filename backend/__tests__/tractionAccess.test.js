import { requireTractionAccess } from '../middleware/tractionAccess.js';

const KEY = 'a-long-enough-access-code';
const attempt = (authorization) => {
  const out = { status: null, passed: false };
  const res = { set() {}, status(s) { out.status = s; return this; }, json() {} };
  requireTractionAccess({ headers: { authorization } }, res, () => { out.passed = true; });
  return out;
};

describe('requireTractionAccess', () => {
  afterEach(() => { delete process.env.TRACTION_ACCESS_KEY; });

  it('lets in the right code only', () => {
    process.env.TRACTION_ACCESS_KEY = KEY;
    expect(attempt(`Bearer ${KEY}`).passed).toBe(true);
    for (const bad of [undefined, '', 'Bearer ', 'Bearer wrong', KEY]) {
      expect(attempt(bad)).toEqual({ status: 401, passed: false });
    }
  });

  it('stays closed when no code, or a short one, is set', () => {
    expect(attempt('Bearer ').passed).toBe(false);
    expect(attempt(undefined).passed).toBe(false);
    process.env.TRACTION_ACCESS_KEY = 'short';
    expect(attempt('Bearer short').passed).toBe(false);
  });
});
