# Job advert endpoint

`POST /api/job-advert` takes `{ "info": ..., "accountId": "1001" }` and streams the advert back as JSON lines. It holds the OpenAI key, so the key never reaches a browser.

## Settings

Set these in the host's settings page. Never commit them or paste them into chat.

| Name | Needed | What it is |
| --- | --- | --- |
| `OPENAI_API_KEY` | yes | The OpenAI key that pays for adverts. |
| `OPENAI_MODEL` | yes | The model id, exactly as OpenAI lists it. |
| `LIMIT_HASH_SECRET` | yes | Any long random text. Mixed into the counter keys so stored hashes cannot be turned back into IP addresses. |

The Redis connection settings are added by the Upstash integration (step 3 below).

## Limits

Limits are kept in Redis, so they can be changed in Upstash's Data Browser. A change works from the next request, with no redeploy. Add each record as a String with no expiry.

| Key | Value | What it does |
| --- | --- | --- |
| `limits` | `{"perAccount":20,"perAddress":100,"total":500}` | New adverts a day for each account, for each IP address and for everyone together |
| `account:` followed by the account id | `{"dailyLimit":50}` | Gives one account its own limit in place of `perAccount` |

Both are optional. Without them the limits are the ones shown for `limits`, and a new account needs no setup. 0 stops new adverts. A limit that is missing from a record or not a whole number falls back to its default and is logged.

The account id comes from the page and is not checked, so a made-up id gets its own limit. The limits per IP address and in total are what bound that. A real release should have the host's server sign the id.

## How the limit works

Each advert adds one to three counters in Redis that reset at midnight UTC and are deleted a minute later. A request over any of them gets `429` with `Retry-After`, before OpenAI is called, and is taken back off the counters, so only allowed adverts count. One counts the IP address, one the account and one the total. The total is what protects the credit. If Redis cannot be reached the request is refused, since without counters there is no limit.

No IP address is stored, only a SHA-256 hash that changes every day.

## Saved adverts

A finished advert is kept in Redis for 24 hours, under a SHA-256 hash of the job information, the model and the prompt. The same information again gets the saved advert, which costs nothing and is not counted. Field order, capitals and spacing do not matter; any other change writes a new advert. Send `"fresh": true` beside `info` to skip the saved advert and write a new one, which is counted and replaces it.

The advert's text is stored, including anything from the job information that the model put in it. The job information itself is not.

## Deploying to Vercel for the first time

Vercel runs the function when a request arrives; there is no server to look after. It deploys from GitHub on every push.

Before you start: the repo pushed to GitHub, and an OpenAI API key.

1. Sign up at [vercel.com](https://vercel.com) with your GitHub account and pick the Hobby plan.
2. Add a new project, import the `job-advert-generator` repo, and set **Root Directory** to `endpoint`. Leave the framework as "Other".
3. Add Upstash Redis to the project from Vercel's Marketplace (the Upstash integration, "Install"). Choose the free plan and link it to this project. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the project, which the endpoint reads.
4. In the project's settings, add the environment variables from the table above for Production.
5. Redeploy. Changed variables only apply to new deployments.
6. The function is at `https://<your-project>.vercel.app/api/job-advert`. Put that address in `element/src/advert/advert-endpoint.ts`, then build the element.
7. In the OpenAI dashboard, set a monthly spend limit on the project that owns the key.

Check it with a request (it counts against the limit and spends a little credit):

```bash
curl -N -X POST https://<your-project>.vercel.app/api/job-advert -H "content-type: application/json" -d '{"info":"Year 4 teacher, Leeds","accountId":"1001"}'
```

## What the free plans allow

Read from Vercel's and Upstash's own pages on 2026-12-28. Check them again before relying on them.

| | Free allowance | Our use at 500 adverts a day |
| --- | --- | --- |
| Vercel Hobby, function invocations | 1,000,000 a month | about 15,000 a month |
| Vercel Hobby, function duration | 300 seconds at most | `maxDuration` is set to 60; how long a real advert takes has not been measured yet |
| Vercel Hobby, over the allowance | the feature stops until the 30 days are up, and Vercel can pause the team | |
| Upstash Redis free, commands | 500,000 a month | up to 10 an advert, about 150,000 a month, plus 1 for each saved advert sent |
| Upstash Redis free, databases | 1 | 1 |

Not confirmed:

- That Vercel builds this folder as it is: a subfolder of a pnpm workspace, with TypeScript imports ending in `.js`. Only the handler behind `api/job-advert.ts` has run, locally.
- Whether the Hobby plan is ever billed for going over. The pages read do not say.
- Whether Vercel's terms allow commercial use on the Hobby plan. The plan and fair-use pages do not say; the Terms of Service were not read. Read them before releasing this under a company name.
- What Upstash does when the free allowance runs out. The endpoint refuses requests if Redis fails, so the result would be an outage, not unlimited use.
- Whether a card is needed to create a free Upstash database.
- Serving the element's built files from the same Vercel project. Until that is checked, host `element/dist` wherever your other static files live.

## Local run

`pnpm dev` serves the endpoint on port 8787 with counters in memory and a sample advert. With `OPENAI_API_KEY`, `OPENAI_MODEL` and `LIMIT_HASH_SECRET` set in the shell it calls OpenAI instead, which spends credit.
