/** A website that may use the endpoint, and how many new adverts it may have a day. */
export type Integration = { name: string; dailyLimit: number };

/** Where integrations are kept. Records are added by hand, so what comes back is checked. */
export type IntegrationStore = {
  read(integrationKey: string): Promise<unknown>;
};

/**
 * @description Looks up the integration a key belongs to. A record with no usable limit counts
 * as unknown, so a typing mistake never gives anyone unlimited adverts.
 * @param store Where integrations are kept.
 * @param integrationKey Key sent by the page.
 * @returns The integration, or undefined when the key is unknown or its record is not usable.
 * @example await findIntegration(store, 'jag_0f8c2b7e4d5a4c1f9e3b6a7d8c9e0f1a');
 */
export async function findIntegration(
  store: IntegrationStore,
  integrationKey: string,
): Promise<Integration | undefined> {
  const record = await store.read(integrationKey);
  if (record === undefined || record === null) return undefined;
  if (isIntegration(record)) return { name: record.name, dailyLimit: record.dailyLimit };

  console.error(
    `The record for integration ${integrationKey} must be JSON like {"name":"my-site","dailyLimit":20}.`,
  );
  return undefined;
}

/**
 * @description Checks a stored record.
 * @param record Whatever the store returned.
 * @returns True for a name and a whole number of adverts above 0.
 */
function isIntegration(record: unknown): record is Integration {
  if (typeof record !== 'object' || record === null) return false;
  const { name, dailyLimit } = record as Partial<Integration>;

  return typeof name === 'string' && Number.isInteger(dailyLimit) && Number(dailyLimit) > 0;
}
