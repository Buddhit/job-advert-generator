const STORAGE_KEY = 'job-advert-generator.visitor-id';

/**
 * @description Gives this browser a random id, kept between visits, so the daily limit can
 * tell people on one network apart. It identifies nobody. Where storage is blocked, even
 * reading `localStorage` throws, so the storage is asked for inside the guard; the id then
 * lasts for this call only, and the endpoint's per-address limit still applies.
 * @param storage Returns where the id is kept.
 * @returns A UUID.
 * @example const visitorId = visitorIdFrom(() => localStorage);
 */
export function visitorIdFrom(storage: () => Pick<Storage, 'getItem' | 'setItem'>): string {
  try {
    const store = storage();
    const stored = store.getItem(STORAGE_KEY);
    if (stored) return stored;

    const created = crypto.randomUUID();
    store.setItem(STORAGE_KEY, created);

    return created;
  } catch {
    return crypto.randomUUID();
  }
}
