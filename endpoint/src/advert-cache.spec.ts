import { describe, expect, it } from 'vitest';
import { advertKey } from './advert-cache.js';

const MODEL = 'spec-model';
const INFO = { jobTitle: 'Art teacher', salary: 'MPS', subjects: ['Art', 'Design'] };

describe('advertKey', () => {
  it('ignores field order, capitals and spacing', () => {
    const sameJob = { subjects: ['art', 'design'], salary: 'mps', jobTitle: '  Art   Teacher ' };

    expect(advertKey(MODEL, sameJob)).toBe(advertKey(MODEL, INFO));
  });

  it.each([
    ['a changed value', { ...INFO, salary: 'UPS' }],
    ['a missing field', { jobTitle: 'Art teacher', subjects: ['Art', 'Design'] }],
    ['an extra field', { ...INFO, closingDate: '29 January 2027' }],
    ['another list order', { ...INFO, subjects: ['Design', 'Art'] }],
  ])('changes with %s', (_change, info) => {
    expect(advertKey(MODEL, info)).not.toBe(advertKey(MODEL, INFO));
  });

  it('changes with the model', () => {
    expect(advertKey('other-model', INFO)).not.toBe(advertKey(MODEL, INFO));
  });

  it('holds none of the job information', () => {
    expect(advertKey(MODEL, INFO)).toMatch(/^advert:saved:[0-9a-f]{64}$/);
  });
});
