import type { JobAdvertInfo } from './advert.type';

/** The endpoint refuses a larger request body. */
export const MAX_REQUEST_BYTES = 4096;

export type InfoReading =
  | { ok: true; info: JobAdvertInfo }
  | { ok: false; problem: 'empty' | 'too_large' };

/**
 * @description Reads the element's `info`, which arrives as an object from a script or as
 * text from the attribute. Attribute text that is a JSON object is used as the object.
 * @param value The `info` property as the host page set it.
 * @returns The job information, or why the button stays disabled.
 * @example readAdvertInfo('{"jobTitle":"Teacher"}');
 */
export function readAdvertInfo(value: unknown): InfoReading {
  const info = typeof value === 'string' ? objectFromJson(value) ?? value.trim() : value;

  if (!isFilled(info)) return { ok: false, problem: 'empty' };
  if (new TextEncoder().encode(JSON.stringify({ info })).length > MAX_REQUEST_BYTES)
    return { ok: false, problem: 'too_large' };

  return { ok: true, info };
}

/**
 * @description Reads attribute text as a JSON object when it is one.
 * @param text The attribute's text.
 * @returns The object, or undefined for plain text and other JSON values.
 */
function objectFromJson(text: string): { [key: string]: unknown } | undefined {
  try {
    const parsed: unknown = JSON.parse(text);

    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description Tells an object literal from lists, null and primitives.
 * @param value Any value.
 * @returns True for an object with keys and values.
 */
function isObject(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @description Decides whether there is anything to send.
 * @param value The job information after reading.
 * @returns True for text that is not blank and for an object with at least one key.
 */
function isFilled(value: unknown): value is JobAdvertInfo {
  if (typeof value === 'string') return value.length > 0;

  return isObject(value) && Object.keys(value).length > 0;
}
