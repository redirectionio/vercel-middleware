# Vercel Edge Middleware for redirection.io

This package allows to use redirection.io within
a [Vercel Edge Middleware](https://vercel.com/docs/functions/edge-middleware).

Look at our documentation about our Vercel Edge Middleware integration
here: [https://redirection.io/documentation/developer-documentation/vercel-middleware-integration](https://redirection.io/documentation/developer-documentation/vercel-middleware-integration)

## Installation

```bash
npm install @redirection.io/vercel-middleware

# or with yarn
yarn add @redirection.io/vercel-middleware
```

## Usage

Create a `middleware.ts` (or `proxy.ts` since Next.js 16) file in the root of your Vercel application (at the same
level as the `app` or `pages` folders, possibly in a `src` folder if your project uses one) with the following content:

> For Next.js usage, see [the Next.js section](#nextjs)

```typescript
import redirectionioMiddleware from "@redirection.io/vercel-middleware";

export default redirectionioMiddleware;

export const config = {
    unstable_allowDynamic: ["/node_modules/@redirection.io/**"],
};
```

Then create an `instrumentation.ts` file in the same folder with the following content (it is required to log the
requests, see [Logging](#logging)):

```typescript
import { registerRedirectionIoInstrumentation } from "@redirection.io/vercel-middleware/instrumentation";

export const register = async () => {
    await registerRedirectionIoInstrumentation();
};
```

Set the `REDIRECTIONIO_TOKEN` environment variable in your Vercel project settings, then deploy your project:

```bash
vercel deploy
```

### Environment variables

| Variable                                    | Value                                  | Default                            |
| ------------------------------------------- | -------------------------------------- | ---------------------------------- |
| `REDIRECTIONIO_TOKEN`                       | Token of your redirection.io instance  | (required)                         |
| `REDIRECTIONIO_INSTANCE_NAME`               | Name of the instance shown in the logs | `redirection-io-vercel-middleware` |
| `REDIRECTIONIO_TIMEOUT`                     | Positive integer, in milliseconds      | `500`                              |
| `REDIRECTIONIO_DEBUG_HEADERS`               | `true` or `false`                      | `false`                            |
| `REDIRECTIONIO_ADD_HEADER_RULE_IDS`         | `true` or `false`                      | `false`                            |
| `REDIRECTIONIO_FORWARDED_SENSITIVE_HEADERS` | Comma-separated list of header names   | (empty)                            |

An invalid value does not break your application: a warning is logged in the console and the default value is used.

To debug the middleware, set `REDIRECTIONIO_DEBUG_HEADERS=true`: responses will then include the
`x-redirectionio-action`, `x-redirectionio-start-time`, `x-redirectionio-action-match-time` and
`x-redirectionio-proxy-response-time` headers. They are not sent by default, as they expose internal rule details to
visitors.

### Agent requests

The middleware waits for the action of the redirection.io agent at most `REDIRECTIONIO_TIMEOUT` milliseconds (default:
`500`), and a log request at most 5 seconds; the request is then aborted. When the agent does not answer in time or
answers with an error status (`401`, `403`, `429`, `5xx`…), an error is logged in the console and no rule is applied to
the request. The requests to the agent are sent with the `redirection-io-vercel-middleware/<version>` user agent.

### Sensitive request headers

By default, the `cookie`, `authorization`, `proxy-authorization` and `x-api-key` request headers are never sent to the
redirection.io agent.

> **Breaking change:** rules using a request header trigger on one of these headers (for example a rule matching a
> `cookie` value, or the "Request a password for a folder" Basic Auth recipe, which relies on `authorization`) no
> longer match unless you opt in.

To forward some of them, set the `REDIRECTIONIO_FORWARDED_SENSITIVE_HEADERS` environment variable to a comma-separated
list of header names:

```bash
REDIRECTIONIO_FORWARDED_SENSITIVE_HEADERS=cookie,authorization
```

### Redirections

With Next.js, the `Location` header of a redirection to the same host is relative (for example
`Location: /new-page`): Next.js rewrites any same-origin `Location` returned by a middleware/proxy relative to the
request, locally and on Vercel. This is allowed by [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110#field.location)
and followed by browsers and HTTP clients. The logs keep the absolute target URL.

### Proxified responses

When a rule has to alter the backend response (response headers, body filters), the middleware fetches the page from
the deployment itself (one extra function invocation) with the headers of the client request and a signed marker that
prevents a loop. The marker is bound to the method and path of the fetched request, expires after 60 seconds and is
removed from the request headers given to your application, so it cannot be reused to bypass the middleware. The client IP (`x-forwarded-for`, `x-real-ip`) is kept, and with Vercel Deployment Protection the
client credentials (`_vercel_jwt` cookie, `x-vercel-protection-bypass` header) are reused, so a visitor allowed to see
a protected preview also gets the proxified page; no bypass secret is added by the middleware.

`fetch()` decodes the response body, so the `content-encoding` and `content-length` headers are removed from the
proxified response. They are also removed when a rule filters the body (custom HTML, SEO override…). Your platform can
still compress the final response.

The request body is never buffered by the middleware: it is streamed to the deployment only when the request is
proxified, and is otherwise left to Next.js (uploads are not read by the middleware).

### Logging

The instrumentation is required to log requests. Each request handled by redirection.io is logged exactly once, in
the background with `waitUntil`.

On Vercel (`VERCEL=1`):

- when the middleware produces the final response itself (redirection, custom status such as a `410`, or a response
  proxified to apply headers or body filters), the middleware sends the log;
- when the middleware lets the request through (`next()` or a rewrite) to a page that Next.js serves without running a
  function (static page, ISR page, or the static 404 page for an unknown URL), the middleware sends the log with the
  status of that page: these pages are served from the Vercel CDN cache and never reach the instrumentation;
- when the middleware lets the request through to a dynamic route (server-rendered page, route handler), the
  instrumentation sends the log once the function answered, with its real status code (for example a `404` returned
  by `notFound()`).

Elsewhere (`next start`, self-hosting), every response goes through the Next.js server, so the instrumentation sends
all the logs, with the real status code and the socket address as client IP, and the middleware never logs.

In both cases, requests excluded by the `matcherRegex` (for example `/api/*` routes with the default one) are neither
handled nor logged. The instrumentation applies the same default `matcherRegex` as the middleware. If you change it in
the middleware, pass the same value to the instrumentation:

```typescript
await registerRedirectionIoInstrumentation({ matcherRegex: null }); // log every route, API routes included
```

On Vercel, telling static pages from dynamic routes is best effort: Next.js has no public API giving this information
to a middleware at runtime, so a Node.js middleware reads the Next.js build manifests (`.next/prerender-manifest.json`,
`.next/app-path-routes-manifest.json`, `.next/server/pages-manifest.json`, `.next/routes-manifest.json`) once, from
the working directory. This works with the Next.js 16 `proxy.ts`, but not with an Edge middleware nor with a Next.js 15
`runtime: "nodejs"` middleware deployed on Vercel, where these files are not read. When they cannot be read (Edge
runtime, Next.js 15, custom `distDir`, i18n routing, `beforeFiles` rewrites), the requests let through are logged by
the instrumentation only, so pages served from the CDN cache (static pages, ISR pages, the static 404 page) are not
logged. With other rewrites in `next.config`, only prerendered pages are logged by the middleware. ISR pages with a
dynamic segment that are not prerendered yet are logged with a `200` status.

The client IP sent with the logs (and to the agent) only comes from a trusted source: on Vercel, the `x-real-ip` header
set by the platform, which overrides the one sent by the client; elsewhere, the socket address seen by the
instrumentation (`x-real-ip` and `x-forwarded-for` can be forged by the client when no proxy overrides them).

The instrumentation ignores the Vercel internal requests (`/_vercel/*`, ISR renders requested by the Vercel cache),
the invocation of a Node.js middleware, which runs in its own function on Vercel, and the `<Link>` prefetches. With
`logged: false`, neither the middleware nor the instrumentation logs the requests handled by the middleware.

The middleware forwards the redirection.io action and its timings to the instrumentation through Next.js request header
overrides (`x-middleware-override-headers`), signed with an HMAC-SHA256 of the `REDIRECTIONIO_TOKEN` bound to the
request method, path and query, and only accepted for 60 seconds. The instrumentation ignores any `x-redirectionio-*`
request header without a valid signature (for example one sent by a client) and fetches the action itself instead.
Both runtimes therefore need the same `REDIRECTIONIO_TOKEN` and access to the Web Crypto API (`crypto.subtle`,
available on Node.js 20+).

## Usage with an existing middleware

You may have an existing middleware in your Vercel project. In this case, you can use
the `createRedirectionIoMiddleware` function which allows to chain existing middleware with redirection.io middleware.

```typescript
import { createRedirectionIoMiddleware } from "@redirection.io/vercel-middleware";
import { next } from "@vercel/functions/middleware";

const myExistingMiddleware = (request: Request) => {
    // Your existing middleware logic

    return next();
};

const middleware = createRedirectionIoMiddleware({
    previousMiddleware: myExistingMiddleware, // In this case your middleware is executed before redirection.io middleware
    nextMiddleware: myExistingMiddleware, // In this case your middleware is executed after redirection.io middleware
    // Optional: regex of the paths handled by redirection.io middleware (default: see below)
    matcherRegex: "^/(?!api/|_next/|_static/|_vercel)",
    // Optional: if false, the requests are not logged in redirection.io (default: true)
    logged: true,
});

export default middleware;
```

| Option                             | Type           | Description                                                                                   |
| ---------------------------------- | -------------- | --------------------------------------------------------------------------------------------- |
| `previousMiddleware`               | Function       | Middleware to be executed before redirection.io middleware                                    |
| `nextMiddleware`                   | Function       | Middleware to be executed after redirection.io middleware                                     |
| `matcherRegex`                     | String or null | Regex to specify which routes should be handled by redirection.io middleware                  |
| `logged`                           | Boolean        | Whether the requests handled by the middleware are logged in redirection.io (default: `true`) |
| `includedRequestHeadersInResponse` | String array   | Request headers copied to the response, before the redirection.io header rules are applied    |

By default, our middleware ignores certain routes even if there's an exported configuration. The ignored routes are:

- `/api/*` routes
- `/_next/*` (Next.js internals) and `/_vercel*` (Vercel internals)
- `/_static/*`
- static assets at any level, by extension: scripts and styles (`.js`, `.mjs`, `.css`, `.map`, `.json`), images
  (`.png`, `.jpg`, `.jpeg`, `.gif`, `.svg`, `.ico`, `.webp`, `.avif`, `.bmp`), fonts (`.woff`, `.woff2`, `.ttf`,
  `.otf`, `.eot`), `.webmanifest` and media (`.mp4`, `.webm`, `.mp3`)

Other URLs with an extension are handled, so that legacy URLs can be redirected (`/old-page.html`, `/blog/post.php`,
`/page.aspx`, `/document.pdf`, `/robots.txt`, `/sitemap.xml`…). The default regex is:

```text
^/(?!api/|_next/|_static/|_vercel)(?!.*\.(?:css|js|mjs|map|json|png|jpe?g|gif|svg|ico|webp|avif|bmp|woff2?|ttf|otf|eot|webmanifest|mp4|webm|mp3)$).*$
```

The `matcher` exported in the `config` of your `middleware.ts`/`proxy.ts` must also let these URLs through.

If you want the middleware to handle all routes without any exclusions, you can set the `matcherRegex` option to `null`:

```typescript
createRedirectionIoMiddleware({ matcherRegex: null });
```

When chaining middlewares, redirection.io rules are always matched against the public URL of the request, even if
`previousMiddleware` rewrites it. The final response keeps what the chained middlewares set: the rewrite
(`NextResponse.rewrite`), the overridden request headers (`NextResponse.next({ request: { headers } })`), the cookies
(`response.cookies.set`) and any other response header. A `previousMiddleware` returning a status other than `200`
(e.g. a redirection) still short-circuits redirection.io. A rewritten request is logged with its public URL, even
when the query of the rewrite is added to the URL seen by the page (as on Vercel).

## Next.js

If you are using Next.js middlewares, you can use the `createRedirectionIoMiddleware` method
from `@redirection.io/vercel-middleware/next` which is compatible with `NextRequest` type. It accepts the same options
and also passes the `x-next-intl-locale` request header to the rules.

```typescript
import { createRedirectionIoMiddleware } from "@redirection.io/vercel-middleware/next";
import { NextRequest, NextResponse } from "next/server";

const myExistingMiddleware = (request: NextRequest) => {
    return NextResponse.next();
};

export default createRedirectionIoMiddleware({ previousMiddleware: myExistingMiddleware });

export const config = {
    unstable_allowDynamic: ["/node_modules/@redirection.io/**"],
};
```

The `NextRequest` given to `previousMiddleware` and `nextMiddleware` is built with the Next.js config of the original
request (`basePath`, `i18n`, `trailingSlash`), so `request.nextUrl.basePath`, `request.nextUrl.locale` and
`request.nextUrl.pathname` match what Next.js gives to your own middleware.

See [`apps/example-next-intl`](apps/example-next-intl) for an app localized with next-intl, given as `nextMiddleware`,
and how to write rules for locale-prefixed paths.

### Client-side navigations and prefetches

Redirections and blocking rules also apply to client-side navigations (`<Link>`, `router.push`) and to `<Link>`
prefetches: the agent is called for these React Server Components requests, so a prefetched link that is redirected
lands on the redirection target when clicked. Rules that need the backend response (body or header rewriting) are never
applied to these requests, the response is left to Next.js. Server actions (`Next-Action` requests) are never handled by
the middleware.

Prefetch requests are not logged in redirection.io. The internal `_rsc` query parameter is removed from the URL sent to
the agent and from the logs.

By default, Next.js removes the RSC headers (`RSC`, `Next-Router-Prefetch`, `Next-Router-State-Tree`...) and the `_rsc`
parameter before running the middleware/proxy, so these requests cannot be told apart from page requests there: rules
that need the backend response may then return HTML to a client navigation, which makes Next.js fall back to a full
page load. Set `skipProxyUrlNormalize: true` (`skipMiddlewareUrlNormalize` before Next.js 16) in your Next config to
let the middleware detect them.

### Webpack

If you are using Webpack in your Next.js application (the default bundler before Next.js 16), you will need to add the
following in your Next config:

```typescript
import { redirectionIoWebpackWasmRule } from "@redirection.io/vercel-middleware/webpack";

const nextConfig: NextConfig = {
    webpack: (config, { nextRuntime }) => {
        if (nextRuntime === "nodejs") {
            config.module.rules.push(redirectionIoWebpackWasmRule);
        }

        return config;
    },
};
```

The rule only applies to the Node.js runtime: Next.js already loads the WebAssembly module of an Edge middleware, and
adding the rule there makes it fail with `WebAssembly.compile(): expected magic word`.

### Next.js 14 and 15

The library supports Next.js 14 and later. Before Next.js 16, the middleware is a `middleware.ts` file and runs on the
Edge runtime by default. Next.js 14 also needs the instrumentation hook to be enabled in `next.config.mjs`
(`next.config.ts` is not supported before Next.js 15):

```javascript
const nextConfig = {
    experimental: {
        instrumentationHook: true,
    },
};
```

On the Edge runtime, the Next.js build manifests cannot be read (see [Logging](#logging)), so static pages served from
the CDN cache are not logged.

> **Edge function size:** the redirection.io WebAssembly module alone weighs about 1.25 MB gzipped, more than the 1 MB
> limit of Edge Functions on the Vercel Hobby plan: an Edge middleware using this library can only be deployed on a
> Pro (2 MB) or Enterprise plan. On the Hobby plan, run the middleware on the Node.js runtime instead
> (`export const config = { runtime: "nodejs" }` in `middleware.ts` on Next.js 15.5+, or `proxy.ts` on Next.js 16).

## Vercel Firewall: allow redirection.io managed instances

Vercel's firewall may block the IPs of redirection.io managed instances. This package can keep a Vercel custom firewall rule (action `bypass`) in sync with the IP list published at `https://api.redirection.io/ips`. The rule is created at the top of the custom rules, then updated only when the IP list changes.

Environment variables:

| Variable                               | Required | Description                                                                     |
| -------------------------------------- | -------- | ------------------------------------------------------------------------------- |
| `VERCEL_TOKEN`                         | yes      | Vercel access token with access to the project                                  |
| `VERCEL_PROJECT_ID`                    | yes      | Vercel project id (`prj_...`)                                                   |
| `VERCEL_TEAM_ID`                       | no       | Vercel team id (`team_...`), required if the project belongs to a team          |
| `REDIRECTIONIO_FIREWALL_RULE_NAME`     | no       | Name of the managed rule, defaults to `redirection.io managed instances`        |
| `REDIRECTIONIO_FIREWALL_BYPASS_SYSTEM` | no       | `true` to also bypass Vercel system mitigations (beta feature, requires access) |

### Periodic CI run

```yaml
name: Sync redirection.io IPs in Vercel firewall
on:
    schedule:
        - cron: "0 * * * *"
    workflow_dispatch:
jobs:
    sync:
        runs-on: ubuntu-latest
        steps:
            - uses: actions/setup-node@v4
              with:
                  node-version: 22
            - run: npx -p @redirection.io/vercel-middleware redirectionio-vercel-firewall-sync
              env:
                  VERCEL_TOKEN: ${{ secrets.VERCEL_TOKEN }}
                  VERCEL_PROJECT_ID: ${{ secrets.VERCEL_PROJECT_ID }}
                  VERCEL_TEAM_ID: ${{ secrets.VERCEL_TEAM_ID }}
```

### Vercel Cron Job

Create a route handler (Next.js App Router example, `app/api/redirectionio-firewall/route.ts`):

```typescript
import { createFirewallSyncRouteHandler } from "@redirection.io/vercel-middleware/firewall";

export const GET = createFirewallSyncRouteHandler();
```

Then declare the cron in `vercel.json`:

```json
{
    "crons": [{ "path": "/api/redirectionio-firewall", "schedule": "0 * * * *" }]
}
```

The handler requires the `CRON_SECRET` environment variable: Vercel sends it as `Authorization: Bearer <CRON_SECRET>` when calling cron jobs. Make sure the redirection.io middleware does not handle this route (see `matcherRegex`).

You can also call `syncRedirectionIoFirewallRule(options)` directly from your own code.

## Development

Run the example apps and the lib compilation:

```bash
yarn dev
```

Check your changes:

```bash
yarn build && yarn lint && yarn types && yarn format:check && yarn test
```

The e2e tests run against a started example app (`BASE_URL`, default `http://localhost:3000`):

```bash
yarn build && yarn start:examples
BASE_URL=http://localhost:3000 yarn test:e2e
```

Before making a PR, run `yarn changeset` and select the packages to update. If your changes are not related to a lib
update, simply run `yarn changeset add --empty`.
