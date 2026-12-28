import OpenAI from 'openai';
import { ADVERT_SYSTEM_PROMPT, buildAdvertMessage } from './advert-prompt.js';
import type { JobAdvertInfo, StreamLine } from './advert.type.js';

/** A cost cap. On reasoning models the model's own reasoning counts inside it. */
const MAX_ADVERT_TOKENS = 4000;

type FinishReason = OpenAI.Chat.Completions.ChatCompletionChunk.Choice['finish_reason'];

/**
 * @description Asks the model for a job advert and passes its text on as it arrives. Never
 * throws: a failure ends the stream with an `error` line, and only the kind of failure is
 * logged, never the key or the job information.
 * @param client OpenAI client holding the API key.
 * @param model Model id from the `OPENAI_MODEL` setting.
 * @param info What the consumer knows about the job.
 * @param signal Aborted when the caller goes away, so no more tokens are paid for.
 * @returns `text` lines, then one `done` or `error` line.
 * @example for await (const line of writeAdvert(client, model, info, request.signal)) send(line);
 */
export async function* writeAdvert(
  client: OpenAI,
  model: string,
  info: JobAdvertInfo,
  signal: AbortSignal,
): AsyncGenerator<StreamLine> {
  try {
    const chunks = await client.chat.completions.create(
      {
        model,
        stream: true,
        max_completion_tokens: MAX_ADVERT_TOKENS,
        messages: [
          { role: 'system', content: ADVERT_SYSTEM_PROMPT },
          { role: 'user', content: buildAdvertMessage(info) },
        ],
      },
      { signal },
    );

    let finishReason: FinishReason = null;
    let wasRefused = false;

    for await (const chunk of chunks) {
      const choice = chunk.choices[0];
      if (!choice) continue;

      if (choice.delta.refusal) wasRefused = true;
      if (choice.delta.content) yield { type: 'text', text: choice.delta.content };
      if (choice.finish_reason) finishReason = choice.finish_reason;
    }

    yield lastLineFor(finishReason, wasRefused);
  } catch (error) {
    console.error('Job advert could not be written:', describeFailure(error));
    yield { type: 'error', code: 'unavailable' };
  }
}

/**
 * @description Turns how the model stopped into the stream's last line.
 * @param finishReason The model's finish reason, or null when the stream ended without one.
 * @param wasRefused True when the model sent a refusal instead of an advert.
 * @returns `done` for a complete advert, otherwise the matching `error` line.
 */
function lastLineFor(finishReason: FinishReason, wasRefused: boolean): StreamLine {
  if (wasRefused || finishReason === 'content_filter') return { type: 'error', code: 'refused' };
  if (finishReason === 'length') return { type: 'error', code: 'cut_off' };
  if (finishReason === 'stop') return { type: 'done' };

  return { type: 'error', code: 'unavailable' };
}

/**
 * @description Names a failure for the server log without the request or the key.
 * @param error Whatever was thrown.
 * @returns A short description that is safe to log.
 */
function describeFailure(error: unknown): string {
  if (error instanceof OpenAI.APIUserAbortError) return 'the caller went away';
  if (error instanceof OpenAI.AuthenticationError) return 'OpenAI rejected the API key (401)';
  if (error instanceof OpenAI.RateLimitError) return 'OpenAI rate limit or quota reached (429)';
  if (error instanceof OpenAI.APIConnectionError) return 'OpenAI could not be reached';
  if (error instanceof OpenAI.APIError) return `OpenAI returned status ${error.status}`;

  return error instanceof Error ? error.name : 'unknown error';
}
