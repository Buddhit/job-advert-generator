import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { StreamLine } from './advert.type.js';
import { handleAdvertRequest, type AdvertDependencies } from './handle-advert-request.js';
import { memoryCounterStore } from './testing/memory-counter-store.js';

const URL = 'https://endpoint.example/api/job-advert';
const VISITOR_ID = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const ADVERT: StreamLine[] = [
  { type: 'text', text: '<h2>Teacher</h2>' },
  { type: 'text', text: '<p>Join us.</p>' },
  { type: 'done' },
];

function dependenciesWith(overrides: Partial<AdvertDependencies> = {}): AdvertDependencies & { writeAdvert: Mock } {
  return {
    store: memoryCounterStore(),
    limits: { perVisitor: 20, perAddress: 100, total: 500 },
    hashSecret: 'spec-secret',
    addressOf: () => '203.0.113.7',
    writeAdvert: vi.fn(async function* () {
      yield* ADVERT;
    }),
    now: () => new Date('2026-12-28T12:00:00Z'),
    ...overrides,
  } as AdvertDependencies & { writeAdvert: Mock };
}

function advertRequest(info: unknown = { jobTitle: 'Teacher' }, visitorId: string | null = VISITOR_ID): Request {
  return new Request(URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(visitorId ? { 'x-visitor-id': visitorId } : {}) },
    body: JSON.stringify({ info }),
  });
}

describe('handleAdvertRequest', () => {
  afterEach(() => vi.restoreAllMocks());

  it('streams the advert as one JSON line per piece', async () => {
    const response = await handleAdvertRequest(advertRequest(), dependenciesWith());

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const lines = (await response.text()).trim().split('\n').map((line) => JSON.parse(line));
    expect(lines).toEqual(ADVERT);
  });

  it('hands the job information to the model call unchanged', async () => {
    const dependencies = dependenciesWith();
    const info = { role: { title: 'Teacher' }, location: 'Leeds' };

    await handleAdvertRequest(advertRequest(info), dependencies);

    expect(dependencies.writeAdvert.mock.calls[0]?.[0]).toEqual(info);
  });

  it('allows any origin, on answers and on errors', async () => {
    const answered = await handleAdvertRequest(advertRequest(), dependenciesWith());
    const refused = await handleAdvertRequest(advertRequest(''), dependenciesWith());

    expect(answered.headers.get('access-control-allow-origin')).toBe('*');
    expect(refused.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('answers the CORS preflight without calling the model', async () => {
    const dependencies = dependenciesWith();

    const response = await handleAdvertRequest(new Request(URL, { method: 'OPTIONS' }), dependencies);

    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS');
    expect(response.headers.get('access-control-allow-headers')).toBe('content-type, x-visitor-id');
    expect(dependencies.writeAdvert).not.toHaveBeenCalled();
  });

  it('refuses other methods with 405', async () => {
    const response = await handleAdvertRequest(new Request(URL), dependenciesWith());

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST, OPTIONS');
  });

  it('refuses invalid input with 400 and the reason, without counting or calling the model', async () => {
    const store = memoryCounterStore();
    const dependencies = dependenciesWith({ store });

    const response = await handleAdvertRequest(advertRequest('  '), dependencies);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_request', reason: 'info is empty.' });
    expect(store.keys()).toEqual([]);
    expect(dependencies.writeAdvert).not.toHaveBeenCalled();
  });

  it('refuses a request with no visitor id', async () => {
    const response = await handleAdvertRequest(advertRequest('Teacher', null), dependenciesWith());

    expect(response.status).toBe(400);
  });

  it('refuses the 21st advert of the day with 429 and when to come back', async () => {
    const dependencies = dependenciesWith();
    for (let count = 0; count < 20; count++) await handleAdvertRequest(advertRequest(), dependencies);

    const response = await handleAdvertRequest(advertRequest(), dependencies);

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'limit_reached' });
    expect(response.headers.get('retry-after')).toBe('43200');
    expect(dependencies.writeAdvert).toHaveBeenCalledTimes(20);
  });

  it('limits callers whose address is unknown together', async () => {
    const dependencies = dependenciesWith({
      addressOf: () => undefined,
      limits: { perVisitor: 20, perAddress: 1, total: 500 },
    });
    await handleAdvertRequest(advertRequest(), dependencies);

    const otherBrowser = advertRequest('Teacher', '11111111-2222-4333-8444-555555555555');

    expect((await handleAdvertRequest(otherBrowser, dependencies)).status).toBe(429);
  });

  it('writes nothing when the counters cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dependencies = dependenciesWith({
      store: { increment: vi.fn().mockRejectedValue(new Error('redis down')) },
    });

    const response = await handleAdvertRequest(advertRequest(), dependencies);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'unavailable' });
    expect(dependencies.writeAdvert).not.toHaveBeenCalled();
  });

  it('passes the request signal on, so writing stops when the caller goes away', async () => {
    const dependencies = dependenciesWith();
    const request = advertRequest();

    await handleAdvertRequest(request, dependencies);

    expect(dependencies.writeAdvert.mock.calls[0]?.[1]).toBe(request.signal);
  });
});
