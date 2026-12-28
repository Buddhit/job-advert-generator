import type { StreamLine } from './advert.type';

export type LinesRead = { lines: StreamLine[]; unfinished: string };

/**
 * @description Reads the complete JSON lines out of the text received so far. The network
 * can split a line anywhere, so the unfinished end is handed back to be joined with what
 * arrives next. A line that is not valid JSON is skipped.
 * @param received Text left over from last time plus the new chunk.
 * @returns The lines that are complete, and the unfinished remainder.
 * @example const { lines, unfinished } = readStreamLines(unfinishedBefore + chunk);
 */
export function readStreamLines(received: string): LinesRead {
  const rows = received.split('\n');
  const unfinished = rows.pop() ?? '';
  const lines = rows.map(parseLine).filter((line): line is StreamLine => line !== undefined);

  return { lines, unfinished };
}

/**
 * @description Parses one row.
 * @param row One row of the reply.
 * @returns The line, or undefined when the row is blank or not a line we know.
 */
function parseLine(row: string): StreamLine | undefined {
  try {
    const parsed: unknown = JSON.parse(row);
    const type = (parsed as { type?: unknown } | null)?.type;

    return type === 'text' || type === 'done' || type === 'error' ? (parsed as StreamLine) : undefined;
  } catch {
    return undefined;
  }
}
