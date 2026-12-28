import { describe, expect, it } from 'vitest';
import { sanitiseAdvertHtml } from './advert-html';

// Runs in the browser project: the sanitiser needs a real DOM.
describe('sanitiseAdvertHtml', () => {
  it('keeps the tags an advert uses', () => {
    const advert =
      '<h2>Teacher</h2><h3>The role</h3><p>A <strong>great</strong> <em>team</em>.</p><ul><li>Plan</li></ul><ol><li>Apply</li></ol>';

    expect(sanitiseAdvertHtml(advert)).toBe(advert);
  });

  it('removes scripts with their content', () => {
    expect(sanitiseAdvertHtml('<p>Hello</p><script>steal()</script>')).toBe('<p>Hello</p>');
  });

  it('removes every attribute, event handlers included', () => {
    expect(sanitiseAdvertHtml('<h2 onclick="steal()" class="x" style="color:red">Teacher</h2>')).toBe(
      '<h2>Teacher</h2>',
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

  it('closes tags left open by a half-written advert', () => {
    expect(sanitiseAdvertHtml('<h2>Teacher</h2><p>Join')).toBe('<h2>Teacher</h2><p>Join</p>');
  });

  it('leaves out a tag that has only partly arrived', () => {
    expect(sanitiseAdvertHtml('<p>Join us</p><h')).toBe('<p>Join us</p>');
    expect(sanitiseAdvertHtml('<p>Join us</p><img src="x" onerror="ste')).toBe('<p>Join us</p>');
  });
});
