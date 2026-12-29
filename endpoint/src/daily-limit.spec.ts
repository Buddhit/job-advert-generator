import { describe, expect, it, vi } from 'vitest';
import { countAdvert, type Caller, type DailyLimits } from './daily-limit.js';
import { memoryCounterStore } from './testing/memory-counter-store.js';

const LIMITS: DailyLimits = { perAddress: 100, total: 500 };
const SECRET = 'spec-secret';
const NOON = new Date('2026-12-28T12:00:00Z');
const CALLER: Caller = { address: '203.0.113.7', accountId: '1001', accountLimit: 20 };

/** Counts `times` adverts for one caller and returns the last decision. */
async function countTimes(
  store: ReturnType<typeof memoryCounterStore>,
  caller: Caller,
  times: number,
  limits = LIMITS,
  now = NOON,
) {
  let decision = await countAdvert(store, limits, caller, SECRET, now);
  for (let count = 1; count < times; count++)
    decision = await countAdvert(store, limits, caller, SECRET, now);

  return decision;
}

describe('countAdvert', () => {
  it('allows the 20th advert from an account with a limit of 20 and refuses the 21st', async () => {
    const store = memoryCounterStore();

    expect(await countTimes(store, CALLER, 20)).toEqual({ allowed: true });
    expect(await countTimes(store, CALLER, 1)).toEqual({ allowed: false, retryAfterSeconds: 43_200 });
  });

  it('counts one account together, whatever address its users come from', async () => {
    const store = memoryCounterStore();
    await countTimes(store, CALLER, 20);

    expect((await countTimes(store, { ...CALLER, address: '198.51.100.1' }, 1)).allowed).toBe(false);
  });

  it('gives each account its own limit', async () => {
    const store = memoryCounterStore();
    await countTimes(store, CALLER, 21);

    const other: Caller = { ...CALLER, accountId: '1002', accountLimit: 30 };

    expect(await countTimes(store, other, 30)).toEqual({ allowed: true });
    expect((await countTimes(store, other, 1)).allowed).toBe(false);
  });

  it('applies a raised limit at once', async () => {
    const store = memoryCounterStore();
    await countTimes(store, CALLER, 20);

    expect(await countTimes(store, { ...CALLER, accountLimit: 50 }, 1)).toEqual({ allowed: true });
  });

  it('does not count refused requests, so a raised limit gives every extra advert', async () => {
    const store = memoryCounterStore();
    await countTimes(store, CALLER, 30);
    const raised = { ...CALLER, accountLimit: 22 };

    expect(await countTimes(store, raised, 2)).toEqual({ allowed: true });
    expect((await countTimes(store, raised, 1)).allowed).toBe(false);
  });

  it('does not count a request refused by the total against the address or the account', async () => {
    const store = memoryCounterStore();
    await countTimes(store, CALLER, 5, { perAddress: 2, total: 1 });

    expect(await countTimes(store, { ...CALLER, accountLimit: 2 }, 1, { perAddress: 2, total: 2 })).toEqual({
      allowed: true,
    });
  });

  it('stops one address at 100 whatever the account allows', async () => {
    const store = memoryCounterStore();
    const generous = { ...CALLER, accountLimit: 1000 };

    expect(await countTimes(store, generous, 100)).toEqual({ allowed: true });
    expect((await countTimes(store, generous, 1)).allowed).toBe(false);
  });

  it('refuses everyone once the total is reached', async () => {
    const store = memoryCounterStore();
    const limits = { ...LIMITS, total: 3 };
    for (let caller = 0; caller < 3; caller++)
      await countTimes(store, { ...CALLER, address: `198.51.100.${caller}` }, 1, limits);

    const decision = await countTimes(store, { ...CALLER, address: '198.51.100.9' }, 1, limits);

    expect(decision.allowed).toBe(false);
  });

  it('does not let one address over its limit use up the account or the total', async () => {
    const store = memoryCounterStore();
    const limits = { perAddress: 2, total: 5 };
    const smallLimit = { ...CALLER, accountLimit: 3 };
    await countTimes(store, smallLimit, 10, limits);

    expect(await countTimes(store, { ...smallLimit, address: '198.51.100.20' }, 1, limits)).toEqual({ allowed: true });
  });

  it('starts again the next day', async () => {
    const store = memoryCounterStore();
    await countTimes(store, CALLER, 21);

    const nextDay = new Date('2026-12-29T00:00:01Z');

    expect(await countTimes(store, CALLER, 1, LIMITS, nextDay)).toEqual({ allowed: true });
  });

  it('expires every counter a minute after midnight, however late in the day it starts', async () => {
    const store = memoryCounterStore();
    const increment = vi.spyOn(store, 'increment');
    await countTimes(store, CALLER, 1, LIMITS, new Date('2026-12-28T23:59:00Z'));

    expect(increment.mock.calls.map(([, expirySeconds]) => expirySeconds)).toEqual([120, 120, 120]);
  });

  it('does not store the address', async () => {
    const store = memoryCounterStore();
    await countTimes(store, CALLER, 1);

    expect(store.keys().join(' ')).not.toContain(CALLER.address);
  });
});
