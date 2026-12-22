This is a [Next.js](https://nextjs.org) project showcasing the integration between [Optimizely Content Management System (CMS)](https://docs.developers.optimizely.com/content-management-system/v1.0.0-CMS-SaaS/docs/overview-saas) and [Optimizely Feature Experimentation](https://docs.developers.optimizely.com/feature-experimentation/docs/introduction).

## Features Demonstrated

- Using Optimizely Feature Experimentation (FX) with the CMS
- Rendering variations of pages and experiences using `@optimizely/optimizely-sdk`
- Integration between CMS content variations and FX feature flags

## Getting Started

You need an Optimizely CMS instance and an Optimizely Feature Experimentation instance.

This sample lives inside the `content-js-sdk` pnpm monorepo, under `samples/fx-integration`.
The steps below assume you've just cloned the root repo and are starting from scratch.

### 1. Install dependencies

From the **root** of the repo (not this folder):

```sh
pnpm install
```

This is a pnpm workspace, so `pnpm install` links the local `@optimizely/cms-sdk` package
(and every other workspace package) instead of fetching it from npm.

### 2. Build the CMS SDK workspace package

The sample depends on `@optimizely/cms-sdk` as a **workspace package**, which is only
linked by `pnpm install`, not built. If you skip this step, `cms:push-config` and `dev`
fail with `Cannot find module '.../@optimizely/cms-sdk/dist/.../index.js'`.

```sh
pnpm --filter @optimizely/cms-sdk build
```

> [!NOTE]
> Re-run this whenever you pull changes to `packages/optimizely-cms-sdk`.

### 3. Set up environment

Create an `.env` file in `samples/fx-integration` with the following content. You'll learn
how to get each value in the next steps.

```ini
OPTIMIZELY_CMS_URL=
OPTIMIZELY_CMS_API_URL=
OPTIMIZELY_GRAPH_SINGLE_KEY=
OPTIMIZELY_GRAPH_GATEWAY=
OPTIMIZELY_CMS_CLIENT_ID=
OPTIMIZELY_CMS_CLIENT_SECRET=

OPTIMIZELY_FX_SDK_KEY=
OPTIMIZELY_FX_ACCESS_TOKEN=
OPTIMIZELY_FX_DATAFILE_URL_TEMPLATE=
```

> [!NOTE]
> `OPTIMIZELY_CMS_API_URL`, `OPTIMIZELY_GRAPH_GATEWAY`, `OPTIMIZELY_FX_ACCESS_TOKEN` and
> `OPTIMIZELY_FX_DATAFILE_URL_TEMPLATE` are only needed for a **non-production** CMS/FX
> tenant (e.g. a `cmstest` CMS instance or a pre-production FX account). Against production
> instances, leave them unset and the SDKs use their public defaults. See
> [Troubleshooting](#troubleshooting) if you're unsure which you have.

### CMS credentials

1. Put the URL of your CMS as the `OPTIMIZELY_CMS_URL` variable. For example `https://app-1234.cms.optimizely.com/`
2. Go to your CMS instance &rarr; Settings &rarr; API Keys.
3. Under **Render Content**, the _Single Key_ variable, is the variable `OPTIMIZELY_GRAPH_SINGLE_KEY`.
4. Also under **Render Content**, the **ADDRESS** field is your Graph gateway. If it's
   anything other than `https://cg.optimizely.com/`, set it as `OPTIMIZELY_GRAPH_GATEWAY`
   (e.g. `https://staging.cg.optimizely.com`). This happens on non-production CMS
   instances.
5. In the same page, under **Manage Content**, click "Create API key".
6. In the Create API dialog, give a name and click "Create API key".
7. You will see Client ID and Client Secret. Those are the values for `OPTIMIZELY_CMS_CLIENT_ID` and `OPTIMIZELY_CMS_CLIENT_SECRET` variables respectively.
8. The CLI (`cms:login`/`cms:push-config`) authenticates against the **production** CMS
   API gateway by default. If your `OPTIMIZELY_CMS_URL` is on a non-production tenant
   (e.g. `*.cmstest.optimizely.com`), also set `OPTIMIZELY_CMS_API_URL` to the matching API
   host, for example `https://api.cmstest.optimizely.com`. Otherwise `cms:login` fails with
   `The client credentials are invalid`, even with correct credentials.

### Feature Experimentation credentials

In the Feature Experimentation app.

1. Go to Settings &rarr; Environmnents.
2. The SDK Key for your environment is the variable `OPTIMIZELY_FX_SDK_KEY`.
3. The **Datafile URLs** shown on that page tell you which CDN host to use. If it's
   anything other than `cdn.optimizely.com`/`config.optimizely.com` (for example a
   pre-production account serving from `dev.cdn.optimizely.com`), set
   `OPTIMIZELY_FX_DATAFILE_URL_TEMPLATE` to that host's template, e.g.
   `https://dev.cdn.optimizely.com/datafiles/%s.json`. Otherwise the app hangs for ~30
   seconds per request and then fails, because the FX SDK silently retries the wrong host
   in the background.

> [!Note]
> If the environment is _secured_, you will need an access token. Create it in the app and
> set it as the `OPTIMIZELY_FX_ACCESS_TOKEN` environment variable. If it's **not** secured,
> leave this unset — the SDK sends it as an `Authorization` header on every datafile
> request regardless of `OPTIMIZELY_FX_DATAFILE_URL_TEMPLATE`, and an unsecured endpoint
> can reject that header with a `400`.

## Push the content types model to the CMS

1. Run `pnpm run cms:login` to test your connection against the Optimizely CMS.
2. Run `pnpm run cms:push-config` to create the content types defined under `src/components` to the Optimizely CMS.

## Create variations in Feature Experimentation and CMS

This sample site assumes:

- There is a page under `/en/landing` that is running an experiment (i.e., different visitors will get different versions of the page)
- The existance of a feature flag with the key `tv_genre` (the `tv_genre` contains the rules about which user will get which version)
- Variations in Feature Experimentation have the same name as variations in CMS.
- The flag has two variables that tell the site it drives CMS content, and which page: `cms_flag` (`true`) and `cms_path` (`/en/landing/`). The site reads these to build its cached list of target URLs (see [`src/lib/fx.ts`](./src/lib/fx.ts)) instead of hardcoding which pages have experiments.

To reproduce it:

1. In Feature Experimentation, create a feature flag with key `tv_genre`. [Read the Feature Experimentation documentation](https://support.optimizely.com/hc/en-us/articles/38906082664077-Manage-flags) to be familiar with flags.
2. Add two variables to the flag: `cms_flag` (type boolean, value `true`) and `cms_path` (type string, value `/en/landing/`, trailing slash included).

   > [!WARNING]
   >
   > Without these two variables, the site treats `/en/landing` as a plain page with no
   > experiment at all — it won't 404, it'll just always show the default CMS content.

3. In Feature Experimentation, create variations for the flag. [Read the Feature Experimentation docs to learn more about flag variations](https://support.optimizely.com/hc/en-us/articles/38676757193485-Create-flag-variations).

   For example, create the variations `k_drama`, `action` and `sports`

4. In CMS, create a page with the content type `BlankExperience` with URL `landing`.
5. In CMS, create variations for that page. You should use the names you used in FX to create variations in the CMS.

   In this example, create the variations `k_drama`, `action` and `sports`

## Build and test your site

```sh
pnpm run dev
```

This starts the Next.js dev server over HTTPS with a self-signed certificate.

1. Go to `https://localhost:3000/en/landing` (accept the self-signed certificate warning).
   You should see a variation of the page.
2. Open the inspector, locate the cookies and remove the cookie `user_id`.
3. Refresh the page. You might see a different page variation, depending on the variation
   rules you have defined — `proxy.ts` assigns a fresh `user_id` whenever the cookie is
   missing, which FX then buckets independently.

To build for production instead: `pnpm run build`, then `pnpm run start`.

> [!TIP]
> With 3 equally-weighted variations, seeing the same one on a couple of refreshes is
> expected (~33% chance each). Refresh several times, or try an incognito window, before
> assuming a variation is broken.

## Troubleshooting

### `Cannot find module '…/@optimizely/cms-sdk/dist/…/index.js'`

The workspace package hasn't been built. Run `pnpm --filter @optimizely/cms-sdk build`
from the repo root (see [step 2](#2-build-the-cms-sdk-workspace-package)).

### `cms:login` fails with `The client credentials are invalid`

Your `OPTIMIZELY_CMS_URL` is on a non-production CMS tenant (e.g. `*.cmstest.optimizely.com`),
but the CLI defaults to the production API gateway. Set `OPTIMIZELY_CMS_API_URL` to the
matching API host, e.g. `https://api.cmstest.optimizely.com`.

### `cms:push-config` fails with `Forbidden. Required access is 'create'`

This is a CMS-side permissions issue, not a config problem: your API key (under
**Settings → API Keys → Manage Content**) doesn't have create access on the content root.
Check the key's assigned role in the CMS admin UI.

### The app hangs for ~30 seconds, then fails (or pages time out)

The FX SDK is retrying the wrong datafile host in the background and only gives up after
its internal 30-second timeout. This happens on non-production FX accounts that serve
datafiles from a different CDN host than the public default. Check **Settings →
Environments** in FX for the actual **Datafile URLs** host, and set
`OPTIMIZELY_FX_DATAFILE_URL_TEMPLATE` to match (see
[Feature Experimentation credentials](#feature-experimentation-credentials)).

### The FX datafile request returns `400`

`OPTIMIZELY_FX_ACCESS_TOKEN` is set, but the environment isn't actually secured. The SDK
attaches it as an `Authorization` header on every datafile request regardless of the host,
and an unsecured endpoint can reject that header. Remove the access token if your FX
environment doesn't require one.

### `HTTP 401: Unauthorized` fetching content from Graph

Your Graph Single Key belongs to a Graph gateway other than the public default
`https://cg.optimizely.com`. Check the **ADDRESS** field under **Settings → API Keys →
Render Content** in your CMS and set `OPTIMIZELY_GRAPH_GATEWAY` to it.

## Learn more about this sample site

- Inspect the file [`/src/lib/fx.ts`](./src/lib/fx.ts) to see the code that uses the Feature Experimentation SDK
- Inspect the file [`/src/app/en/[...slug]/page.tsx`](./src/app/en/[...slug]/page.tsx) to learn how to fetch a specific variation from your CMS

## Further reading

- [Optimizely Feature Experimentation JavaScript SDK](https://docs.developers.optimizely.com/feature-experimentation/docs/javascript-sdk)
- [Create content variations in the Optimizely CMS](https://docs.developers.optimizely.com/content-management-system/v1.0.0-CMS-SaaS/docs/create-content-variation)
