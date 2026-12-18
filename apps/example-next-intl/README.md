# redirection.io + next-intl example

A Next.js App Router app localized with [next-intl](https://next-intl.dev), where the redirection.io middleware runs in
front of the next-intl middleware.

## Setup

```bash
cp .env.example .env # then set REDIRECTIONIO_TOKEN
yarn dev             # http://localhost:3002
```

- `src/i18n/routing.ts`: `en` and `fr` locales, `en` by default, every path is prefixed by its locale.
- `src/proxy.ts`: next-intl is given to redirection.io as its `nextMiddleware`.
- `src/instrumentation.ts`: logs the responses of the Node.js server in redirection.io.

```ts
export default createRedirectionIoMiddleware({
    nextMiddleware: createMiddleware(routing),
});
```

## How the two middlewares work together

redirection.io matches the URL requested by the browser, before next-intl adds or detects a locale.

| Request       | Matching rule                                             | Response                                                       |
| ------------- | --------------------------------------------------------- | -------------------------------------------------------------- |
| `/fr/old`     | `/fr/old` → `/fr/new`                                     | 301 to `/fr/new`, next-intl does not run                       |
| `/old`        | `/old` → `/fr/new`                                        | 301 to `/fr/new`, next-intl does not run                       |
| `/about`      | none                                                      | 307 to `/en/about` or `/fr/about`, from next-intl              |
| `/about`      | header rule on `/about`                                   | the 307 of next-intl, with the header of the rule              |
| `/fr/missing` | `/fr/missing` → `/fr`, on 404                             | 302 to `/fr`, once the page answered 404                       |
| `/fr/hello`   | `/fr/hello` → `/fr`, when `Accept-Language` contains `fr` | 302 to `/fr` for a French browser, next-intl answers otherwise |

The response of next-intl (its redirections, the `NEXT_LOCALE` cookie, the `link` hreflang header) is kept, and redirection.io header, body and status rules still apply to it. The `x-next-intl-locale` header set by next-intl is copied to the response before the header rules are applied.

## Writing rules for a localized site

- **Write one rule per locale**, or a rule whose source matches the locale prefix: a rule on `/en/pricing` does not
  match `/fr/pricing`.
- **Redirect to a prefixed target.** A rule `/fr/old` → `/new` sends the visitor to `/new`, then next-intl redirects
  again to `/{locale}/new`, with the locale of the `NEXT_LOCALE` cookie or of `Accept-Language`: the visitor may land on
  `/en/new`.
- **A rule on an unprefixed path** (`/old`) matches the first request only, before next-intl redirects it to
  `/{locale}/old`.

## End-to-end tests

With the app started (`yarn build && yarn start`), and a project holding the rules used by `e2e/`:

```bash
BASE_URL=http://localhost:3002 yarn test:e2e
```
