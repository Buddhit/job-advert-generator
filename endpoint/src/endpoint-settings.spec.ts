import { describe, expect, it } from 'vitest';
import { readEndpointSettings } from './endpoint-settings.js';

const COMPLETE = {
  OPENAI_API_KEY: 'spec-key',
  OPENAI_MODEL: 'spec-model',
  LIMIT_HASH_SECRET: 'spec-secret',
};

describe('readEndpointSettings', () => {
  it('uses 20, 100 and 500 a day when no limits are set', () => {
    expect(readEndpointSettings(COMPLETE)).toEqual({
      ok: true,
      settings: {
        openAiApiKey: 'spec-key',
        model: 'spec-model',
        hashSecret: 'spec-secret',
        limits: { perVisitor: 20, perAddress: 100, total: 500 },
      },
    });
  });

  it('reads limits that are set', () => {
    const result = readEndpointSettings({
      ...COMPLETE,
      DAILY_VISITOR_LIMIT: '5',
      DAILY_ADDRESS_LIMIT: '10',
      DAILY_TOTAL_LIMIT: '50',
    });

    expect(result).toMatchObject({
      ok: true,
      settings: { limits: { perVisitor: 5, perAddress: 10, total: 50 } },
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

  it.each(['0', '-1', '2.5', 'many'])('refuses %j as a limit', (value) => {
    expect(readEndpointSettings({ ...COMPLETE, DAILY_TOTAL_LIMIT: value })).toEqual({
      ok: false,
      problems: ['DAILY_TOTAL_LIMIT must be a whole number above 0'],
    });
  });

  it('never puts a value in a problem', () => {
    const result = readEndpointSettings({ ...COMPLETE, OPENAI_MODEL: ' ', DAILY_TOTAL_LIMIT: 'x' });

    expect(JSON.stringify(result)).not.toContain('spec-key');
  });
});
