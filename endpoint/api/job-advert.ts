import { Redis } from '@upstash/redis';
import { ipAddress } from '@vercel/functions';
import OpenAI from 'openai';
import type { AccountStore } from '../src/account.js';
import type { AdvertStore } from '../src/advert-cache.js';
import type { CounterStore } from '../src/daily-limit.js';
import { readEndpointSettings } from '../src/endpoint-settings.js';
import { handleAdvertRequest } from '../src/handle-advert-request.js';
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
 * @description Accounts in the same Redis, one JSON record each, with no expiry.
 * @param redis The Redis connection.
 * @returns An account store.
 */
function redisAccountStore(redis: Redis): AccountStore {
  return {
    read: (accountId) => redis.get(`account:${accountId}`),
    async add(accountId, account) {
      // nx: never replace a limit that was edited by hand.
      await redis.set(`account:${accountId}`, account, { nx: true });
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
    const redis = Redis.fromEnv();

    return handleAdvertRequest(request, {
      store: redisCounterStore(redis),
      adverts: redisAdvertStore(redis),
      accounts: redisAccountStore(redis),
      model: settings.model,
      limits: settings.limits,
      hashSecret: settings.hashSecret,
      addressOf: ipAddress,
      writeAdvert: (info, signal) => writeAdvert(client, settings.model, info, signal),
      now: () => new Date(),
    });
  },
};
