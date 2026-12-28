import { afterEach, describe, expect, it, vi } from 'vitest';
import { findIntegration } from './integration.js';

const KEY = 'jag_spec';

const storeWith = (record: unknown) => ({ read: async () => record });

describe('findIntegration', () => {
  afterEach(() => vi.restoreAllMocks());

  it('gives the name and daily limit saved for the key', async () => {
    const store = storeWith({ name: 'eteach-ats', dailyLimit: 200 });

    expect(await findIntegration(store, KEY)).toEqual({ name: 'eteach-ats', dailyLimit: 200 });
  });

  it.each([undefined, null])('knows no integration when the store has %s', async (record) => {
    expect(await findIntegration(storeWith(record), KEY)).toBeUndefined();
  });

  it.each([
    ['no limit', { name: 'my-site' }],
    ['a limit of 0', { name: 'my-site', dailyLimit: 0 }],
    ['a limit as text', { name: 'my-site', dailyLimit: '20' }],
    ['no name', { dailyLimit: 20 }],
    ['text that is not JSON', '{name:my-site}'],
  ])('refuses a record with %s and logs it', async (_name, record) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await findIntegration(storeWith(record), KEY)).toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });
});
