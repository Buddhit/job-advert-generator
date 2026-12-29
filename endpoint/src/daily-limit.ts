import { createHash } from 'node:crypto';

/** Keeps a counter just past midnight, so taking back a refusal cannot recreate it with no expiry. */
const EXPIRY_MARGIN_SECONDS = 60;

/** What the limit needs from a store: counters that expire, going up and down by one. */
export type CounterStore = {
  increment(key: string, expirySeconds: number): Promise<number>;
  decrement(key: string): Promise<void>;
};

/** Limits that do not depend on the account. */
export type DailyLimits = { perAddress: number; total: number };

export type Caller = { address: string; accountId: string; accountLimit: number };

export type LimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * @description Counts one advert against today's limits and says whether it may be written.
 * The address counter is checked first and the total last, so one person over their address
 * limit cannot use up the account's adverts, nor an account the total. A refused
 * request is taken back off every counter it was added to, so only allowed adverts count.
 * @param store Where the counters live.
 * @param limits Adverts allowed per day, per address and in total.
 * @param caller Network address, and the account with its own limit.
 * @param hashSecret Secret mixed into the hash so stored keys cannot be turned back into addresses.
 * @param now The current time.
 * @returns Allowed, or refused with the seconds until the counters reset (midnight UTC).
 * @example await countAdvert(store, limits, { address, accountId, accountLimit }, secret, new Date());
 */
export async function countAdvert(
  store: CounterStore,
  limits: DailyLimits,
  caller: Caller,
  hashSecret: string,
  now: Date,
): Promise<LimitDecision> {
  const day = now.toISOString().slice(0, 10);
  const addressKey = `advert:${day}:address:${hashed(hashSecret, day, caller.address)}`;
  const accountKey = `advert:${day}:account:${caller.accountId}`;
  const totalKey = `advert:${day}:total`;
  const secondsLeftToday = secondsUntilNextDay(now);
  const refusal: LimitDecision = { allowed: false, retryAfterSeconds: secondsLeftToday };

  const counters = [
    { key: addressKey, limit: limits.perAddress },
    { key: accountKey, limit: caller.accountLimit },
    { key: totalKey, limit: limits.total },
  ];
  const countedKeys: string[] = [];

  for (const { key, limit } of counters) {
    // Added first and checked after, so two requests at once cannot both take the last advert.
    const count = await store.increment(key, secondsLeftToday + EXPIRY_MARGIN_SECONDS);
    countedKeys.push(key);
    if (count <= limit) continue;

    await Promise.all(countedKeys.map((countedKey) => store.decrement(countedKey)));
    return refusal;
  }

  return { allowed: true };
}

/**
 * @description Hashes the parts of a counter key, so no address is stored.
 * @param parts Values that identify the counter.
 * @returns A hex SHA-256 digest.
 */
function hashed(...parts: string[]): string {
  return createHash('sha256').update(parts.join('\n')).digest('hex');
}

/**
 * @description Works out how long until the day's counters start again.
 * @param now The current time.
 * @returns Whole seconds until midnight UTC, at least 1.
 */
function secondsUntilNextDay(now: Date): number {
  const nextDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);

  return Math.max(1, Math.ceil((nextDay - now.getTime()) / 1000));
}
