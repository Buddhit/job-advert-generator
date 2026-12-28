import { createHash } from 'node:crypto';

const SECONDS_IN_A_DAY = 86_400;

/** What the limit needs from a store: counters that expire, going up and down by one. */
export type CounterStore = {
  increment(key: string, expirySeconds: number): Promise<number>;
  decrement(key: string): Promise<void>;
};

/** Limits for everyone. Each integration also has its own, saved with its key. */
export type DailyLimits = { perAddress: number; total: number };

export type Caller = { address: string; integrationKey: string; integrationLimit: number };

export type LimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * @description Counts one advert against today's limits and says whether it may be written.
 * The address counter is checked first and the total last, so one person over their address
 * limit cannot use up the integration's adverts, nor an integration the total. A refused
 * request is taken back off every counter it was added to, so only allowed adverts count.
 * @param store Where the counters live.
 * @param limits Adverts allowed per day, per address and in total.
 * @param caller Network address, and the integration key with its own limit.
 * @param hashSecret Secret mixed into the hash so stored keys cannot be turned back into addresses.
 * @param now The current time.
 * @returns Allowed, or refused with the seconds until the counters reset (midnight UTC).
 * @example await countAdvert(store, limits, { address, integrationKey, integrationLimit }, secret, new Date());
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
  const integrationCounterKey = `advert:${day}:integration:${caller.integrationKey}`;
  const totalKey = `advert:${day}:total`;
  const refusal: LimitDecision = { allowed: false, retryAfterSeconds: secondsUntilNextDay(now) };

  const counters = [
    { key: addressKey, limit: limits.perAddress },
    { key: integrationCounterKey, limit: caller.integrationLimit },
    { key: totalKey, limit: limits.total },
  ];
  const countedKeys: string[] = [];

  for (const { key, limit } of counters) {
    // Added first and checked after, so two requests at once cannot both take the last advert.
    const count = await store.increment(key, SECONDS_IN_A_DAY);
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
