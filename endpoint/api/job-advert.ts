import { Redis } from '@upstash/redis';
import { ipAddress } from '@vercel/functions';
import OpenAI from 'openai';
import type { AdvertStore } from '../src/advert-cache.js';
import type { CounterStore } from '../src/daily-limit.js';
import { readEndpointSettings } from '../src/endpoint-settings.js';
import { handleAdvertRequest } from '../src/handle-advert-request.js';
import type { LimitStore } from '../src/limit-settings.js';
import { writeAdvert } from '../src/write-advert.js';

export const config = { maxDuration: 60 };

/**
 * @description Counters in Upstash Redis. The connection comes from the variables the Vercel
 * integration adds to the project.
 * @param redis The Redis connection.
 * @returns A counter store.
 */
function redisCounterStore(redis: Redis): CounterStore {
  return {
    async increment(key, expirySeconds) {
      const count = await redis.incr(key);
      if (count === 1) await redis.expire(key, expirySeconds);

      return count;
    },
    async decrement(key) {
      await redis.decr(key);
    },
  };
}

/**
 * @description Finished adverts in the same Redis. Each one expires by itself.
 * @param redis The Redis connection.
 * @returns An advert store.
 */
function redisAdvertStore(redis: Redis): AdvertStore {
  return {
    async read(key) {
      return (await redis.get<string>(key)) ?? undefined;
    },
    async save(key, advert, expirySeconds) {
      await redis.set(key, advert, { ex: expirySeconds });
    },
  };
}

/**
 * @description Limits in the same Redis, as JSON records edited by hand. The README describes them.
 * @param redis The Redis connection.
 * @returns A limit store.
 */
function redisLimitStore(redis: Redis): LimitStore {
  return {
    readLimits: () => redis.get('limits'),
    readAccount: (accountId) => redis.get(`account:${accountId}`),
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
    const redis = Redis.fromEnv();

    return handleAdvertRequest(request, {
      store: redisCounterStore(redis),
      adverts: redisAdvertStore(redis),
      model: settings.model,
      limits: redisLimitStore(redis),
      hashSecret: settings.hashSecret,
      addressOf: ipAddress,
      writeAdvert: (info, signal) => writeAdvert(client, settings.model, info, signal),
      now: () => new Date(),
    });
  },
};
