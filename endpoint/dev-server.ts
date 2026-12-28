import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import OpenAI from 'openai';
import type { JobAdvertInfo, StreamLine } from './src/advert.type.js';
import { readEndpointSettings } from './src/endpoint-settings.js';
import { handleAdvertRequest } from './src/handle-advert-request.js';
import { memoryAccountStore } from './src/testing/memory-account-store.js';
import { memoryAdvertStore } from './src/testing/memory-advert-store.js';
import { memoryCounterStore } from './src/testing/memory-counter-store.js';
import { writeAdvert } from './src/write-advert.js';

/**
 * Local stand-in for Vercel: `pnpm dev` serves the endpoint on port 8787 with counters in
 * memory. Without OpenAI settings it streams a fixed advert and spends nothing; with
 * OPENAI_API_KEY, OPENAI_MODEL and LIMIT_HASH_SECRET set in the shell it calls the model.
 */
const PORT = 8787;
const SAMPLE_ADVERT = [
  '<p>We are looking for a Year 4 class teacher to join our two form entry primary school in Leeds, ',
  'covering a maternity leave on a full-time basis.</p>',
  '<p><strong>What you will do</strong></p>',
  '<ul><li>Plan and teach engaging lessons across the Year 4 curriculum</li>',
  '<li>Lead on <strong>English</strong> and <strong>Maths</strong> for your class</li>',
  '<li>Work closely with your parallel class teacher and support staff</li></ul>',
  '<p><strong>What we are looking for</strong></p>',
  '<ul><li>Qualified Teacher Status</li><li>Experience of teaching in Key Stage 2</li></ul>',
  '<p><strong>How to apply</strong></p>',
  '<p>Salary: [Salary]. Closing date: [Closing date]. Apply through [How to apply].</p>',
];

/**
 * @description Streams the fixed advert a piece at a time, as the model would.
 * @param _info Ignored: the sample does not depend on the job information.
 * @param signal Stops the stream when the caller goes away.
 * @returns The advert's lines.
 */
async function* writeSampleAdvert(_info: JobAdvertInfo, signal: AbortSignal): AsyncGenerator<StreamLine> {
  for (const text of SAMPLE_ADVERT) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (signal.aborted) return;

    yield { type: 'text', text };
  }
  yield { type: 'done' };
}

const result = readEndpointSettings(process.env);
const client = result.ok ? new OpenAI({ apiKey: result.settings.openAiApiKey }) : undefined;
const store = memoryCounterStore();
const adverts = memoryAdvertStore();
const accounts = memoryAccountStore();

createServer(async (incoming, outgoing) => {
  const hasBody = incoming.method !== 'GET' && incoming.method !== 'HEAD' && incoming.method !== 'OPTIONS';
  const request = new Request(`http://localhost:${PORT}${incoming.url ?? '/'}`, {
    method: incoming.method,
    headers: incoming.headers as Record<string, string>,
    body: hasBody ? (Readable.toWeb(incoming) as ReadableStream) : undefined,
    duplex: 'half',
  } as RequestInit);

  const response = await handleAdvertRequest(request, {
    store,
    adverts,
    accounts,
    model: result.ok ? result.settings.model : 'sample',
    limits: result.ok ? result.settings.limits : { perAddress: 100, total: 500 },
    hashSecret: result.ok ? result.settings.hashSecret : 'local-development',
    addressOf: () => incoming.socket.remoteAddress,
    writeAdvert:
      result.ok && client
        ? (info, signal) => writeAdvert(client, result.settings.model, info, signal)
        : writeSampleAdvert,
    now: () => new Date(),
  });

  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body) return void outgoing.end();

  Readable.fromWeb(response.body as never).pipe(outgoing);
}).listen(PORT, () => {
  console.log(`Job advert endpoint on http://localhost:${PORT}/api/job-advert`);
  console.log(result.ok ? `Calling OpenAI model ${result.settings.model}.` : 'Streaming a sample advert. OpenAI is not called.');
});
