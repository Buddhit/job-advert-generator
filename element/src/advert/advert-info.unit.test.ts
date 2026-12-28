import { describe, expect, it } from 'vitest';
import { MAX_REQUEST_BYTES, readAdvertInfo } from './advert-info';

describe('readAdvertInfo', () => {
  it('passes an object on as it is, whatever its shape', () => {
    const info = { role: { title: 'Teacher' }, subjects: ['English', 'Maths'] };

    expect(readAdvertInfo(info)).toEqual({ ok: true, info });
  });

  it('reads attribute text holding a JSON object as the object', () => {
    expect(readAdvertInfo('{"jobTitle":"Teacher"}')).toEqual({ ok: true, info: { jobTitle: 'Teacher' } });
  });

  it('keeps plain text as text, trimmed', () => {
    expect(readAdvertInfo('  Year 4 teacher, Leeds ')).toEqual({ ok: true, info: 'Year 4 teacher, Leeds' });
  });

  it('keeps text that is JSON but not an object as text', () => {
    expect(readAdvertInfo('42')).toEqual({ ok: true, info: '42' });
  });

  it.each([undefined, null, '', '   ', {}, '{}', [], 42])('treats %j as empty', (value) => {
    expect(readAdvertInfo(value)).toEqual({ ok: false, problem: 'empty' });
  });

  it('refuses job information the endpoint would refuse for size', () => {
    expect(readAdvertInfo('a'.repeat(MAX_REQUEST_BYTES))).toEqual({ ok: false, problem: 'too_large' });
  });
});
