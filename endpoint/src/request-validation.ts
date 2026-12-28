import type { JobAdvertInfo } from './advert.type.js';

export const MAX_BODY_BYTES = 4096;
export const MAX_INFO_DEPTH = 5;

const VISITOR_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `fresh` asks for a new advert even when one is saved for the same job information. */
export type AdvertRequest = { info: JobAdvertInfo; visitorId: string; fresh: boolean };

export type ValidationResult =
  | { ok: true; request: AdvertRequest }
  | { ok: false; reason: string };

/**
 * @description Checks a request before any tokens are spent. The shape of `info` is free;
 * only its size, depth and emptiness are checked, because those are what cost money.
 * @param rawBody The request body as text.
 * @param visitorIdHeader The `x-visitor-id` header, or null when it is missing.
 * @returns The parsed request, or the reason it was refused.
 * @example validateAdvertRequest('{"info":"Year 4 teacher, Leeds"}', visitorId);
 */
export function validateAdvertRequest(
  rawBody: string,
  visitorIdHeader: string | null,
): ValidationResult {
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES)
    return refused(`The request is larger than ${MAX_BODY_BYTES} bytes.`);
  if (!visitorIdHeader || !VISITOR_ID_PATTERN.test(visitorIdHeader))
    return refused('The x-visitor-id header must be a UUID.');

  const body = parseJson(rawBody);
  if (!isPlainObject(body)) return refused('The request body must be a JSON object.');

  const info = body['info'];
  if (typeof info !== 'string' && !isPlainObject(info))
    return refused('info must be text or an object.');
  if (!hasContent(info)) return refused('info is empty.');
  const fresh = body['fresh'] ?? false;
  if (typeof fresh !== 'boolean') return refused('fresh must be true or false.');
  if (depthOf(info) > MAX_INFO_DEPTH)
    return refused(`info is nested deeper than ${MAX_INFO_DEPTH} levels.`);

  return { ok: true, request: { info, visitorId: visitorIdHeader, fresh } };
}

/**
 * @description Builds a refusal.
 * @param reason Sentence for the developer who sent the request.
 * @returns The refusal.
 */
function refused(reason: string): ValidationResult {
  return { ok: false, reason };
}

/**
 * @description Parses JSON without throwing.
 * @param text Text to parse.
 * @returns The value, or undefined when the text is not JSON.
 */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * @description Tells an object literal from arrays, null and primitives.
 * @param value Any parsed JSON value.
 * @returns True for an object with keys and values.
 */
function isPlainObject(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @description Finds out whether a value says anything: text that is not blank, a number,
 * a boolean, or a list or object holding one of those.
 * @param value Any parsed JSON value.
 * @returns True when there is at least one filled-in value.
 */
function hasContent(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number' || typeof value === 'boolean') return true;
  if (Array.isArray(value)) return value.some(hasContent);
  if (isPlainObject(value)) return Object.values(value).some(hasContent);

  return false;
}

/**
 * @description Measures how deeply objects and lists are nested.
 * @param value Any parsed JSON value.
 * @returns 0 for a primitive, 1 for a flat object or list, and so on.
 */
function depthOf(value: unknown): number {
  const children = Array.isArray(value)
    ? value
    : isPlainObject(value)
      ? Object.values(value)
      : undefined;
  if (!children) return 0;

  return 1 + Math.max(0, ...children.map(depthOf));
}
