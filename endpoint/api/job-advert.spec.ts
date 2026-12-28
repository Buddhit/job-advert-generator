import { afterEach, describe, expect, it, vi } from 'vitest';
import entry, { config } from './job-advert.js';

describe('api/job-advert', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('answers 503 and names the missing settings in the log when the deploy is not configured', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('OPENAI_MODEL', '');
    vi.stubEnv('LIMIT_HASH_SECRET', '');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await entry.fetch(new Request('https://endpoint.example/api/job-advert', { method: 'POST' }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'unavailable' });
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(JSON.stringify(logged.mock.calls)).toContain('OPENAI_MODEL is not set');
  });

  it('refuses invalid input before touching Redis or OpenAI when configured', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'spec-key');
    vi.stubEnv('OPENAI_MODEL', 'spec-model');
    vi.stubEnv('LIMIT_HASH_SECRET', 'spec-secret');
    vi.stubEnv('KV_REST_API_URL', 'https://redis.example');
    vi.stubEnv('KV_REST_API_TOKEN', 'spec-token');

    const response = await entry.fetch(
      new Request('https://endpoint.example/api/job-advert', { method: 'POST', body: '{"info":""}' }),
    );

    expect(response.status).toBe(400);
  });

  it('gives the function a minute to finish an advert', () => {
    expect(config).toEqual({ maxDuration: 60 });
  });
});
