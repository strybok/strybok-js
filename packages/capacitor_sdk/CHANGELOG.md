## 0.6.0

- Ships `@strybok/js` 0.6.0: resolving sends the link as `POST /v1/public/resolve` with the JSON
  body `{"url": "<lookup>"}` and no query string, never in the request URL (before: a `GET` with
  the lookup as the `url` query parameter). On iOS and Android it goes through `CapacitorHttp`
  like every request, which gets the body as a JSON value; on the web platform the WebView
  `fetch` sends it after a CORS preflight, which the API answers. A link's path can hold a
  secret, and request URLs end up in proxy and platform logs; request bodies do not. The lookup,
  the timeout, the retries, the errors and the other requests are unchanged, and there is no
  fallback to `GET`. Needs the Strybok API of 2026-11-30 or later; api.strybok.com has it. No
  change to the public API and no code change in this package; its tests check the request
  through the native HTTP transport. Unit-tested only; never run on a device.

## 0.5.0

- Deferred links of links without an API call from `@strybok/js` 0.5.0 (decision 0045), with or
  without `parameterLinks`: a restored link may now be a path link
  (`https://<host>/product/42?id=7`) or a Firebase long link (`https://<host>/?link=…`), from the
  install referrer on Android and from the pasted link on iOS. It is delivered with the route,
  payload and campaign of the server's answer; only the click id is sent, through `CapacitorHttp`
  as before. Older versions deliver only deferred links whose path has one segment. No code change
  in this package and nothing else changes. Unit-tested only; never run on a device.
- `createLink` from the next `@strybok/js`: every attempt of one call sends the same random
  `Idempotency-Key` (decision 0037), through `CapacitorHttp` like every request, and
  `409 IDEMPOTENCY_KEY_IN_USE` is retried like a 5xx (counted in `maxRetries`, after
  `Retry-After` when that is longer than the usual pause, at most 5 seconds), so a retry after a
  lost answer never creates a second link. `422 IDEMPOTENCY_KEY_REUSED` is a
  `StrybokValidationError`. No code of this package changed; its tests cover the header through
  the native HTTP transport. Unit-tested only; never run on a device.

## 0.4.0

- Links without an API call from `@strybok/js` 0.4.0, optional and off by default: pass
  `parameterLinks: { payloadKeys: [...] }` (the value of `parameterLinks` in the application's
  integration guide) to `createStrybok`, and path links (`https://<host>/product/42?id=7`) and
  Firebase long links (`https://<host>/?link=…`) are delivered with the route and payload the
  server read. Of the query only the configured keys and the `utm_*` values are sent, through
  `CapacitorHttp` like every request; an invalid option makes `createStrybok` throw. Without the
  option nothing changes. Unit-tested only; never run on a device.

## 0.3.0

- Campaign values from `@strybok/js` 0.3.0: a resolved link has `campaign` (`LinkCampaign`, the
  optional strings `source`, `medium`, `campaign`, `term`, `content`; empty when there are none).
  The five `utm_*` parameters of the tapped URL are sent when resolving, nothing else of the
  query is, and the `app_open` event reports the resolved values. Nothing to change in app code.
- Deferred links from `@strybok/js` 0.3.0, optional and off by default (`deferredLinks`,
  `enableDeferredLinks()`, `redeemPastedLink`, `deferredLinkStatus`; `isDeferred` and
  `isProbabilisticMatch` on every resolved link). This package adds no native code and no store
  integration: the app passes a persistent `deferredLinkStore` (without it the feature stays
  `disabled`), the install referrer sources and `androidPackageName` on Android, `iosBundleId`
  and the pasted text on iOS. The platform comes from the adapter as before. Unit-tested only.

## 0.2.0

- `createLink` and its errors from `@strybok/js` 0.2.0: create a short link to share. Pass the
  application's publishable key as `clientKey` to `createStrybok`. On iOS and Android the request
  is sent through `CapacitorHttp`, like resolving.
- The `CapacitorHttp` transport passes response headers on (needed for `Retry-After`).

## 0.1.0

- Initial version: `createStrybok` (links from `@capacitor/app`, platform from
  `Capacitor.getPlatform()`, native HTTP through `CapacitorHttp` on iOS and Android),
  `capacitorLinkSource` / `createCapacitorLinkSource`, `capacitorHttpFetch` /
  `createCapacitorHttpFetch`, and the whole `@strybok/js` API re-exported; `FakeLinkSource` in
  `@strybok/capacitor/testing`.
