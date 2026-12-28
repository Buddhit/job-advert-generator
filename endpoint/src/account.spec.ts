import { afterEach, describe, expect, it, vi } from 'vitest';
import { addAccount, findAccountLimit } from './account.js';

const ACCOUNT_ID = '1001';

const storeWith = (record: unknown) => ({ read: async () => record, add: vi.fn() });

describe('findAccountLimit', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([undefined, null])('gives a new account 20 a day when the store has %s', async (record) => {
    expect(await findAccountLimit(storeWith(record), ACCOUNT_ID)).toEqual({ dailyLimit: 20, isNew: true });
  });

  it.each([0, 5, 200])('uses the limit of %i saved for the account', async (dailyLimit) => {
    expect(await findAccountLimit(storeWith({ dailyLimit }), ACCOUNT_ID)).toEqual({ dailyLimit, isNew: false });
  });

  it.each([
    ['no limit', {}],
    ['a limit below 0', { dailyLimit: -1 }],
    ['a limit as text', { dailyLimit: '500' }],
    ['text that is not JSON', '{dailyLimit:500}'],
  ])('uses 20 for a record with %s and logs it', async (_name, record) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await findAccountLimit(storeWith(record), ACCOUNT_ID)).toEqual({ dailyLimit: 20, isNew: false });
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('addAccount', () => {
  afterEach(() => vi.restoreAllMocks());

  it('adds the account with 20 a day', async () => {
    const store = storeWith(null);

    await addAccount(store, ACCOUNT_ID);

    expect(store.add).toHaveBeenCalledWith(ACCOUNT_ID, { dailyLimit: 20 });
  });

  it('logs a failure instead of throwing', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const add = vi.fn().mockRejectedValue(new Error('redis down'));

    await addAccount({ read: vi.fn(), add }, ACCOUNT_ID);

    expect(log).toHaveBeenCalledOnce();
  });
});
