import { Redis } from '@upstash/redis';
import { ipAddress } from '@vercel/functions';
import OpenAI from 'openai';
import type { CounterStore } from '../src/daily-limit.js';
import { readEndpointSettings } from '../src/endpoint-settings.js';
import { handleAdvertRequest } from '../src/handle-advert-request.js';
import { writeAdvert } from '../src/write-advert.js';

export const config = { maxDuration: 60 };

/**
 * @description Counters in Upstash Redis. The connection comes from the variables the Vercel
 * integration adds to the project.
 * @returns A counter store.
 */
function redisCounterStore(): CounterStore {
  const redis = Redis.fromEnv();

  return {
    async increment(key, expirySeconds) {
      const count = await redis.incr(key);
      if (count === 1) await redis.expire(key, expirySeconds);

      return count;
    },
  };
}

export default {
  /**
   * @description Vercel's entry point for `/api/job-advert`.
   * @param request The incoming request.
   * @returns The endpoint's response, or 503 when the deploy's settings are incomplete.
   */
  async fetch(request: Request): Promise<Response> {
    const result = readEndpointSettings(process.env);
    if (!result.ok) {
      console.error('Job advert endpoint is not configured:', result.problems.join('; '));
      return Response.json(
        { error: 'unavailable' },
        { status: 503, headers: { 'Access-Control-Allow-Origin': '*' } },
      );
    }

    const { settings } = result;
    const client = new OpenAI({ apiKey: settings.openAiApiKey });

    return handleAdvertRequest(request, {
      store: redisCounterStore(),
      limits: settings.limits,
      hashSecret: settings.hashSecret,
      addressOf: ipAddress,
      writeAdvert: (info, signal) => writeAdvert(client, settings.model, info, signal),
      now: () => new Date(),
    });
  },
};
