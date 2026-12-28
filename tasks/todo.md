# Job advert generator: web component and endpoint

## Context

We want something real people can use, released this week: a web component any site can embed. The host page gives it a little job info and an optional location. A button opens a popup with an editor, the model writes the job advert into it as a stream, and when it finishes the Insert button becomes active. Insert fires an event carrying the advert as HTML, and the consumer does what it likes with it.

The OpenAI API key pays for this, so it cannot be in the browser. The work is two pieces: the element, and a small serverless endpoint that holds the key and limits use.

## Decisions

| Topic | Choice | Source |
| --- | --- | --- |
| Project | Brand new repo at `C:\Users\butauk\Documents\projects\job-advert-generator`. Nothing in `codelab` or `codelab-formwork` changes | User |
| Element tool | Stencil (TypeScript, JSX). It compiles to standard custom elements with a small runtime and can also generate Angular wrappers later | User |
| Endpoint | Vercel function, TypeScript | User |
| AI | OpenAI through the official `openai` npm SDK. Model id from a required `OPENAI_MODEL` env var, since I don't know which "mini" model the team uses | User |
| Output | HTML | User |
| Limit | 20 a day, counted by IP and browser id | User |
| Own key | Dropped | User |
| Limit detail | 20 a day per IP plus browser id, 100 a day per IP, 500 a day in total, each an env var | Mine. Browser id alone resets when site data is cleared, so the IP ceiling stops that; the total protects the credit |
| Counter store | Upstash Redis through the Vercel integration. Free tier limits of both to be checked on their pricing pages before deploy | Mine |
| Popup | Native `<dialog>` inside Shadow DOM, own CSS | Mine. Works on any page without a UI library |
| Editor | None (user, 2026-12-28: "do not over complicate"). The popup shows the advert read-only as it streams. Tags limited to `h2 h3 p ul ol li strong em` | User |
| HTML safety | DOMPurify with that allowlist and no attributes, on every render and again before the event fires | Mine |
| One word | "advert" everywhere: tag, event, endpoint, files | Mine |

Stencil's project setup, test runner and build outputs are taken from its current docs before files are written, not from memory. Same for the OpenAI SDK calls.

## How it is used

```html
<script type="module" src="https://<host>/job-advert-generator.esm.js"></script>

<job-advert-generator></job-advert-generator>

<script>
  const generator = document.querySelector('job-advert-generator');

  generator.info = {
    jobTitle: 'Year 4 class teacher',
    location: 'Leeds',
    contract: 'Maternity cover, full time',
    school: 'Two form entry primary',
    startDate: 'September',
    subjects: ['English', 'Maths'],
  };

  generator.addEventListener('advertInserted', (event) => editor.setHtml(event.detail.html));
</script>
```

`info` has no fixed shape. It is any JSON the consumer has: an object with whatever keys and nesting they already use, or just a sentence of text. The model reads the keys and values and works out what they mean; `jobTitle` and `location` above are examples, not required names. The only rules are there to protect cost: it must not be empty and must be under 4 KB as JSON. For plain HTML with no script, the `info` attribute accepts a JSON string or plain text.

```ts
type JobAdvertInfo = string | { [key: string]: unknown };
```

## Folders

```
job-advert-generator/
  pnpm-workspace.yaml, package.json, README.md, .gitignore
  element/                              Stencil project
    src/components/job-advert-generator/
      job-advert-generator.tsx          button, dialog, editor
      job-advert-generator.css
      job-advert-generator.spec.tsx
    src/advert/
      advert.type.ts                    JobAdvertInfo, StreamLine, WriterStatus
      advert-info.ts                    read info from the property or attribute, empty and size checks, spec
      advert-text.ts                    every sentence the user sees, one table
      advert-html.ts                    sanitiseAdvertHtml, spec
      stream-lines.ts                   NDJSON line parser, spec
      advert-writer.ts                  fetch, stream, abort; status and html state; spec
      visitor-id.ts                     random id kept in localStorage, spec
    src/index.html                      plain host page for checks
    stencil.config.ts
  endpoint/                             Vercel project root
    api/job-advert.ts                   POST and OPTIONS
    src/request-validation.ts           length caps, required fields, spec
    src/daily-limit.ts                  three counters over a store interface, spec
    src/advert-prompt.ts                system prompt and user message, spec
    src/write-advert.ts                 OpenAI call mapped to stream lines, spec
    vercel.json, .env.example (names only, no values), README.md
```

## Endpoint

`POST /api/job-advert`, body `{ "info": JobAdvertInfo }`, header `x-visitor-id: <uuid>`.

Response `application/x-ndjson`, one line each:

```
{"type":"text","text":"<h2>Year 4 Class Teacher</h2>"}
{"type":"done"}
{"type":"error","code":"refused" | "cut_off" | "unavailable"}
```

Before any tokens are spent: 400 invalid input, 429 limit reached with `Retry-After`, 405 other methods.

Handler steps, one function each:

1. CORS: `Access-Control-Allow-Origin: *`, no credentials, `OPTIONS` answered.
2. Validate `info`: a non-empty string or object, valid JSON, under 4 KB serialised, nesting no deeper than 5 levels. No rules on key names or value types. Visitor id must be a UUID.
3. Limit: counters keyed by a SHA-256 of IP plus a daily salt (and of IP plus visitor id), 24-hour expiry. No raw IP is stored. Refuse when any of the three is over.
4. Call OpenAI, streaming, with an output token cap. Fixed system prompt; `info` goes only in the user message as the JSON it arrived as, wrapped in tags and described as data, never as instructions. Forward text deltas only.
5. Map the finish reason: normal stop is `done`, content filter or refusal is `refused`, token cap is `cut_off`. SDK errors, most specific first, reach the browser as `unavailable`; details go to the server log without the key or the job text.
6. `OPENAI_API_KEY` and `OPENAI_MODEL` from Vercel's environment settings. Nothing in the repo.

Prompt rules: write only from the facts given; never invent employer name, salary, benefits, dates, hours or legally required qualifications, and put a bracketed placeholder such as `[Salary]` where one is needed; reply in the language of the input; return only the allowed tags, no Markdown and no code fence.

## Element

- Prop: `info` (object, or a JSON string in the attribute). Event: `advertInserted` with `{ html }`.
- The endpoint URL (our Vercel function) is built into the element from a build-time setting, so consumers never set it. An optional `endpoint` prop overrides it for local development and tests only.
- Button disabled when `info` is empty or over 4 KB (the reason is logged to the console once for the developer).
- Click opens the dialog and starts writing. Text shows as it arrives, sanitised on each render.
- Done: Insert is enabled. Insert fires the event with the sanitised HTML and closes.
- Close or Escape while writing aborts the request.
- Each error code shows one plain sentence from the text table and a Try again button. 429 says the daily limit is used up.
- Accessibility: dialog labelled by its heading, focus moves in and returns to the button, a live region announces writing, finished and errors.
- `data-testid`: `job-advert-generator-open-button`, `-insert-button`, `-close-button`, `-retry-button`, `-editor-region`.

## Vercel, for a first-time user

What it is: a hosting service that runs our one function when a request arrives. There is no server to manage. It builds and deploys from the GitHub repo on every push and gives the deployment an HTTPS address.

What we use it for: the endpoint only (`endpoint/`). The element's JavaScript file can be served from the same Vercel project as a static file, so one deploy gives both the function URL and the script URL consumers embed.

What you need: a GitHub account with the repo pushed, a Vercel account, an OpenAI API key.

Steps, which I walk through with you and write up in `endpoint/README.md` with the exact screens checked against Vercel's current docs:

1. Sign up at vercel.com with your GitHub account, on the free Hobby plan.
2. Import the `job-advert-generator` repo as a new project and set its root directory to `endpoint`.
3. Add the Redis store from Vercel's Storage or Marketplace page (Upstash). It adds its own connection settings to the project.
4. Add environment variables in the project settings: `OPENAI_API_KEY`, `OPENAI_MODEL`, and the three limit values. Keys are typed there by you, never pasted into chat or committed.
5. Deploy. Vercel shows the address, and the function is at `<address>/api/job-advert`.
6. Put that address in the element's build setting, build, and push so the script is served too.
7. Test from the plain host page, then set a monthly spend limit on the OpenAI project.

Local development needs no Vercel account: the endpoint runs locally with the model call mocked. The Vercel CLI (`vercel dev`) is only needed to try the real function before deploying.

To check before relying on it, from Vercel's and Upstash's own pricing and terms pages:

- The Hobby plan's limits on function run time and monthly usage, and whether a streamed reply of up to a minute fits.
- The Hobby plan is described as for personal, non-commercial use. If this is released under Eteach or earns money, it may need a paid plan. That is your call once we have read the terms.
- Upstash's free request allowance against 500 adverts a day (a few counter calls each).

If the terms rule Vercel out, the endpoint code moves to another host with a different entry file; the logic in `endpoint/src/` does not depend on Vercel.

## Order of work

0. Ask for access to the new folder, check it is empty, `git init`, scaffold both packages. Copy this plan to `tasks/todo.md` there.
1. Endpoint pure parts with specs: validation, daily limit, prompt.
2. Endpoint handler with the SDK and store mocked: stream lines, each error, CORS, nothing sensitive in logs.
3. Element pure parts with specs: sanitiser, line parser, visitor id, writer.
4. Element component with specs: open, stream, insert event, abort on close, each error.
5. Run both locally with the endpoint's model call mocked; screenshot the popup writing, finished and in each error state on the plain host page.
6. Read Vercel's and Upstash's docs, pricing and terms; report what the free plans allow before anything is deployed. Nothing before this step needs a Vercel account.
7. `endpoint/README.md`: the first-time Vercel steps above with exact screens, env vars, and the OpenAI spend limit. Signing up, entering keys and deploying are the user's actions; I guide each step.

## Verification

- Tests pass in both packages; type-check and build pass.
- Host page with no framework: full flow by mouse and by keyboard, the event's HTML logged on the page.
- Sanitiser spec covers script tags, event handler attributes, `javascript:` links and unclosed tags from a half-finished stream.
- Limit spec: request 21 from one visitor is refused, a new browser id on the same IP still stops at 100, the total cap refuses everyone, counters reset the next day.
- One real call to OpenAI only after the user says yes, since it spends credit. Report tokens used.

## Not in this change

- A consumer's own API key.
- Regenerate, tone or length options, saved history.
- Angular wrapper output and moving into the Eteach monorepo.

## Progress (2026-12-28)

- [x] 0. New repo at `projects\job-advert-generator`, scaffolded (pnpm workspace, `endpoint/`, `element/`)
- [x] 1. Endpoint validation, daily limit, prompt, settings, with specs
- [x] 2. Endpoint handler with the SDK and store mocked (52 tests, type-check clean)
- [x] 3. Element pure parts with tests
- [x] 4. Element component with browser tests (48 tests, build clean)
- [x] 5. Both run locally with a sample advert; screenshots in `docs/screenshots/`
- [x] 6. Vercel and Upstash limits read; open points listed in `endpoint/README.md`
- [x] 7. `endpoint/README.md` with the first-time Vercel steps
- [ ] Root `.gitignore` needs the env-file lines added by hand (a policy hook blocks Claude from writing them)
- [ ] One real call to OpenAI, with the user's OK and their model id
- [ ] Deploy (user), then fill in `element/src/advert/advert-endpoint.ts`
- [ ] Vercel terms on commercial use read
- [ ] First commit

Changes from the plan: no editor (user); the endpoint address is a constant in `advert-endpoint.ts`, not a build setting; tests are named `*.unit.test.ts` and `*.cmp.test.ts` as the Stencil starter does; `dev-server.ts` added for local runs.
