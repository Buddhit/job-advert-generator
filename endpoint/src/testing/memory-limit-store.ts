import type { LimitSettings, LimitStore } from '../limit-settings.js';

/**
 * @description A limit store for specs and local runs, kept in memory.
 * @param limits The limits record. Left out, the defaults apply.
 * @param accounts Accounts with a limit of their own, by id.
 * @returns The store.
 * @example const limits = memoryLimitStore(undefined, { '1001': { dailyLimit: 2 } });
 */
export function memoryLimitStore(
  limits?: LimitSettings,
  accounts: Record<string, { dailyLimit: number }> = {},
): LimitStore {
  return {
    readLimits: async () => limits,
    readAccount: async (accountId) => accounts[accountId],
  };
}
