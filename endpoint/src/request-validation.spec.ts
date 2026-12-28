import { describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES, validateAdvertRequest } from './request-validation.js';

const VISITOR_ID = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';

const bodyWith = (info: unknown): string => JSON.stringify({ info });

describe('validateAdvertRequest', () => {
  it('accepts a sentence of text', () => {
    const result = validateAdvertRequest(bodyWith('Year 4 teacher, Leeds'), VISITOR_ID);

    expect(result).toEqual({
      ok: true,
      request: { info: 'Year 4 teacher, Leeds', visitorId: VISITOR_ID, fresh: false },
    });
  });

  it('accepts an object in any shape, nested included', () => {
    const info = { role: { title: 'Teacher', subjects: ['English', 'Maths'] }, fullTime: true };

    expect(validateAdvertRequest(bodyWith(info), VISITOR_ID)).toMatchObject({ ok: true });
  });

  it.each([
    ['blank text', '   '],
    ['an empty object', {}],
    ['an object with only blank values', { jobTitle: '', tags: [], extra: { note: ' ' } }],
  ])('refuses %s as empty', (_name, info) => {
    expect(validateAdvertRequest(bodyWith(info), VISITOR_ID)).toEqual({
      ok: false,
      reason: 'info is empty.',
    });
  });

  it.each([
    ['a list', ['Teacher']],
    ['a number', 42],
    ['nothing', undefined],
  ])('refuses %s as info', (_name, info) => {
    expect(validateAdvertRequest(bodyWith(info), VISITOR_ID)).toEqual({
      ok: false,
      reason: 'info must be text or an object.',
    });
  });

  it('refuses a body that is not JSON', () => {
    expect(validateAdvertRequest('{not json', VISITOR_ID)).toMatchObject({ ok: false });
  });

  it('refuses a body over the size limit', () => {
    const result = validateAdvertRequest(bodyWith('a'.repeat(MAX_BODY_BYTES)), VISITOR_ID);

    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('larger than') });
  });

  it('accepts five levels of nesting and refuses six', () => {
    const fiveLevels = { one: { two: { three: { four: { five: 'Teacher' } } } } };
    const sixLevels = { zero: fiveLevels };

    expect(validateAdvertRequest(bodyWith(fiveLevels), VISITOR_ID)).toMatchObject({ ok: true });
    expect(validateAdvertRequest(bodyWith(sixLevels), VISITOR_ID)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('nested deeper'),
    });
  });

  it.each([null, '', 'not-a-uuid', `${VISITOR_ID}\nx`])('refuses the visitor id %j', (visitorId) => {
    expect(validateAdvertRequest(bodyWith('Teacher'), visitorId)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('x-visitor-id'),
    });
  });
});
