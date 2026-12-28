import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { StreamLine } from './advert.type.js';
import { handleAdvertRequest, type AdvertDependencies } from './handle-advert-request.js';
import { memoryAccountStore } from './testing/memory-account-store.js';
import { memoryAdvertStore } from './testing/memory-advert-store.js';
import { memoryCounterStore } from './testing/memory-counter-store.js';

const URL = 'https://endpoint.example/api/job-advert';
const ACCOUNT_ID = '1001';
const ADVERT: StreamLine[] = [
  { type: 'text', text: '<h2>Teacher</h2>' },
  { type: 'text', text: '<p>Join us.</p>' },
  { type: 'done' },
];

function dependenciesWith(overrides: Partial<AdvertDependencies> = {}): AdvertDependencies & { writeAdvert: Mock } {
  return {
    store: memoryCounterStore(),
    adverts: memoryAdvertStore(),
    accounts: memoryAccountStore(),
    model: 'spec-model',
    limits: { perAddress: 100, total: 500 },
    hashSecret: 'spec-secret',
    addressOf: () => '203.0.113.7',
    writeAdvert: vi.fn(async function* () {
      yield* ADVERT;
    }),
    now: () => new Date('2026-12-28T12:00:00Z'),
    ...overrides,
  } as AdvertDependencies & { writeAdvert: Mock };
}

function advertRequest(
  info: unknown = { jobTitle: 'Teacher' },
  { accountId = ACCOUNT_ID, fresh }: { accountId?: string | null; fresh?: unknown } = {},
): Request {
  return new Request(URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ info, accountId, fresh }),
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
    expect(response.headers.get('access-control-allow-headers')).toBe('content-type');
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

  it('refuses a request with no account id', async () => {
    const response = await handleAdvertRequest(advertRequest('Teacher', { accountId: null }), dependenciesWith());

    expect(response.status).toBe(400);
  });

  it('adds an account with 20 a day on its first advert', async () => {
    const accounts = memoryAccountStore();

    await handleAdvertRequest(advertRequest(), dependenciesWith({ accounts }));

    expect(await accounts.read(ACCOUNT_ID)).toEqual({ dailyLimit: 20 });
  });

  it('does not add an account whose request is refused', async () => {
    const accounts = memoryAccountStore();
    const dependencies = dependenciesWith({ accounts, limits: { perAddress: 1, total: 500 } });
    await handleAdvertRequest(advertRequest(), dependencies);

    const response = await handleAdvertRequest(advertRequest('Head teacher', { accountId: 'made-up' }), dependencies);

    expect(response.status).toBe(429);
    expect(await accounts.read('made-up')).toBeUndefined();
  });

  it('gives each account its own limit', async () => {
    const dependencies = dependenciesWith({ accounts: memoryAccountStore({ [ACCOUNT_ID]: { dailyLimit: 0 } }) });

    const stopped = await handleAdvertRequest(advertRequest(), dependencies);
    const other = await handleAdvertRequest(advertRequest(undefined, { accountId: '1002' }), dependencies);

    expect(stopped.status).toBe(429);
    expect(other.status).toBe(200);
  });

  it('sends a saved advert even to an account that has used its limit', async () => {
    const dependencies = dependenciesWith({ accounts: memoryAccountStore({ [ACCOUNT_ID]: { dailyLimit: 1 } }) });
    await (await handleAdvertRequest(advertRequest(), dependencies)).text();

    expect((await handleAdvertRequest(advertRequest('Head teacher'), dependencies)).status).toBe(429);
    expect((await handleAdvertRequest(advertRequest(), dependencies)).status).toBe(200);
    expect(dependencies.writeAdvert).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when accounts cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dependencies = dependenciesWith({
      accounts: { read: vi.fn().mockRejectedValue(new Error('redis down')), add: vi.fn() },
    });

    expect((await handleAdvertRequest(advertRequest(), dependencies)).status).toBe(503);
    expect(dependencies.writeAdvert).not.toHaveBeenCalled();
  });

  it('refuses the 21st advert of the day with 429 and when to come back', async () => {
    const dependencies = dependenciesWith();
    for (let count = 0; count < 20; count++) await handleAdvertRequest(advertRequest(`Teacher ${count}`), dependencies);

    const response = await handleAdvertRequest(advertRequest(), dependencies);

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'limit_reached' });
    expect(response.headers.get('retry-after')).toBe('43200');
    expect(dependencies.writeAdvert).toHaveBeenCalledTimes(20);
  });

  it('limits callers whose address is unknown together', async () => {
    const dependencies = dependenciesWith({
      addressOf: () => undefined,
      limits: { perAddress: 1, total: 500 },
    });
    await handleAdvertRequest(advertRequest(), dependencies);

    expect((await handleAdvertRequest(advertRequest('Head teacher'), dependencies)).status).toBe(429);
  });

  it('writes nothing when the counters cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dependencies = dependenciesWith({
      store: { increment: vi.fn().mockRejectedValue(new Error('redis down')), decrement: vi.fn() },
    });

    const response = await handleAdvertRequest(advertRequest(), dependencies);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'unavailable' });
    expect(dependencies.writeAdvert).not.toHaveBeenCalled();
  });

  it('sends the saved advert for the same job information, without counting or calling the model', async () => {
    const dependencies = dependenciesWith({ limits: { perAddress: 1, total: 1 } });
    await (await handleAdvertRequest(advertRequest({ jobTitle: 'Teacher', salary: 'MPS' }), dependencies)).text();

    const response = await handleAdvertRequest(advertRequest({ salary: 'MPS', jobTitle: 'teacher ' }), dependencies);

    expect(response.status).toBe(200);
    const lines = (await response.text()).trim().split('\n').map((line) => JSON.parse(line));
    expect(lines).toEqual([{ type: 'text', text: '<h2>Teacher</h2><p>Join us.</p>' }, { type: 'done' }]);
    expect(dependencies.writeAdvert).toHaveBeenCalledTimes(1);
  });

  it('writes and counts a new advert when a fresh one is asked for', async () => {
    const dependencies = dependenciesWith({ accounts: memoryAccountStore({ [ACCOUNT_ID]: { dailyLimit: 2 } }) });
    await (await handleAdvertRequest(advertRequest(), dependencies)).text();

    const fresh = await handleAdvertRequest(advertRequest(undefined, { fresh: true }), dependencies);
    const overLimit = await handleAdvertRequest(advertRequest(undefined, { fresh: true }), dependencies);

    expect(fresh.status).toBe(200);
    expect(overLimit.status).toBe(429);
    expect(dependencies.writeAdvert).toHaveBeenCalledTimes(2);
  });

  it('does not save an advert that was cut off', async () => {
    const dependencies = dependenciesWith({
      writeAdvert: vi.fn(async function* (): AsyncGenerator<StreamLine> {
        yield { type: 'text', text: '<p>Tea' };
        yield { type: 'error', code: 'cut_off' };
      }),
    });
    await (await handleAdvertRequest(advertRequest(), dependencies)).text();

    await handleAdvertRequest(advertRequest(), dependencies);

    expect(dependencies.writeAdvert).toHaveBeenCalledTimes(2);
  });

  it('still writes the advert when saved adverts cannot be read or saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = vi.fn().mockRejectedValue(new Error('redis down'));

    const response = await handleAdvertRequest(
      advertRequest(),
      dependenciesWith({ adverts: { read: failing, save: failing } }),
    );

    expect(response.status).toBe(200);
    expect((await response.text()).trim().endsWith('{"type":"done"}')).toBe(true);
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it('refuses a fresh value that is not true or false', async () => {
    const response = await handleAdvertRequest(advertRequest('Teacher', { fresh: 'yes' }), dependenciesWith());

    expect(response.status).toBe(400);
  });

  it('passes the request signal on, so writing stops when the caller goes away', async () => {
    const dependencies = dependenciesWith();
    const request = advertRequest();

    await handleAdvertRequest(request, dependencies);

    expect(dependencies.writeAdvert.mock.calls[0]?.[1]).toBe(request.signal);
  });
});
