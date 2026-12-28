import type { AdvertProblem, JobAdvertInfo, WritingOutcome } from './advert.type';
import { readStreamLines } from './stream-lines';

export type WritingRequest = {
  endpoint: string;
  info: JobAdvertInfo;
  /** The page's key. Left out, the endpoint refuses the request. */
  integrationKey?: string;
  /** True to write a new advert even when the endpoint has one saved for this information. */
  fresh: boolean;
  signal: AbortSignal;
  /** Called with all the advert HTML received so far, each time more arrives. */
  onHtml: (html: string) => void;
};

/**
 * @description Asks the endpoint for a job advert and reports its HTML as it streams in.
 * Never throws: every failure comes back as an outcome the element has a sentence for.
 * @param request Endpoint address, job information, integration key, whether to skip a saved advert, abort signal and listener.
 * @returns `done`, `cancelled` when the signal was aborted, or the problem.
 * @example const outcome = await writeAdvert({ endpoint, info, integrationKey, fresh: false, signal, onHtml });
 */
export async function writeAdvert(request: WritingRequest): Promise<WritingOutcome> {
  try {
    const response = await fetch(request.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        info: request.info,
        integrationKey: request.integrationKey,
        ...(request.fresh && { fresh: true }),
      }),
      signal: request.signal,
    });
    if (!response.ok || !response.body) return problemForStatus(response.status);

    return await readAdvert(response.body, request.onHtml);
  } catch {
    return request.signal.aborted ? 'cancelled' : 'unavailable';
  }
}

/**
 * @description Reads the streamed reply to its last line.
 * @param body The response body.
 * @param onHtml Listener for the HTML received so far.
 * @returns `done`, or the problem named by the stream. A stream that stops without saying
 * how it ended is `unavailable`.
 */
async function readAdvert(
  body: ReadableStream<Uint8Array>,
  onHtml: (html: string) => void,
): Promise<WritingOutcome> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let unfinished = '';
  let html = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) return 'unavailable';

    const read = readStreamLines(unfinished + value);
    unfinished = read.unfinished;

    for (const line of read.lines) {
      if (line.type === 'done') return 'done';
      if (line.type === 'error') return line.code;

      html += line.text;
      onHtml(html);
    }
  }
}

/**
 * @description Names the problem behind a refused request.
 * @param status HTTP status of the reply.
 * @returns The problem to show.
 */
function problemForStatus(status: number): AdvertProblem {
  if (status === 429) return 'limit_reached';
  if (status === 400) return 'invalid_request';
  if (status === 403) return 'unknown_integration';

  return 'unavailable';
}
