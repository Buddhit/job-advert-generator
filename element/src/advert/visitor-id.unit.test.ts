import { describe, expect, it } from 'vitest';
import { visitorIdFrom } from './visitor-id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const items = new Map<string, string>();

  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
  };
}

describe('visitorIdFrom', () => {
  it('creates a UUID on the first visit', () => {
    const storage = memoryStorage();

    expect(visitorIdFrom(() => storage)).toMatch(UUID);
  });

  it('gives the same id on later visits', () => {
    const storage = memoryStorage();

    expect(visitorIdFrom(() => storage)).toBe(visitorIdFrom(() => storage));
  });

  it('still gives an id when reading from storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => undefined,
    };

    expect(visitorIdFrom(() => blocked)).toMatch(UUID);
  });

  it('still gives an id when the browser refuses access to storage itself', () => {
    const refused = () => {
      throw new DOMException('Access is denied', 'SecurityError');
    };

    expect(visitorIdFrom(refused)).toMatch(UUID);
  });
});
