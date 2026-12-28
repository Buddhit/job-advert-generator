import type { JobAdvertInfo, StreamLine } from './advert.type.js';
import { countAdvert, type CounterStore, type DailyLimits } from './daily-limit.js';
import { validateAdvertRequest } from './request-validation.js';

/** Anyone may embed the element, so every origin is allowed. No cookies are involved. */
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, x-visitor-id',
  'Access-Control-Max-Age': '86400',
};

/** Callers whose address cannot be read share one counter, so they are still limited. */
const UNKNOWN_ADDRESS = 'unknown';

export type AdvertDependencies = {
  store: CounterStore;
  limits: DailyLimits;
  hashSecret: string;
  addressOf: (request: Request) => string | undefined;
  writeAdvert: (info: JobAdvertInfo, signal: AbortSignal) => AsyncIterable<StreamLine>;
  now: () => Date;
};

/**
 * @description Answers one request to the job advert endpoint: checks it, counts it against
 * the daily limits, then streams the advert. Nothing is spent on a request that is refused.
 * @param request The incoming request.
 * @param dependencies The counter store, limits and model call, so tests can replace them.
 * @returns 204 for the CORS preflight, 400, 405, 429 or 503 with a JSON error, or a 200 stream
 * of JSON lines.
 * @example export default { fetch: (request) => handleAdvertRequest(request, dependencies) };
 */
export async function handleAdvertRequest(
  request: Request,
  dependencies: AdvertDependencies,
): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== 'POST')
    return errorResponse(405, 'method_not_allowed', { Allow: 'POST, OPTIONS' });

  const validation = validateAdvertRequest(await request.text(), request.headers.get('x-visitor-id'));
  if (!validation.ok) return errorResponse(400, 'invalid_request', {}, validation.reason);

  const { info, visitorId } = validation.request;
  const address = dependencies.addressOf(request) ?? UNKNOWN_ADDRESS;

  try {
    const decision = await countAdvert(
      dependencies.store,
      dependencies.limits,
      { address, visitorId },
      dependencies.hashSecret,
      dependencies.now(),
    );
    if (!decision.allowed)
      return errorResponse(429, 'limit_reached', { 'Retry-After': String(decision.retryAfterSeconds) });
  } catch (error) {
    // Without the counters there is no limit, so nothing is written.
    console.error('Daily limit could not be checked:', error instanceof Error ? error.name : 'unknown error');
    return errorResponse(503, 'unavailable');
  }

  return new Response(linesAsStream(dependencies.writeAdvert(info, request.signal)), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/**
 * @description Builds a JSON error reply with the CORS headers.
 * @param status HTTP status.
 * @param code Short code the element turns into a sentence.
 * @param headers Extra headers such as `Retry-After`.
 * @param reason Optional sentence for the developer who sent the request.
 * @returns The response.
 */
function errorResponse(
  status: number,
  code: string,
  headers: Record<string, string> = {},
  reason?: string,
): Response {
  return Response.json(
    { error: code, ...(reason ? { reason } : {}) },
    { status, headers: { ...CORS_HEADERS, 'Cache-Control': 'no-store', ...headers } },
  );
}

/**
 * @description Sends each line as one row of JSON as soon as it is produced.
 * @param lines The advert's lines.
 * @returns A byte stream for the response body.
 */
function linesAsStream(lines: AsyncIterable<StreamLine>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const iterator = lines[Symbol.asyncIterator]();

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done) return controller.close();

      controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`));
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}
