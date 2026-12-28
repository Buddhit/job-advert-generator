import { describe, expect, it } from 'vitest';
import { readStreamLines } from './stream-lines';

describe('readStreamLines', () => {
  it('reads every complete line', () => {
    const received = '{"type":"text","text":"<h2>Teacher</h2>"}\n{"type":"done"}\n';

    expect(readStreamLines(received)).toEqual({
      lines: [{ type: 'text', text: '<h2>Teacher</h2>' }, { type: 'done' }],
      unfinished: '',
    });
  });

  it('hands back a line that has not finished arriving', () => {
    const received = '{"type":"text","text":"<h2>"}\n{"type":"te';

    expect(readStreamLines(received)).toEqual({
      lines: [{ type: 'text', text: '<h2>' }],
      unfinished: '{"type":"te',
    });
  });

  it('reads a line split across two chunks once the rest arrives', () => {
    const first = readStreamLines('{"type":"error","co');
    const second = readStreamLines(first.unfinished + 'de":"refused"}\n');

    expect(first.lines).toEqual([]);
    expect(second.lines).toEqual([{ type: 'error', code: 'refused' }]);
  });

  it('skips blank rows, rows that are not JSON and lines of an unknown type', () => {
    const received = '\nnot json\n{"type":"other"}\nnull\n{"type":"done"}\n';

    expect(readStreamLines(received).lines).toEqual([{ type: 'done' }]);
  });
});
