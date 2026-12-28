import { describe, expect, it } from 'vitest';
import { sanitiseAdvertHtml } from './advert-html';

// Runs in the browser project: the sanitiser needs a real DOM.
describe('sanitiseAdvertHtml', () => {
  it('keeps the tags an advert uses', () => {
    const advert =
      '<p>Teacher</p><p><u>The role</u></p><p>A <strong>great</strong> <em>team</em>.</p><ul><li>Plan</li></ul><ol><li>Apply</li></ol>';

    expect(sanitiseAdvertHtml(advert)).toBe(advert);
  });

  it('removes scripts with their content', () => {
    expect(sanitiseAdvertHtml('<p>Hello</p><script>steal()</script>')).toBe('<p>Hello</p>');
  });

  it('removes every attribute, event handlers included', () => {
    expect(sanitiseAdvertHtml('<p onclick="steal()" class="x" style="color:red">Teacher</p>')).toBe(
      '<p>Teacher</p>',
    );
  });

  it('removes links and images but keeps link text', () => {
    const html = '<p><a href="javascript:steal()">Apply</a><img src="x" onerror="steal()"></p>';

    expect(sanitiseAdvertHtml(html)).toBe('<p>Apply</p>');
  });

  it('removes tags outside the list, such as iframes, forms and styles', () => {
    const html = '<iframe src="https://example.com"></iframe><form><input></form><style>p{}</style><p>Hi</p>';

    expect(sanitiseAdvertHtml(html)).toBe('<p>Hi</p>');
  });

  it('turns a heading into a bold paragraph', () => {
    expect(sanitiseAdvertHtml('<h3 class="x">The role</h3><p>Teach.</p><H2>Apply</H2>')).toBe(
      '<p><strong>The role</strong></p><p>Teach.</p><p><strong>Apply</strong></p>',
    );
  });

  it('removes line breaks around paragraphs and lists but keeps spaces between words', () => {
    const html = '<p>A <strong>great</strong> <em>team</em>.</p>\n\n<ul>\n  <li>Plan</li>\n  <li>Teach</li>\n</ul>\n';

    expect(sanitiseAdvertHtml(html)).toBe(
      '<p>A <strong>great</strong> <em>team</em>.</p><ul><li>Plan</li><li>Teach</li></ul>',
    );
  });

  it('closes tags left open by a half-written advert', () => {
    expect(sanitiseAdvertHtml('<p>Teacher</p><p>Join')).toBe('<p>Teacher</p><p>Join</p>');
  });

  it('leaves out a tag that has only partly arrived', () => {
    expect(sanitiseAdvertHtml('<p>Join us</p><h')).toBe('<p>Join us</p>');
    expect(sanitiseAdvertHtml('<p>Join us</p><img src="x" onerror="ste')).toBe('<p>Join us</p>');
  });
});
