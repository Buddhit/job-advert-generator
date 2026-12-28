import OpenAI from 'openai';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { JobAdvertInfo, StreamLine } from './advert.type.js';
import { writeAdvert } from './write-advert.js';

type Chunk = { content?: string; refusal?: string; finishReason?: string };

/** A stand-in for the OpenAI client whose stream yields the given chunks. */
function clientReturning(chunks: Chunk[]): { client: OpenAI; create: Mock } {
  const create = vi.fn(async () =>
    (async function* () {
      for (const chunk of chunks)
        yield {
          choices: [
            {
              delta: { content: chunk.content, refusal: chunk.refusal },
              finish_reason: chunk.finishReason ?? null,
            },
          ],
        };
    })(),
  );

  return { client: { chat: { completions: { create } } } as unknown as OpenAI, create };
}

/** A stand-in for the OpenAI client whose call fails. */
function clientFailingWith(error: unknown): OpenAI {
  const create = vi.fn(async () => {
    throw error;
  });

  return { chat: { completions: { create } } } as unknown as OpenAI;
}

async function linesFrom(client: OpenAI, info: JobAdvertInfo = 'Teacher'): Promise<StreamLine[]> {
  const lines: StreamLine[] = [];
  for await (const line of writeAdvert(client, 'spec-model', info, new AbortController().signal))
    lines.push(line);

  return lines;
}

describe('writeAdvert', () => {
  afterEach(() => vi.restoreAllMocks());

  it('passes the text on as it arrives and ends with done', async () => {
    const { client } = clientReturning([
      { content: '<h2>Teacher</h2>' },
      { content: '<p>Join us.</p>' },
      { finishReason: 'stop' },
    ]);

    expect(await linesFrom(client)).toEqual([
      { type: 'text', text: '<h2>Teacher</h2>' },
      { type: 'text', text: '<p>Join us.</p>' },
      { type: 'done' },
    ]);
  });

  it('asks the configured model, streaming, with a token cap and the job information as data', async () => {
    const { client, create } = clientReturning([{ finishReason: 'stop' }]);
    const signal = new AbortController().signal;

    for await (const _line of writeAdvert(client, 'spec-model', { jobTitle: 'Teacher' }, signal));

    const [request, options] = create.mock.calls[0] as [Record<string, any>, { signal: AbortSignal }];
    expect(request).toMatchObject({ model: 'spec-model', stream: true, max_completion_tokens: 4000 });
    expect(request.messages[0].role).toBe('system');
    expect(request.messages[0].content).not.toContain('Teacher');
    expect(request.messages[1]).toMatchObject({ role: 'user' });
    expect(request.messages[1].content).toContain('"jobTitle": "Teacher"');
    expect(options.signal).toBe(signal);
  });

  it.each([
    ['the token cap', [{ content: '<h2>Tea' }, { finishReason: 'length' }], 'cut_off'],
    ['a content filter', [{ finishReason: 'content_filter' }], 'refused'],
    ['a refusal', [{ refusal: 'I cannot help with that.' }, { finishReason: 'stop' }], 'refused'],
    ['a stream with no finish reason', [{ content: '<h2>Tea' }], 'unavailable'],
  ])('ends with an error when stopped by %s', async (_name, chunks, code) => {
    const { client } = clientReturning(chunks);

    expect((await linesFrom(client)).at(-1)).toEqual({ type: 'error', code });
  });

  it('ends with unavailable when OpenAI fails, and logs neither the key nor the job information', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new OpenAI.APIError(
      500,
      { message: 'key sk-spec-secret failed for Confidential head teacher role' },
      'key sk-spec-secret failed for Confidential head teacher role',
      new Headers(),
    );

    const lines = await linesFrom(clientFailingWith(failure), 'Confidential head teacher role');

    expect(lines).toEqual([{ type: 'error', code: 'unavailable' }]);
    const logText = JSON.stringify(logged.mock.calls);
    expect(logText).toContain('status 500');
    expect(logText).not.toContain('sk-spec-secret');
    expect(logText).not.toContain('Confidential');
  });
});
