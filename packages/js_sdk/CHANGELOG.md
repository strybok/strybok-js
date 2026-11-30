## 0.6.0

- `resolveUrl` and the automatic flow send the link in the body, never in the request URL:
  `POST /v1/public/resolve` without a query string, with `Content-Type: application/json` and
  the JSON object `{"url": "<lookup>"}`. Before, the lookup was the `url` query parameter of a
  `GET`. A link's path can hold a secret (a gallery's access token, say), and request URLs end up
  in proxy and platform logs; request bodies do not. In a browser or WebView the request now
  needs a CORS preflight, which the API answers.
- The lookup itself is unchanged: the host, the path, the values of the `parameterLinks` keys and
  the `utm_*` values, never the rest of the query or the fragment. So are the timeout, the
  retries, how 200, 404, other 4xx, 5xx and network errors map to errors, and the deferred-link
  and `app_open` requests. There is no fallback to `GET`.
- Needs the Strybok API of 2026-11-30 or later, which accepts both forms; api.strybok.com has it.
  Older versions keep sending the `GET`, which it still answers.
- No change to the public API. A custom `fetch` now gets a `POST` with a string `body` for
  resolving too, as it already did for `createLink`, deferred links and events.
- Unit-tested only: never run on a device or against the production API.

## 0.5.0

- Deferred links of links without an API call (decision 0045). The server now offers deferred
  links for path links and Firebase long links too, and the SDK accepts them **with or without
  `parameterLinks`**: the `url` of a redeem or match answer and the text passed to
  `redeemPastedLink` may be a link with one slug, a route path (`https://<host>/product/42?id=7`)
  or a long link (`https://<host>/?link=…`), by the rules the option applies to tapped links. A
  `url` on a host outside `allowedHosts`, a reserved path such as `/favicon.ico`, a path with
  `//` or a dot segment, or `http:` is still refused: status `failed`, nothing delivered.
- In a pasted text the click id is the first `strybok_click` of the URL's own query. For a long
  link that is a parameter next to `link`, never one inside the deep link; a text whose only id
  is inside the deep link is `notOurs`, and nothing is sent.
- Only the click id is sent, as before. The delivered link has `url` = the answer's `url` and the
  `routePath`, `payload` and `campaign` of the answer, never read from the URL.
- Older versions deliver only deferred links whose path has one segment. For a path link of
  several segments or a long link, Android ends with `failed` (the id is used up), and on iOS
  the pasted link is `notOurs` and nothing is sent.
- Tapped links and statuses are as in 0.4.0; `createLink` changes as below. Unit-tested only:
  never run on a device or against the production API.
- `createLink` sends an `Idempotency-Key` (decision 0037): a random UUID v4, made once per call
  and sent as a quoted string with every attempt of that call — the first one and each retry —
  and with no other request. A retry that reaches the service while the first attempt still
  runs, or after its answer was lost, gets the link of that attempt instead of a second one.
- `409 IDEMPOTENCY_KEY_IN_USE` (an earlier attempt of the call still runs) is retried like a
  5xx: it counts against `maxRetries`, and the pause before the next attempt is the usual one or
  the answer's `Retry-After` when that is longer, at most 5 seconds. When the attempts run out
  the error is `StrybokServerError` with `statusCode` 409. A 409 with another code is still not
  retried. A browser or WebView `fetch` cannot read `Retry-After` from the API (it is not
  exposed to other origins), so there the pause is the usual one.
- `422 IDEMPOTENCY_KEY_REUSED` (one key with two different bodies, which the SDK never sends) is
  a `StrybokValidationError` with the service's message, not retried.
- Where `crypto.getRandomValues` is missing (React Native without a polyfill) the key comes from
  `Math.random`, as event ids do.
- Unit-tested only: never run on a device or against the production API.

## 0.4.0

- Links without an API call, optional and off by default: the new option
  `parameterLinks: { payloadKeys: [...] }` (type `ParameterLinksOptions`), the value of
  `parameterLinks` in the application's integration guide (`GET /v1/apps/:appId/integration`).
  With it the SDK also accepts path links (`https://<host>/product/42?id=7`: a path of at most
  512 characters without `//`, dot segments or a reserved name such as `/.well-known/…` or
  `/favicon.ico`) and Firebase long links (`https://<host>/?link=…` with an `http(s)` deep link),
  in the automatic flow and in `resolveUrl`. It sends the path as received and, of the query,
  only the configured payload keys (first occurrence, 1–256 characters, no control characters,
  re-encoded) and the `utm_*` values; for a long link the deep link rebuilt from its scheme,
  host, path and payload keys, plus `apn` and `ibi`. Never the fragment or any other parameter.
- The delivered link has the `routePath` and `payload` of the server's answer, never the tapped
  path; `app_open` reports the answer's `linkId`. An address of the app's hosts that passes the
  rules but is no link reaches `onError` as `LinkNotFoundError`.
- An invalid option (more than 20 keys, a key twice, a key that is not 1–40 characters of
  `A-Z a-z 0-9 _ . -`, starts with `utm_` or is `st`, `sd`, `si` or `strybok_click`) makes the
  constructor throw a `TypeError`, like any invalid option. `parameterLinks` on the instance is
  the validated, frozen copy (`null` when the option is not set).
- Without the option nothing changes: only one-slug links are accepted and every request is
  exactly the one 0.3.0 sent. Deferred links accept only one-slug links with or without it, in
  the server's answer and in a pasted text.
- Tested against all shared test vectors of the SDK contract (75 URLs, 19 options).
  Unit-tested only: never run on a device or against the production API.

## 0.3.0

- Campaign values. A resolved link has `campaign` (type `LinkCampaign`): the optional strings
  `source`, `medium`, `campaign`, `term` and `content`. It is never `null` and is an empty object
  when the link has none. The values are the link's defaults, overridden by the `utm_*`
  parameters of the URL that was tapped; treat them as untrusted labels.
- Resolving now sends the five `utm_*` parameters of the tapped URL (`utm_source`, `utm_medium`,
  `utm_campaign`, `utm_term`, `utm_content`) when their value is 1–64 characters of
  `A-Z a-z 0-9 . _ ~ -`. Every other query parameter and the fragment are still never sent, and
  a URL without such a parameter produces exactly the request of 0.2.0.
- The `app_open` event carries the `campaign` that resolving returned; it is left out when empty.
- Deferred links, optional and off by default (`deferredLinks`, or `enableDeferredLinks()` after
  start): restore a link that was tapped before the app was installed. The package has no native
  code, so the app supplies a persistent `deferredLinkStore` (required; without it the status is
  `disabled`), on Android `androidPackageName` and `installReferrerSources` (functions returning
  the store's install referrer), on iOS `iosBundleId` and the pasted text for
  `redeemPastedLink(text)`. `allowProbabilisticMatching` (iOS, with `deviceFamily` and `locale`
  callbacks, optionally `pasteboardMayContainLink` and `skipPastedLink()`) is off by default and
  forbidden by Apple's rules. New: `deferredLinkStatus`, `onDeferredLinkStatus`, the types
  `DeferredLinkStatus`, `PastedLinkResult`, `InstallReferrerSource`, `InstallReferrerAnswer`,
  `DeferredLinkStore`. A deferred link is delivered through `onLink` at most once per
  installation, never by `getInitialLink()`, without an `app_open` event, and is dropped when a
  normal link arrived first. Unit-tested only; not verified on a device.
- Every `ResolvedLink` has `isDeferred` and `isProbabilisticMatch` (`false` unless the link was
  restored after an installation, or guessed by probabilistic matching).
- Not source-breaking for apps. Code that builds a `ResolvedLink` object itself (a test double,
  for example) has to add `campaign: {}`, `isDeferred: false` and `isProbabilisticMatch: false`.

## 0.2.0

- `createLink(routePath, { payload, title, description, imageUrl })` creates a short link to
  share and resolves with `{ url, slug, routePath, linkId }`. It needs the new `clientKey` option
  (the application's publishable key), runs only when called and works without `initialize()`.
  Timeouts, network errors and 5xx are retried with an identical request.
- New errors: `StrybokUnauthorizedError`, `RouteNotAllowedError` (`routePath`),
  `StrybokRateLimitedError` (`retryAfterSeconds`), `StrybokValidationError` (`statusCode`,
  `issues`); new kinds `unauthorized`, `route_not_allowed`, `rate_limited`, `validation`.
- `FetchResponseLike` may have `headers` (`get(name)`); only `Retry-After` is read. Transports
  without it keep working.

## 0.1.0

- Initial version: `Strybok` with `initialize`, `onLink`, `getInitialLink`, `resolveUrl`,
  `isStrybokUrl`, `dispose`; pluggable `LinkSource` and `fetch`; host allowlist with a strict
  built-in URL parser; duplicate-delivery protection; timeout (AbortController) and retry; typed
  errors; best-effort `app_open` events; `FakeLinkSource` test helper in `@strybok/js/testing`.
