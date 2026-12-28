import { createHash } from 'node:crypto';
import { ADVERT_SYSTEM_PROMPT } from './advert-prompt.js';
import type { JobAdvertInfo, StreamLine } from './advert.type.js';

const SECONDS_IN_A_DAY = 86_400;

/** Where finished adverts are kept for a while. */
export type AdvertStore = {
  read(key: string): Promise<string | undefined>;
  save(key: string, advert: string, expirySeconds: number): Promise<void>;
};

/**
 * @description Builds the key an advert is saved under. The same job information gives the
 * same key, whatever the order of its fields, its capitals or its spacing. The model and the
 * prompt are part of the key, so changing either stops old adverts being used.
 * @param model Model id from the `OPENAI_MODEL` setting.
 * @param info What the consumer knows about the job.
 * @returns The key, which holds a hash and none of the job information.
 * @example advertKey('gpt-4o-mini', { jobTitle: 'Art teacher', salary: 'MPS' });
 */
export function advertKey(model: string, info: JobAdvertInfo): string {
  const digest = createHash('sha256')
    .update(JSON.stringify([model, ADVERT_SYSTEM_PROMPT, tidied(info)]))
    .digest('hex');

  return `advert:saved:${digest}`;
}

/**
 * @description Looks for a saved advert. A store that fails counts as nothing saved, so the
 * advert is written instead.
 * @param store Where adverts are kept.
 * @param key Key from `advertKey`.
 * @returns The advert's HTML, or undefined when there is none.
 */
export async function findSavedAdvert(store: AdvertStore, key: string): Promise<string | undefined> {
  try {
    return await store.read(key);
  } catch (error) {
    logStoreFailure('read', error);
    return undefined;
  }
}

/**
 * @description Passes an advert's lines on and saves the advert for a day once it is complete.
 * One that was refused, cut off or abandoned is not saved. Saving comes before the `done`
 * line, because the host may stop the function as soon as the reply ends.
 * @param lines The advert as it is written.
 * @param store Where adverts are kept.
 * @param key Key from `advertKey`.
 * @returns The same lines.
 */
export async function* savingAdvert(
  lines: AsyncIterable<StreamLine>,
  store: AdvertStore,
  key: string,
): AsyncGenerator<StreamLine> {
  const pieces: string[] = [];

  for await (const line of lines) {
    if (line.type === 'text') pieces.push(line.text);
    if (line.type === 'done') await saveAdvert(store, key, pieces.join(''));

    yield line;
  }
}

/**
 * @description Sends a saved advert in the same form as one being written.
 * @param advert The advert's HTML.
 * @returns One `text` line, then `done`.
 */
export async function* savedAdvertLines(advert: string): AsyncGenerator<StreamLine> {
  yield { type: 'text', text: advert };
  yield { type: 'done' };
}

/**
 * @description Saves an advert. A failure is logged and otherwise ignored, since the caller
 * already has the advert.
 * @param store Where adverts are kept.
 * @param key Key from `advertKey`.
 * @param advert The advert's HTML.
 * @returns A promise that settles when saving has ended.
 */
async function saveAdvert(store: AdvertStore, key: string, advert: string): Promise<void> {
  if (!advert) return;

  try {
    await store.save(key, advert, SECONDS_IN_A_DAY);
  } catch (error) {
    logStoreFailure('saved', error);
  }
}

/**
 * @description Puts a value in one agreed form for hashing. List order is kept, because in
 * job information of any shape it can carry meaning.
 * @param value Any parsed JSON value.
 * @returns The value with keys sorted and text trimmed, single-spaced and in lower case.
 */
function tidied(value: unknown): unknown {
  if (typeof value === 'string') return value.trim().replace(/\s+/g, ' ').toLowerCase();
  if (Array.isArray(value)) return value.map(tidied);
  if (typeof value !== 'object' || value === null) return value;

  // Pairs, not an object: an object would move number-like keys and treat "__proto__" specially.
  return {
    fields: Object.entries(value)
      .sort(([first], [second]) => (first < second ? -1 : 1))
      .map(([name, field]) => [name, tidied(field)]),
  };
}

/**
 * @description Logs a store failure without the advert or the job information.
 * @param action What could not be done.
 * @param error Whatever was thrown.
 * @returns void
 */
function logStoreFailure(action: 'read' | 'saved', error: unknown): void {
  console.error(`Saved advert could not be ${action}:`, error instanceof Error ? error.name : 'unknown error');
}
