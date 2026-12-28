/** Whatever the consumer knows about the job: a sentence, or an object in their own shape. */
export type JobAdvertInfo = string | { [key: string]: unknown };

/** One line of the endpoint's reply. */
export type StreamLine =
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'error'; code: 'refused' | 'cut_off' | 'unavailable' };

/** Why an advert was not written. */
export type AdvertProblem =
  | 'limit_reached'
  | 'invalid_request'
  | 'unknown_integration'
  | 'refused'
  | 'cut_off'
  | 'unavailable';

/** How writing ended. `cancelled` means the user closed the popup. */
export type WritingOutcome = 'done' | 'cancelled' | AdvertProblem;

export type WriterStatus = 'idle' | 'writing' | 'done' | 'problem';
