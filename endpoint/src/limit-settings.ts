import type { DailyLimits } from './daily-limit.js';

/** New adverts a day: for each account, for each address, and for everyone together. */
export type LimitSettings = DailyLimits & { perAccount: number };

/** Used for any limit that is missing or not valid in the store. */
export const DEFAULT_LIMITS: LimitSettings = { perAccount: 20, perAddress: 100, total: 500 };

/** Where limits are kept. They are edited by hand, so what comes back is checked. */
export type LimitStore = {
  readLimits(): Promise<unknown>;
  /** The record of an account with a limit of its own. Most accounts have none. */
  readAccount(accountId: string): Promise<unknown>;
};

/**
 * @description Finds the limits that apply to an account. Its own limit replaces the one for
 * every account. A mistake in a record is logged and never removes a limit.
 * @param store Where limits are kept.
 * @param accountId Account sent by the page.
 * @returns The three limits. 0 stops new adverts.
 * @example const { perAccount, perAddress, total } = await findLimits(store, '1001');
 */
export async function findLimits(store: LimitStore, accountId: string): Promise<LimitSettings> {
  const [limitsRecord, accountRecord] = await Promise.all([store.readLimits(), store.readAccount(accountId)]);
  const perAccount = limitFrom(limitsRecord, 'perAccount', DEFAULT_LIMITS.perAccount, 'limits');

  return {
    perAccount: limitFrom(accountRecord, 'dailyLimit', perAccount, `account:${accountId}`),
    perAddress: limitFrom(limitsRecord, 'perAddress', DEFAULT_LIMITS.perAddress, 'limits'),
    total: limitFrom(limitsRecord, 'total', DEFAULT_LIMITS.total, 'limits'),
  };
}

/**
 * @description Reads one limit out of a stored record.
 * @param record Whatever the store returned.
 * @param field The limit's name in the record.
 * @param fallback Used when there is no record, or the field is not a whole number of 0 or more.
 * @param recordName The record's name, for the log.
 * @returns The limit.
 */
function limitFrom(record: unknown, field: string, fallback: number, recordName: string): number {
  if (record === undefined || record === null) return fallback;

  const value = typeof record === 'object' ? (record as Record<string, unknown>)[field] : undefined;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;

  console.error(`${field} in the Redis record ${recordName} must be a whole number, 0 or more. Using ${fallback}.`);
  return fallback;
}
