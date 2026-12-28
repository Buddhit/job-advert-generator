import type { Account, AccountStore } from '../account.js';

/**
 * @description An account store for specs and local runs, kept in memory.
 * @param accounts Accounts that already have a limit, by id.
 * @returns The store.
 * @example const accounts = memoryAccountStore({ '1001': { dailyLimit: 2 } });
 */
export function memoryAccountStore(accounts: Record<string, Account> = {}): AccountStore {
  const saved = new Map(Object.entries(accounts));

  return {
    read: async (accountId) => saved.get(accountId),
    async add(accountId, account) {
      if (!saved.has(accountId)) saved.set(accountId, account);
    },
  };
}
