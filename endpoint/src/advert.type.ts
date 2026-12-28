/** Whatever the consumer knows about the job: a sentence, or an object in their own shape. */
export type JobAdvertInfo = string | { [key: string]: unknown };

export type StreamErrorCode = 'refused' | 'cut_off' | 'unavailable';

/** One line of the endpoint's reply. The reply always ends with `done` or `error`. */
export type StreamLine =
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'error'; code: StreamErrorCode };
