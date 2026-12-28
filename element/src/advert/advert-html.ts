import DOMPurify from 'dompurify';

const ALLOWED_TAGS = ['h2', 'h3', 'p', 'ul', 'ol', 'li', 'strong', 'em'];

/**
 * @description Makes the model's HTML safe to show and to hand to the consumer: only the
 * advert's tags survive, with no attributes. A tag still arriving at the end of a
 * half-written advert is left out until it is complete.
 * @param html HTML from the endpoint, possibly unfinished.
 * @returns HTML holding only h2, h3, p, ul, ol, li, strong and em.
 * @example sanitiseAdvertHtml('<h2 onclick="steal()">Teacher</h2><script>steal()</script>');
 */
export function sanitiseAdvertHtml(html: string): string {
  const withoutUnfinishedTag = html.replace(/<[^>]*$/, '');

  return DOMPurify.sanitize(withoutUnfinishedTag, { ALLOWED_TAGS, ALLOWED_ATTR: [] });
}
