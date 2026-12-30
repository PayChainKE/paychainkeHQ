import { countUniquePayers } from '../controllers/publicStatsController.js';

describe('countUniquePayers', () => {
  const wallet = `G${'A'.repeat(55)}`;

  it('counts one customer once, whatever format their number is stored in', () => {
    expect(countUniquePayers(['0712345678', '254712345678', '+254 712 345 678', '712345678'])).toBe(1);
  });

  it('counts different phones and Stellar wallets separately', () => {
    expect(countUniquePayers(['0712345678', '0112345678', wallet, wallet])).toBe(3);
  });

  it('leaves out payers that cannot be identified', () => {
    expect(countUniquePayers([null, undefined, '', '2547*****678', 'PAYCHAIN', '12345'])).toBe(0);
  });
});
