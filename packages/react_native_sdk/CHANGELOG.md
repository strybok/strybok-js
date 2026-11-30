## 0.6.0

- Ships `@strybok/js` 0.6.0: resolving sends the link as `POST /v1/public/resolve` with the JSON
  body `{"url": "<lookup>"}` and no query string, never in the request URL (before: a `GET` with
  the lookup as the `url` query parameter). A link's path can hold a secret, and request URLs end
  up in proxy and platform logs; request bodies do not. The lookup, the timeout, the retries, the
  errors and the other requests are unchanged, and there is no fallback to `GET`. Needs the
  Strybok API of 2026-11-30 or later; api.strybok.com has it. No change to the public API and no
  code change in this package; its tests check the request through `createStrybok`. Unit-tested
  only; never run on a device.

## 0.5.0

- Deferred links of links without an API call from `@strybok/js` 0.5.0 (decision 0045), with or
  without `parameterLinks`: a restored link may now be a path link
  (`https://<host>/product/42?id=7`) or a Firebase long link (`https://<host>/?link=…`), from the
  install referrer on Android and from the pasted link on iOS. It is delivered with the route,
  payload and campaign of the server's answer; only the click id is sent, as before. Older
  versions deliver only deferred links whose path has one segment. No code change in this
  package and nothing else changes. Unit-tested only; never run on a device.
- `createLink` from the next `@strybok/js`: every attempt of one call sends the same random
  `Idempotency-Key` (decision 0037), and `409 IDEMPOTENCY_KEY_IN_USE` is retried like a 5xx
  (counted in `maxRetries`, after `Retry-After` when that is longer than the usual pause, at most
  5 seconds), so a retry after a lost answer never creates a second link.
  `422 IDEMPOTENCY_KEY_REUSED` is a `StrybokValidationError`. Without `crypto.getRandomValues`
  (no polyfill) the key comes from `Math.random`. No code of this package changed; its tests
  cover the header through `createStrybok`. Unit-tested only; never run on a device.

## 0.4.0

- Links without an API call from `@strybok/js` 0.4.0, optional and off by default: pass
  `parameterLinks: { payloadKeys: [...] }` (the value of `parameterLinks` in the application's
  integration guide) to `createStrybok`, and path links (`https://<host>/product/42?id=7`) and
  Firebase long links (`https://<host>/?link=…`) are delivered with the route and payload the
  server read. Of the query only the configured keys and the `utm_*` values are sent; an invalid
  option makes `createStrybok` throw. Without the option nothing changes. Unit-tested only; never
  run on a device.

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
  application's publishable key as `clientKey` to `createStrybok`.

## 0.1.0

- Initial version: `createStrybok` (links from `Linking`, platform from `Platform.OS`), the
  `useStrybokLink` hook, `reactNativeLinkSource` / `createLinkingSource`, and the whole
  `@strybok/js` API re-exported; `FakeLinkSource` in `@strybok/react-native/testing`.
