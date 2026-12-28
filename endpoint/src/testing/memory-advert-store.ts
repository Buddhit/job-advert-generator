import type { AdvertStore } from '../advert-cache.js';

/**
 * @description An advert store for specs and local runs. It keeps adverts in memory until
 * the process ends.
 * @returns The store.
 * @example const adverts = memoryAdvertStore();
 */
export function memoryAdvertStore(): AdvertStore {
  const adverts = new Map<string, string>();

  return {
    read: async (key) => adverts.get(key),
    save: async (key, advert) => void adverts.set(key, advert),
  };
}
