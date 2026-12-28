import { describe, expect, it } from 'vitest';
import { countAdvert, type Caller, type DailyLimits } from './daily-limit.js';
import { memoryCounterStore } from './testing/memory-counter-store.js';

const LIMITS: DailyLimits = { perVisitor: 20, perAddress: 100, total: 500 };
const SECRET = 'spec-secret';
const NOON = new Date('2026-12-28T12:00:00Z');
const VISITOR: Caller = { address: '203.0.113.7', visitorId: 'visitor-one' };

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
  it('allows the 20th advert from a visitor and refuses the 21st', async () => {
    const store = memoryCounterStore();

    expect(await countTimes(store, VISITOR, 20)).toEqual({ allowed: true });
    expect(await countTimes(store, VISITOR, 1)).toEqual({ allowed: false, retryAfterSeconds: 43_200 });
  });

  it('gives another browser on the same address its own 20', async () => {
    const store = memoryCounterStore();
    await countTimes(store, VISITOR, 21);

    const colleague = { ...VISITOR, visitorId: 'visitor-two' };

    expect(await countTimes(store, colleague, 1)).toEqual({ allowed: true });
  });

  it('stops one address at 100 however many browser ids it sends', async () => {
    const store = memoryCounterStore();
    for (let browser = 0; browser < 100; browser++)
      await countTimes(store, { ...VISITOR, visitorId: `browser-${browser}` }, 1);

    const decision = await countTimes(store, { ...VISITOR, visitorId: 'browser-100' }, 1);

    expect(decision.allowed).toBe(false);
  });

  it('refuses everyone once the total is reached', async () => {
    const store = memoryCounterStore();
    const limits = { ...LIMITS, total: 3 };
    for (let caller = 0; caller < 3; caller++)
      await countTimes(store, { address: `198.51.100.${caller}`, visitorId: 'visitor' }, 1, limits);

    const decision = await countTimes(store, { address: '198.51.100.9', visitorId: 'visitor' }, 1, limits);

    expect(decision.allowed).toBe(false);
  });

  it('does not let a caller over their own limit use up the total', async () => {
    const store = memoryCounterStore();
    const limits = { perVisitor: 2, perAddress: 2, total: 5 };
    await countTimes(store, VISITOR, 10, limits);

    const someoneElse = { address: '198.51.100.20', visitorId: 'visitor' };

    expect(await countTimes(store, someoneElse, 1, limits)).toEqual({ allowed: true });
  });

  it('starts again the next day', async () => {
    const store = memoryCounterStore();
    await countTimes(store, VISITOR, 21);

    const nextDay = new Date('2026-12-29T00:00:01Z');

    expect(await countTimes(store, VISITOR, 1, LIMITS, nextDay)).toEqual({ allowed: true });
  });

  it('stores neither the address nor the browser id', async () => {
    const store = memoryCounterStore();
    await countTimes(store, VISITOR, 1);

    const storedKeys = store.keys().join(' ');

    expect(storedKeys).not.toContain(VISITOR.address);
    expect(storedKeys).not.toContain(VISITOR.visitorId);
  });
});
