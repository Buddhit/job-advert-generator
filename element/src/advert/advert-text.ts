import type { AdvertProblem } from './advert.type';

/** Every sentence the element shows. */
export const ADVERT_TEXT = {
  open: 'Write job advert',
  heading: 'Job advert',
  writing: 'Writing the job advert…',
  finished: 'The job advert is ready.',
  insert: 'Insert',
  close: 'Close',
  retry: 'Try again',
  writeAgain: 'Write again',
  problems: {
    limit_reached: 'Today’s limit of job adverts has been reached. Please try again tomorrow.',
    invalid_request: 'There is not enough job information to write an advert.',
    unknown_integration: 'This website is not set up to write job adverts.',
    refused: 'An advert could not be written from this job information.',
    cut_off: 'The advert was too long to finish. Please try again.',
    unavailable: 'The job advert writer is not available right now. Please try again shortly.',
  } satisfies Record<AdvertProblem, string>,
};
