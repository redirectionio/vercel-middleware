## 0.6.0

### Minor Changes

- Outside Vercel (`next start`, self-hosting), the instrumentation now logs every request, with the real status code and the socket address as client IP, and the middleware no longer reads the Next.js build manifests nor logs. The instrumentation is therefore required to log requests outside Vercel. On Vercel, the logging is unchanged; the README documents the limits of the static pages detection (Edge runtime, Next.js 15) and the size of the Edge middleware.
- The instrumentation now applies the same `matcherRegex` as the middleware: requests excluded by it (such as `/api/*` routes by default) are no longer logged nor sent to the agent. Pass `registerRedirectionIoInstrumentation({ matcherRegex })` to change it. `matcherRegex: null` now also disables the default matcher with the `next` helper.
- The default `matcherRegex` now handles URLs with a document extension at any level (`/old-page.html`, `/page.php`, `/robots.txt`…), which were ignored at the root, so that legacy URLs can be redirected; static assets (`.js`, `.css`, images, fonts, `.map`…) are now ignored at any level. The instrumentation ignores the same static assets.
- Add a Vercel firewall sync (`/firewall` export and `redirectionio-vercel-firewall-sync` CLI) to allow redirection.io managed instances IPs
- Do not send the `cookie`, `authorization`, `proxy-authorization` and `x-api-key` request headers to the redirection.io agent by default. Rules triggered on these headers (including the Basic Auth "Request a password for a folder" recipe) now require `REDIRECTIONIO_FORWARDED_SENSITIVE_HEADERS` (comma-separated header names) to keep working.

### Patch Changes

- Abort the requests to the redirection.io agent when they time out (`REDIRECTIONIO_TIMEOUT` for the action, 5 seconds for the log) instead of leaving them and their timer running, and ignore error responses of the agent (401, 403, 429, 5xx…) with a clear error message instead of building an action from their body.
- Fix empty or broken proxified responses on Vercel (rules adding response headers or filtering the body): drop the `content-encoding` and `content-length` headers once the body has been decoded by `fetch()` or rewritten by a body filter, and abort the response stream instead of leaving it pending when the backend body or the filter fails.
- Build the middleware config of the `next` helper once, when the middleware is created, instead of on every request.
- Fix the Edge middleware build with Turbopack, which failed on the `process.cwd` and `process.getBuiltinModule` calls used to read the Next.js build manifests, and no longer call them outside the Node.js runtime.
- Load `node:diagnostics_channel` with `process.getBuiltinModule()` in the instrumentation when `require()` is not defined (ES module build loaded without a bundler), without making Next.js warn about a Node.js module in the Edge instrumentation bundle.
- Send the incoming request headers to the redirection.io agent from the middleware. They were previously always empty, so rules triggered on a request header (User-Agent, Accept-Language, Referer…) never matched. Sensitive headers are still filtered as before.
- Read the `set-cookie` headers with `Headers.getSetCookie()` instead of splitting them on commas, which broke cookies with a comma in their value.
- Stop exposing the `x-redirectionio-action` and timing headers in responses by default; set `REDIRECTIONIO_DEBUG_HEADERS=true` to re-enable them.
- Never let an error of the instrumentation reach the Node.js process (uncaught exception), and log requests without `Host` or `x-forwarded-proto` header with `localhost` and the protocol of the connection instead of an `undefined://undefined` URL.
- Keep the rewrite, overridden request headers, cookies and response headers set by `previousMiddleware` / `nextMiddleware` in the final response, and match redirection.io rules against the public URL instead of the rewritten one.
- Keep the request headers and method given to `previousMiddleware` and `nextMiddleware` on Next.js 14 and 15 Edge middlewares, which dropped them (for example the request headers overridden by `previousMiddleware` never reached the page).
- Fix the Next.js 14 build (`Module not found: Can't resolve 'ws'`): the middleware and the instrumentation no longer import the `@vercel/functions` entry point, which pulls an optional `ws` dependency.
- Build the `NextRequest` passed to chained middlewares with the Next.js config of the original request, so `nextUrl.basePath`, `nextUrl.locale` and `trailingSlash` are correct.
- Bind the anti-loop marker of proxified requests to the method and path of the request, with a 60 seconds lifetime, and remove it from the request headers given to the application. It was a fixed value derived from the token: once leaked (for example by an error tracker capturing the request headers), it allowed to bypass the middleware until the token was rotated. A request with an invalid marker is handled normally but never proxified again.
- Log a request rewritten by a chained middleware with its public URL and the action computed by the middleware: on Vercel, the query of the rewrite added to the URL of the function made the instrumentation reject the signed data, fetch the action again and log the rewritten query. With `next start`, these requests are now logged instead of being mistaken for a middleware invocation.
- Detect React Server Components requests (`RSC`, `Next-Router-Prefetch`, `Next-Router-Segment-Prefetch`, `Next-Router-State-Tree` headers, `_rsc` parameter): redirections still apply to client-side navigations and prefetches but they are never proxified nor body-filtered, the `_rsc` parameter is no longer sent to the agent, prefetches are no longer logged, and the instrumentation no longer requests the action a second time for each RSC request.
- Prevent clients from bypassing the middleware with the `x-redirectionio-middleware` header or the `Vercel Edge Functions` user agent: the anti-loop marker is now an HMAC derived from the redirection.io token, and requests carrying an invalid marker are handled normally.
- Stop trusting client-provided `x-redirectionio-*` request headers in the instrumentation: the middleware now forwards the action and timings through signed request header overrides, bound to the request method, path and query and rejected when older than 60 seconds, and unsigned values are ignored.
- Subscribe the instrumentation only once per process, so that a hot reload in development or a second `registerRedirectionIoInstrumentation()` call no longer logs every request several times (the latest config is used).
- Log each request exactly once on Vercel: the middleware logs the responses it produces itself (redirections, custom statuses, proxified responses) with `waitUntil`, the instrumentation logs the other requests with `waitUntil` and now ignores Vercel internal requests (`/_vercel/*`) and Node.js middleware invocations, and the `logged` option is honored again. Logs sent by the middleware now include the request headers (user agent, referrer…). Static and ISR pages served from the Vercel CDN are not logged.
- Log static pages, ISR pages and the static 404 page on Vercel: a Node.js middleware reads the Next.js build manifests to log, with their status, the requests it lets through to pages served from the CDN cache, while dynamic routes are still logged by the instrumentation with their real status. The instrumentation also ignores ISR renders requested by the Vercel cache, and strips the route params Vercel adds to the query of dynamic routes (`nxtP*`) so that it recognizes the data signed by the middleware.
- Stop buffering the whole body of every matched request (uploads…) in the middleware: the body is streamed to the deployment only when the request is proxified, and given to chained middlewares as a clone.
- Only use a trusted client IP for the agent and the logs: the `x-real-ip` header set by Vercel when running on Vercel, the socket address in the instrumentation elsewhere (read when the request starts, as it is lost once the connection is closed). A `x-real-ip` header sent by the client is no longer trusted outside Vercel.
- Update dependencies (`@vercel/functions` v3, `@redirection.io/redirectionio`) and drop the deprecated `@vercel/edge` package: `next()` now comes from `@vercel/functions/middleware`, with the same implementation, and the `RequestContext` type of the middleware is declared by the library with the same shape.
- Send the real version of the library in the `User-Agent` of the agent requests and in the `proxy` field of the logs (`redirection-io-vercel-middleware/<version>`), instead of a hard-coded `0.5.2` prefixed twice with `vercel-edge-middleware/`.
- Validate the environment variables: an invalid `REDIRECTIONIO_TIMEOUT` (not a positive integer), boolean (other than `true`/`false`) or header list now logs a warning and falls back to the default value, instead of making every agent request time out immediately.
- Fix the import of `@redirection.io/vercel-middleware/webpack` from an ES module Next config (`next.config.mjs`): the `import` export pointed to a missing `webpack.mjs` file and the module relied on `__dirname`.

## 0.5.1 - 23/03/2026

- Add support for ESM and CJS
- Fix clone request that modified the URL
- Add Webpack support

## 0.5.0 - 25/02/2026

- Improve the logging feature by using instrumentation
- Get rid of the light mode support that is now useless

## 0.4.0 - 07/11/2024

- Add light mode support
- [Skip redirectionio for server actions and components](https://github.com/redirectionio/vercel-middleware/pull/8)

## 0.3.12 - 05/11/2024

- It is now recommended to avoid using this middleware on `/api`, `/_next`, `/_static` or `/_vercel` paths to avoid
  buggy behavior from vercel
- Allow to configure a specific matcher to avoid executing this middleware on same paths, by default this middleware
  will not be executed on `/api`, `/_next`, `/_static` or `/_vercel` paths

## 0.3.11 - 16/10/2024

- Avoid sending empty header name to libredirectionio
- Update libredirectionio dependency

## 0.3.10 - 16/10/2024

- Add prettier to format code
- Add cache no store for middleware requests
- Skip middleware for "Vercel Edge Functions" user agent

## 0.3.9 - 09/10/2024

- Set next.js as an optional peer dependency

## 0.3.8 - 16/08/2024

- Fix infinite loop on some cases
- Avoid following redirections on middleware requests

## 0.3.7 - 02/08/2024

- Fix next and previous middleware skipped if there is no token

## 0.3.5 - 30/05/2024

- Fix creating a new request when using a next js request

## 0.3.0 - 28/05/2024

- Add support for next.js

## 0.2.1 - 28/05/2024

- Rebuild js files to fix an issue with the package

## 0.2.0 - 28/05/2024

- Initial release
