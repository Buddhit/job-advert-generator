import { afterEach, describe, expect, it, vi } from 'vitest';
import { findLimits } from './limit-settings.js';

const ACCOUNT_ID = '1001';
const DEFAULTS = { perAccount: 20, perAddress: 100, total: 500 };

const storeWith = (limits: unknown, account: unknown = null) => ({
  readLimits: async () => limits,
  readAccount: async () => account,
});

describe('findLimits', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([undefined, null])('uses 20, 100 and 500 when the store has %s', async (record) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await findLimits(storeWith(record, record), ACCOUNT_ID)).toEqual(DEFAULTS);
    expect(log).not.toHaveBeenCalled();
  });

  it('uses the limits that are saved', async () => {
    const saved = { perAccount: 30, perAddress: 200, total: 1000 };

    expect(await findLimits(storeWith(saved), ACCOUNT_ID)).toEqual(saved);
  });

  it.each([0, 5, 200])('uses an account\'s own limit of %i in place of the one for every account', async (dailyLimit) => {
    const limits = await findLimits(storeWith({ ...DEFAULTS, perAccount: 30 }, { dailyLimit }), ACCOUNT_ID);

    expect(limits).toEqual({ ...DEFAULTS, perAccount: dailyLimit });
  });

  it('uses the limit for every account when an account\'s own is not valid, and logs it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const limits = await findLimits(storeWith({ ...DEFAULTS, perAccount: 30 }, { dailyLimit: '500' }), ACCOUNT_ID);

    expect(limits.perAccount).toBe(30);
    expect(log).toHaveBeenCalledOnce();
  });

  it.each([
    ['is missing', {}],
    ['is below 0', { total: -1 }],
    ['is not whole', { total: 2.5 }],
    ['is text', { total: '9000' }],
  ])('uses the default for a limit that %s, keeps the others and logs it', async (_name, wrong) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const limits = await findLimits(storeWith({ perAccount: 30, perAddress: 200, ...wrong }), ACCOUNT_ID);

    expect(limits).toEqual({ perAccount: 30, perAddress: 200, total: 500 });
    expect(log).toHaveBeenCalledOnce();
  });

  it('uses every default for a record that is not JSON', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await findLimits(storeWith('{perAccount:30}'), ACCOUNT_ID)).toEqual(DEFAULTS);
  });
});
