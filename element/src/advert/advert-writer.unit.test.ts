import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { writeAdvert, type WritingRequest } from './advert-writer';

const ENDPOINT = 'https://endpoint.example/api/job-advert';
const INTEGRATION_KEY = 'jag_spec';

/** A reply whose body arrives in the given chunks. */
function streamedReply(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });

  return new Response(body, { status: 200 });
}

function stubFetch(reply: () => Response | Promise<Response>): Mock {
  const fetchMock = vi.fn(reply);
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

function requestWith(overrides: Partial<WritingRequest> = {}): WritingRequest & { onHtml: Mock } {
  return {
    endpoint: ENDPOINT,
    info: { jobTitle: 'Teacher' },
    integrationKey: INTEGRATION_KEY,
    fresh: false,
    signal: new AbortController().signal,
    onHtml: vi.fn(),
    ...overrides,
  } as WritingRequest & { onHtml: Mock };
}

describe('writeAdvert', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the job information with the integration key', async () => {
    const fetchMock = stubFetch(() => streamedReply(['{"type":"done"}\n']));
    const request = requestWith();

    await writeAdvert(request);

    const [address, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(address).toBe(ENDPOINT);
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({ 'content-type': 'application/json' });
    expect(options.body).toBe('{"info":{"jobTitle":"Teacher"},"integrationKey":"jag_spec"}');
    expect(options.signal).toBe(request.signal);
  });

  it('asks for a fresh advert when told to', async () => {
    const fetchMock = stubFetch(() => streamedReply(['{"type":"done"}\n']));

    await writeAdvert(requestWith({ fresh: true }));

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(options.body as string)).toMatchObject({ fresh: true });
  });

  it('reports the HTML so far each time more arrives, and ends with done', async () => {
    stubFetch(() =>
      streamedReply([
        '{"type":"text","text":"<h2>Teacher</h2>"}\n',
        '{"type":"text","text":"<p>Join',
        ' us.</p>"}\n{"type":"done"}\n',
      ]),
    );
    const request = requestWith();

    const outcome = await writeAdvert(request);

    expect(outcome).toBe('done');
    expect(request.onHtml.mock.calls.at(0)?.[0]).toBe('<h2>Teacher</h2>');
    expect(request.onHtml.mock.calls.at(-1)?.[0]).toBe('<h2>Teacher</h2><p>Join us.</p>');
  });

  it.each(['refused', 'cut_off', 'unavailable'])('ends with %s when the stream says so', async (code) => {
    stubFetch(() => streamedReply([`{"type":"text","text":"<h2>"}\n{"type":"error","code":"${code}"}\n`]));

    expect(await writeAdvert(requestWith())).toBe(code);
  });

  it('is unavailable when the stream stops without saying how it ended', async () => {
    stubFetch(() => streamedReply(['{"type":"text","text":"<h2>Tea"}\n']));

    expect(await writeAdvert(requestWith())).toBe('unavailable');
  });

  it.each([
    [429, 'limit_reached'],
    [400, 'invalid_request'],
    [403, 'unknown_integration'],
    [503, 'unavailable'],
    [405, 'unavailable'],
  ])('turns status %i into %s', async (status, problem) => {
    stubFetch(() => Response.json({ error: 'spec' }, { status }));

    expect(await writeAdvert(requestWith())).toBe(problem);
  });

  it('is unavailable when the endpoint cannot be reached', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    expect(await writeAdvert(requestWith())).toBe('unavailable');
  });

  it('is cancelled when the request was aborted', async () => {
    const writing = new AbortController();
    stubFetch(() => {
      writing.abort();
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    });

    expect(await writeAdvert(requestWith({ signal: writing.signal }))).toBe('cancelled');
  });
});
