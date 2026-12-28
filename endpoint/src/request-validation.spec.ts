import { describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES, validateAdvertRequest } from './request-validation.js';

const INTEGRATION_KEY = 'jag_0f8c2b7e4d5a4c1f9e3b6a7d8c9e0f1a';

const bodyWith = (info: unknown): string => JSON.stringify({ info, integrationKey: INTEGRATION_KEY });

describe('validateAdvertRequest', () => {
  it('accepts a sentence of text', () => {
    const result = validateAdvertRequest(bodyWith('Year 4 teacher, Leeds'));

    expect(result).toEqual({
      ok: true,
      request: { info: 'Year 4 teacher, Leeds', integrationKey: INTEGRATION_KEY, fresh: false },
    });
  });

  it('accepts an object in any shape, nested included', () => {
    const info = { role: { title: 'Teacher', subjects: ['English', 'Maths'] }, fullTime: true };

    expect(validateAdvertRequest(bodyWith(info))).toMatchObject({ ok: true });
  });

  it.each([
    ['blank text', '   '],
    ['an empty object', {}],
    ['an object with only blank values', { jobTitle: '', tags: [], extra: { note: ' ' } }],
  ])('refuses %s as empty', (_name, info) => {
    expect(validateAdvertRequest(bodyWith(info))).toEqual({
      ok: false,
      reason: 'info is empty.',
    });
  });

  it.each([
    ['a list', ['Teacher']],
    ['a number', 42],
    ['nothing', undefined],
  ])('refuses %s as info', (_name, info) => {
    expect(validateAdvertRequest(bodyWith(info))).toEqual({
      ok: false,
      reason: 'info must be text or an object.',
    });
  });

  it('refuses a body that is not JSON', () => {
    expect(validateAdvertRequest('{not json')).toMatchObject({ ok: false });
  });

  it('refuses a body over the size limit', () => {
    const result = validateAdvertRequest(bodyWith('a'.repeat(MAX_BODY_BYTES)));

    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('larger than') });
  });

  it('accepts five levels of nesting and refuses six', () => {
    const fiveLevels = { one: { two: { three: { four: { five: 'Teacher' } } } } };
    const sixLevels = { zero: fiveLevels };

    expect(validateAdvertRequest(bodyWith(fiveLevels))).toMatchObject({ ok: true });
    expect(validateAdvertRequest(bodyWith(sixLevels))).toMatchObject({
      ok: false,
      reason: expect.stringContaining('nested deeper'),
    });
  });

  it.each([undefined, '', 42, 'jag key', 'a'.repeat(101)])('refuses the integration key %j', (integrationKey) => {
    expect(validateAdvertRequest(JSON.stringify({ info: 'Teacher', integrationKey }))).toMatchObject({
      ok: false,
      reason: expect.stringContaining('integrationKey'),
    });
  });
});
