# Job advert generator

A web component that writes a job advert. The host page gives it whatever it knows about the job, the user clicks a button, the advert is written into a popup as it streams, and Insert hands it back as HTML.

Two parts:

| Folder | What it is |
| --- | --- |
| `element/` | The `<job-advert-generator>` custom element, built with Stencil. |
| `endpoint/` | A serverless function that holds the OpenAI key, limits use and streams the advert. See its [README](endpoint/README.md) for deploying to Vercel. |

## Use it on a page

```html
<script type="module" src="https://<where-the-build-is-hosted>/job-advert-generator.esm.js"></script>

<job-advert-generator account-id="1001"></job-advert-generator>

<script>
  const generator = document.querySelector('job-advert-generator');

  generator.info = {
    jobTitle: 'Year 4 class teacher',
    location: 'Leeds',
    contract: 'Maternity cover, full time',
  };

  generator.addEventListener('advertInserted', (event) => {
    console.log(event.detail.html);
  });
</script>
```

- `account-id` is your own id for the customer the advert is for. Without one nothing is written. There is nothing to register. See [Limits](endpoint/README.md#limits).
- `info` has no fixed shape: an object with any keys and nesting, or a sentence of text. It must not be empty and must fit in 4 KB as JSON. As an attribute it takes plain text or a JSON object.
- `advertInserted` carries `{ html }`, limited to `p ul ol li strong em u` with no attributes: what a basic rich text editor offers, so no headings.
- Colours and corner radius can be changed with the `--job-advert-*` custom properties listed at the top of `job-advert-generator.css`.
- Each account gets 20 new adverts a day unless [the limits](endpoint/README.md#limits) are changed. Seeing a saved advert again is not counted.
- For your privacy notice: the job information is sent to our endpoint and on to OpenAI to write the advert. The element stores nothing in the browser. Do not put personal data in `info`.

## Demo app

`demo/` is a plain JavaScript "post a job" form with no framework and no build step. It loads the hosted script, keeps the generator's `info` in step with the form, and puts the inserted advert in the description box.

Open `demo/index.html` in a browser. Pressing the button calls the live endpoint, so it spends a little OpenAI credit and counts against the daily limit.

## Hosting the script

The script is served from a second Vercel project built from this repo.

1. In Vercel, add a new project and import this repo again.
2. Set **Root Directory** to `element` and the preset to **Other**. Leave everything else empty: `element/vercel.json` sets the build command, the output folder (`www`) and the header that lets other sites load the script.
3. No environment variables are needed.
4. Deploy. The script is at `https://<element-project>.vercel.app/build/job-advert-generator.esm.js`, and the project's home page is a demo.

## Run it locally

No accounts or keys are needed. The local endpoint streams a sample advert and does not call OpenAI.

```bash
corepack enable
```

```bash
pnpm install
```

In one terminal, the endpoint on port 8787:

```bash
pnpm --filter job-advert-endpoint dev
```

In another, the element with a plain host page on port 3333:

```bash
pnpm --filter job-advert-generator-element start
```

## Checks

```bash
pnpm test
```

Type-check the endpoint:

```bash
pnpm typecheck
```

Build the element, which also type-checks it:

```bash
pnpm build
```

The element's component tests run in headless Chromium. The first time, install it with `pnpm --filter job-advert-generator-element exec playwright install chromium`.
