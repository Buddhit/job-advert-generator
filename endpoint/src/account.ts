/** New adverts a day for an account nobody has set a limit for. */
export const DEFAULT_ACCOUNT_LIMIT = 20;

/** An account's own daily limit. 0 stops the account. */
export type Account = { dailyLimit: number };

/** Where accounts are kept. Limits can be edited by hand, so what comes back is checked. */
export type AccountStore = {
  read(accountId: string): Promise<unknown>;
  /** Adds the account, unless it is there already. */
  add(accountId: string, account: Account): Promise<void>;
};

/**
 * @description Finds how many new adverts an account may have a day. An account not seen
 * before gets the default, and so does one whose record cannot be understood, so a typing
 * mistake never gives anyone unlimited adverts.
 * @param store Where accounts are kept.
 * @param accountId Account sent by the page.
 * @returns The daily limit, and whether the account still has to be added.
 * @example const { dailyLimit, isNew } = await findAccountLimit(store, '1001');
 */
export async function findAccountLimit(
  store: AccountStore,
  accountId: string,
): Promise<{ dailyLimit: number; isNew: boolean }> {
  const record = await store.read(accountId);
  if (record === undefined || record === null) return { dailyLimit: DEFAULT_ACCOUNT_LIMIT, isNew: true };
  if (isAccount(record)) return { dailyLimit: record.dailyLimit, isNew: false };

  console.error(`The record for account ${accountId} must be JSON like {"dailyLimit":20}. The default is used.`);
  return { dailyLimit: DEFAULT_ACCOUNT_LIMIT, isNew: false };
}

/**
 * @description Adds an account with the default limit, so the limit can be changed by hand. A
 * failure is only logged: the default applies either way, and the next advert tries again.
 * @param store Where accounts are kept.
 * @param accountId Account sent by the page.
 * @returns A promise that settles when adding has ended.
 */
export async function addAccount(store: AccountStore, accountId: string): Promise<void> {
  try {
    await store.add(accountId, { dailyLimit: DEFAULT_ACCOUNT_LIMIT });
  } catch (error) {
    console.error('Account could not be added:', error instanceof Error ? error.name : 'unknown error');
  }
}

/**
 * @description Checks a stored record.
 * @param record Whatever the store returned.
 * @returns True when it holds a whole number of adverts, 0 or more.
 */
function isAccount(record: unknown): record is Account {
  if (typeof record !== 'object' || record === null) return false;
  const { dailyLimit } = record as Partial<Account>;

  return Number.isInteger(dailyLimit) && Number(dailyLimit) >= 0;
}
