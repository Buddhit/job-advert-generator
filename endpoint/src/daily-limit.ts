import { createHash } from 'node:crypto';

const SECONDS_IN_A_DAY = 86_400;

/** The one thing the limit needs from a store: add one to a counter that expires. */
export type CounterStore = {
  increment(key: string, expirySeconds: number): Promise<number>;
};

export type DailyLimits = { perVisitor: number; perAddress: number; total: number };

export type Caller = { address: string; visitorId: string };

export type LimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * @description Counts one advert against today's limits and says whether it may be written.
 * The address counter is checked first and the total last, so a caller who is already over
 * their own limit cannot use up the total for everyone else.
 * @param store Where the counters live.
 * @param limits Adverts allowed per day, per visitor, per address and in total.
 * @param caller Network address and browser id of the caller.
 * @param hashSecret Secret mixed into the hashes so stored keys cannot be turned back into addresses.
 * @param now The current time.
 * @returns Allowed, or refused with the seconds until the counters reset (midnight UTC).
 * @example await countAdvert(store, limits, { address, visitorId }, secret, new Date());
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
  const visitorKey = `advert:${day}:visitor:${hashed(hashSecret, day, caller.address, caller.visitorId)}`;
  const totalKey = `advert:${day}:total`;
  const refusal: LimitDecision = { allowed: false, retryAfterSeconds: secondsUntilNextDay(now) };

  if ((await store.increment(addressKey, SECONDS_IN_A_DAY)) > limits.perAddress) return refusal;
  if ((await store.increment(visitorKey, SECONDS_IN_A_DAY)) > limits.perVisitor) return refusal;
  if ((await store.increment(totalKey, SECONDS_IN_A_DAY)) > limits.total) return refusal;

  return { allowed: true };
}

/**
 * @description Hashes the parts of a counter key, so no address or browser id is stored.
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
