import type { CounterStore } from '../daily-limit.js';

export type MemoryCounterStore = CounterStore & { keys(): string[] };

/**
 * @description A counter store for specs and local runs. It keeps counts in memory and
 * ignores expiry, since the day is part of every key.
 * @returns The store, with `keys()` to inspect what was written.
 * @example const store = memoryCounterStore();
 */
export function memoryCounterStore(): MemoryCounterStore {
  const counts = new Map<string, number>();

  return {
    async increment(key) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);

      return count;
    },
    async decrement(key) {
      counts.set(key, (counts.get(key) ?? 0) - 1);
    },
    keys: () => [...counts.keys()],
  };
}
