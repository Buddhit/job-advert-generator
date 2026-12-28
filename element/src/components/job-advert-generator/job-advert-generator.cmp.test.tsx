import { afterEach, describe, expect, h, it, render, vi, type Mock } from '@stencil/vitest';

const ENDPOINT = 'https://endpoint.example/api/job-advert';
const ACCOUNT_ID = '1001';
const INFO = { jobTitle: 'Year 4 class teacher', location: 'Leeds' };

type Reply = { response: Response; send: (line: object) => void; end: () => void };

/** A reply the spec feeds line by line, as the endpoint streams it. */
function openReply(): Reply {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (created) => void (controller = created) });

  return {
    response: new Response(body, { status: 200 }),
    send: (line) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)),
    end: () => controller.close(),
  };
}

function stubFetch(reply: (options: RequestInit) => Response | Promise<Response>): Mock {
  const fetchMock = vi.fn((_address: string, options: RequestInit) => Promise.resolve(reply(options)));
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

async function renderGenerator(info: unknown = INFO, accountId: string | undefined = ACCOUNT_ID) {
  const page = await render(<job-advert-generator endpoint={ENDPOINT} accountId={accountId} info={info as never}></job-advert-generator>);
  const find = <ElementType extends HTMLElement>(name: string): ElementType | null =>
    page.root.shadowRoot!.querySelector<ElementType>(`[data-testid="job-advert-generator-${name}"]`);

  return {
    root: page.root as HTMLElement,
    openButton: () => find<HTMLButtonElement>('open-button')!,
    insertButton: () => find<HTMLButtonElement>('insert-button')!,
    closeButton: () => find<HTMLButtonElement>('close-button')!,
    retryButton: () => find<HTMLButtonElement>('retry-button'),
    writeAgainButton: () => find<HTMLButtonElement>('write-again-button'),
    advert: () => find<HTMLElement>('advert-region')!,
    status: () => find<HTMLElement>('status-text')!.textContent,
    dialog: () => page.root.shadowRoot!.querySelector('dialog')!,
    /** Lets the stream reader and the component catch up. */
    settle: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await page.waitForChanges();
    },
  };
}

describe('job-advert-generator', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('disables the button until there is job information', async () => {
    const generator = await renderGenerator('');

    expect(generator.openButton().disabled).toBe(true);
    expect(generator.dialog().open).toBe(false);
  });

  it('opens from the page\'s own button when one is given in the trigger slot', async () => {
    const reply = openReply();
    const fetchMock = stubFetch(() => reply.response);
    const page = await render(
      <job-advert-generator endpoint={ENDPOINT} accountId={ACCOUNT_ID} info={INFO as never}>
        <a slot="trigger" href="javascript:void(0);" data-testid="own-trigger-link">
          Write it for me
        </a>
      </job-advert-generator>,
    );

    page.root.querySelector<HTMLElement>('[data-testid="own-trigger-link"]')!.click();
    await page.waitForChanges();

    expect(page.root.shadowRoot!.querySelector('dialog')!.open).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(page.root.classList.contains('job-advert-generator--disabled')).toBe(false);
  });

  it('ignores the page\'s own button and marks itself disabled without job information', async () => {
    const fetchMock = stubFetch(() => new Response(''));
    const page = await render(
      <job-advert-generator endpoint={ENDPOINT} accountId={ACCOUNT_ID} info={'' as never}>
        <a slot="trigger" href="javascript:void(0);" data-testid="own-trigger-link">
          Write it for me
        </a>
      </job-advert-generator>,
    );

    page.root.querySelector<HTMLElement>('[data-testid="own-trigger-link"]')!.click();
    await page.waitForChanges();

    expect(page.root.shadowRoot!.querySelector('dialog')!.open).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(page.root.classList.contains('job-advert-generator--disabled')).toBe(true);
  });

  it('opens the popup and starts writing when the button is clicked', async () => {
    const reply = openReply();
    const fetchMock = stubFetch(() => reply.response);
    const generator = await renderGenerator();

    generator.openButton().click();
    await generator.settle();

    expect(generator.dialog().open).toBe(true);
    expect(generator.status()).toBe('Writing the job advert…');
    expect(generator.insertButton().disabled).toBe(true);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({ info: INFO, accountId: ACCOUNT_ID });
  });

  it('shows the advert as it arrives and enables Insert when it is finished', async () => {
    const reply = openReply();
    stubFetch(() => reply.response);
    const generator = await renderGenerator();
    generator.openButton().click();

    reply.send({ type: 'text', text: '<p>Year 4 Class Teacher</p>' });
    await generator.settle();

    expect(generator.advert().innerHTML).toBe('<p>Year 4 Class Teacher</p>');
    expect(generator.insertButton().disabled).toBe(true);

    reply.send({ type: 'text', text: '<p>Join our school in Leeds.</p>' });
    reply.send({ type: 'done' });
    await generator.settle();

    expect(generator.advert().innerHTML).toBe('<p>Year 4 Class Teacher</p><p>Join our school in Leeds.</p>');
    expect(generator.status()).toBe('The job advert is ready.');
    expect(generator.insertButton().disabled).toBe(false);
  });

  it('fires advertInserted with the HTML and closes when Insert is clicked', async () => {
    const reply = openReply();
    stubFetch(() => reply.response);
    const generator = await renderGenerator();
    const inserted = vi.fn();
    generator.root.addEventListener('advertInserted', (event) => inserted((event as CustomEvent).detail));
    generator.openButton().click();
    reply.send({ type: 'text', text: '<p>Teacher</p>' });
    reply.send({ type: 'done' });
    await generator.settle();

    generator.insertButton().click();
    await generator.settle();

    expect(inserted).toHaveBeenCalledWith({ html: '<p>Teacher</p>' });
    expect(generator.dialog().open).toBe(false);
  });

  it('never shows or hands over unsafe HTML', async () => {
    const reply = openReply();
    stubFetch(() => reply.response);
    const generator = await renderGenerator();
    const inserted = vi.fn();
    generator.root.addEventListener('advertInserted', (event) => inserted((event as CustomEvent).detail));
    generator.openButton().click();
    reply.send({ type: 'text', text: '<p onclick="steal()">Teacher</p><script>steal()</script><img src=x onerror="steal()">' });
    reply.send({ type: 'done' });
    await generator.settle();

    expect(generator.advert().innerHTML).toBe('<p>Teacher</p>');

    generator.insertButton().click();

    expect(inserted).toHaveBeenCalledWith({ html: '<p>Teacher</p>' });
  });

  it('stops the request when the popup is closed while writing', async () => {
    const reply = openReply();
    let signal: AbortSignal | undefined;
    stubFetch((options) => {
      signal = options.signal ?? undefined;
      return reply.response;
    });
    const generator = await renderGenerator();
    generator.openButton().click();
    await generator.settle();

    generator.closeButton().click();
    await generator.settle();

    expect(signal?.aborted).toBe(true);
    expect(generator.dialog().open).toBe(false);
  });

  it('says the daily limit is reached, with no Try again', async () => {
    stubFetch(() => Response.json({ error: 'limit_reached' }, { status: 429 }));
    const generator = await renderGenerator();

    generator.openButton().click();
    await generator.settle();

    expect(generator.status()).toBe('Today’s limit of job adverts has been reached. Please try again tomorrow.');
    expect(generator.insertButton().disabled).toBe(true);
    expect(generator.retryButton()).toBeNull();
  });

  it('shows a problem with Try again, which writes again', async () => {
    const second = openReply();
    const replies = [Response.json({ error: 'unavailable' }, { status: 503 }), second.response];
    const fetchMock = stubFetch(() => replies.shift()!);
    const generator = await renderGenerator();
    generator.openButton().click();
    await generator.settle();

    expect(generator.status()).toBe('The job advert writer is not available right now. Please try again shortly.');

    generator.retryButton()!.click();
    second.send({ type: 'text', text: '<p>Teacher</p>' });
    second.send({ type: 'done' });
    await generator.settle();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(generator.status()).toBe('The job advert is ready.');
    expect(generator.insertButton().disabled).toBe(false);
  });

  it('offers Write again once finished, which asks for a fresh advert', async () => {
    const [first, second] = [openReply(), openReply()];
    const replies = [first.response, second.response];
    const fetchMock = stubFetch(() => replies.shift()!);
    const generator = await renderGenerator();
    generator.openButton().click();
    await generator.settle();
    expect(generator.writeAgainButton()).toBeNull();

    first.send({ type: 'text', text: '<p>First</p>' });
    first.send({ type: 'done' });
    await generator.settle();
    generator.writeAgainButton()!.click();
    second.send({ type: 'text', text: '<p>Second</p>' });
    second.send({ type: 'done' });
    await generator.settle();

    expect(JSON.parse(fetchMock.mock.calls[1]![1].body as string)).toEqual({ info: INFO, accountId: ACCOUNT_ID, fresh: true });
    expect(generator.advert().innerHTML).toBe('<p>Second</p>');
  });

  it('says the website is not set up when there is no account id, without asking the endpoint', async () => {
    const fetchMock = stubFetch(() => new Response(''));
    const generator = await renderGenerator(INFO, '');

    generator.openButton().click();
    await generator.settle();

    expect(generator.status()).toBe('This website is not set up to write job adverts.');
    expect(generator.retryButton()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps Insert disabled when the advert is cut off', async () => {
    const reply = openReply();
    stubFetch(() => reply.response);
    const generator = await renderGenerator();
    generator.openButton().click();

    reply.send({ type: 'text', text: '<p>Teacher</p>' });
    reply.send({ type: 'error', code: 'cut_off' });
    await generator.settle();

    expect(generator.status()).toBe('The advert was too long to finish. Please try again.');
    expect(generator.insertButton().disabled).toBe(true);
  });
});
