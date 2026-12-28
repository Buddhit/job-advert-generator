import { describe, expect, it } from 'vitest';
import { readEndpointSettings } from './endpoint-settings.js';

const COMPLETE = {
  OPENAI_API_KEY: 'spec-key',
  OPENAI_MODEL: 'spec-model',
  LIMIT_HASH_SECRET: 'spec-secret',
};

describe('readEndpointSettings', () => {
  it('reads every setting', () => {
    expect(readEndpointSettings(COMPLETE)).toEqual({
      ok: true,
      settings: {
        openAiApiKey: 'spec-key',
        model: 'spec-model',
        hashSecret: 'spec-secret',
      },
    });
  });

  it('names every missing setting', () => {
    expect(readEndpointSettings({})).toEqual({
      ok: false,
      problems: [
        'OPENAI_API_KEY is not set',
        'OPENAI_MODEL is not set',
        'LIMIT_HASH_SECRET is not set',
      ],
    });
  });

  it('never puts a value in a problem', () => {
    const result = readEndpointSettings({ ...COMPLETE, OPENAI_MODEL: ' ' });

    expect(JSON.stringify(result)).not.toContain('spec-key');
  });
});
