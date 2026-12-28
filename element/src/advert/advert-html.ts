import DOMPurify from 'dompurify';

/** What a basic rich text editor offers: bold, italic, underline and lists. No headings. */
const ALLOWED_TAGS = ['p', 'ul', 'ol', 'li', 'strong', 'em', 'u'];

/** Editors such as Summernote read a line break between tags as content, which breaks their list buttons. */
const SPACE_AROUND_BLOCKS = /\s*(<\/?(?:p|ul|ol|li)>)\s*/g;

/**
 * @description Makes the model's HTML safe to show and to hand to the consumer: only the
 * advert's tags survive, with no attributes. A heading, which the model is told not to use,
 * becomes a bold paragraph so it still reads as one. A tag still arriving at the end of a
 * half-written advert is left out until it is complete. Space around paragraphs and lists goes.
 * @param html HTML from the endpoint, possibly unfinished.
 * @returns HTML holding only p, ul, ol, li, strong, em and u.
 * @example sanitiseAdvertHtml('<p onclick="steal()">Teacher</p><script>steal()</script>');
 */
export function sanitiseAdvertHtml(html: string): string {
  const withoutUnfinishedTag = html.replace(/<[^>]*$/, '');
  const withoutHeadings = withoutUnfinishedTag
    .replace(/<h[1-6]\b[^>]*>/gi, '<p><strong>')
    .replace(/<\/h[1-6]\s*>/gi, '</strong></p>');

  return DOMPurify.sanitize(withoutHeadings, { ALLOWED_TAGS, ALLOWED_ATTR: [] }).replace(SPACE_AROUND_BLOCKS, '$1');
}
