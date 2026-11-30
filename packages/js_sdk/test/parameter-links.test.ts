// Links without an API call (SDK contract, "Links without an API call", decision 0035): the
// shared test vectors, run in full, and the behaviour around them. test/fixtures holds a
// byte-identical copy of the contract's vectors file; never edit it here.
import { describe, expect, it } from 'vitest';
import vectorFile from './fixtures/parameter-links-vectors.json' with { type: 'json' };
import {
  SDK_VERSION,
  Strybok,
  UnsupportedLinkError,
  type DeferredLinkStatus,
  type FetchResponseLike,
  type ParameterLinksOptions,
  type ResolvedLink,
  type StrybokError,
  type StrybokOptions,
} from '../src/index.js';
import { pastedClickId } from '../src/deferred.js';
import { FakeLinkSource } from '../src/testing.js';
import { parseStrybokLink } from '../src/url.js';
import { Api, apiBaseUrl, bridge, response, settle } from './helpers.js';

interface LookupCase {
  readonly name: string;
  readonly parameterLinks: ParameterLinksOptions | null;
  readonly url: string;
  readonly lookup: string | null;
}

interface ConfigurationCase {
  readonly name: string;
  readonly parameterLinks: ParameterLinksOptions | null;
  readonly valid: boolean;
}

const vectors = vectorFile as unknown as {
  readonly allowedHosts: readonly string[];
  readonly lookups: readonly LookupCase[];
  readonly configurations: readonly ConfigurationCase[];
};

const { allowedHosts } = vectors;
const resolveRequest = (lookup: string) =>
  `${apiBaseUrl}/v1/public/resolve?url=${encodeURIComponent(lookup)}`;
const keys = { payloadKeys: ['id', 'lang'] };
const host = 'myapp.strybok.link';

describe('the shared vectors', () => {
  it('are all here: 90 lookups and 19 configurations', () => {
    expect(vectors.lookups).toHaveLength(90);
    expect(vectors.configurations).toHaveLength(19);
    expect(allowedHosts).toEqual(['myapp.strybok.link', 'go.example.com']);
  });

  describe('resolveUrl sends exactly the lookup, or rejects without a request', () => {
    for (const vector of vectors.lookups) {
      it(vector.name, async () => {
        const api = new Api();
        const sdk = bridge(api, { allowedHosts, parameterLinks: vector.parameterLinks });
        expect(sdk.isStrybokUrl(vector.url)).toBe(vector.lookup !== null);

        if (vector.lookup === null) {
          const error = await sdk.resolveUrl(vector.url).catch((e: unknown) => e);
          expect(error).toBeInstanceOf(UnsupportedLinkError);
          expect(error).toMatchObject({ kind: 'unsupported_link', url: vector.url });
          expect(api.resolves).toEqual([]);
          return;
        }
        const link = await sdk.resolveUrl(vector.url);
        expect(link.url).toBe(vector.url);
        expect(api.resolves).toHaveLength(1);
        const request = api.resolves[0]!;
        expect(request.url).toBe(resolveRequest(vector.lookup));
        expect(request.query).toEqual({ url: vector.lookup });
        expect(request.init.method).toBe('GET');
        expect(request.init.headers).toEqual({ Accept: 'application/json' });
        expect(request.init.body).toBeUndefined();
      });
    }
  });

  describe('the automatic flow sends exactly the lookup, or drops the URL silently', () => {
    for (const vector of vectors.lookups) {
      it(vector.name, async () => {
        const api = new Api();
        const errors: StrybokError[] = [];
        const received: ResolvedLink[] = [];
        const sdk = bridge(api, {
          allowedHosts,
          parameterLinks: vector.parameterLinks,
          source: new FakeLinkSource({ initialUrl: vector.url }),
          errors,
        });
        sdk.onLink((link) => received.push(link));
        await sdk.initialize();

        expect(errors).toEqual([]);
        if (vector.lookup === null) {
          expect(api.resolves).toEqual([]);
          expect(received).toEqual([]);
          return;
        }
        expect(api.resolves.map((request) => request.url)).toEqual([resolveRequest(vector.lookup)]);
        expect(received.map((link) => link.url)).toEqual([vector.url]);
      });
    }
  });

  describe('configurations are accepted or rejected', () => {
    for (const vector of vectors.configurations) {
      it(`${vector.name}: ${vector.valid ? 'valid' : 'invalid'}`, () => {
        const create = () =>
          new Strybok({
            apiBaseUrl,
            allowedHosts,
            linkSource: new FakeLinkSource(),
            fetch: new Api().fetch,
            parameterLinks: vector.parameterLinks,
          });
        if (!vector.valid) {
          // Exactly like every other invalid option (an invalid apiBaseUrl, say).
          expect(create).toThrow(TypeError);
          expect(create).toThrow(/^Strybok: parameterLinks/);
          return;
        }
        const sdk = create();
        expect(sdk.parameterLinks).toEqual(vector.parameterLinks);
      });
    }
  });
});

describe('parseStrybokLink with payload keys, beyond the vectors', () => {
  const hosts = new Set(allowedHosts);
  const lookup = (url: string, payloadKeys: readonly string[] = ['id', 'lang']) =>
    parseStrybokLink(url, hosts, payloadKeys)?.lookupUrl ?? null;
  const long = (link: string, rest = '') =>
    `https://go.example.com/?link=${encodeURIComponent(link)}${rest}`;

  it.each<[string, string, string | null]>([
    // Values JavaScript can hold but UTF-8 cannot: treated like values that cannot be decoded.
    [
      'a lone surrogate in a payload value',
      `https://${host}/p/1?id=\uD800&lang=uk`,
      `https://${host}/p/1?lang=uk`,
    ],
    [
      'a lone surrogate in a deep link',
      'https://go.example.com/?link=https://example.com/\uDC00',
      null,
    ],
    ['a lone surrogate in apn', `${long('https://example.com/p')}&apn=\uD800`, null],
    // Characters above U+0020 are fine in a deep link, line separators included.
    [
      'U+2028 in a deep link path',
      long('https://example.com/a\u2028b'),
      long('https://example.com/a\u2028b'),
    ],
    ['a backslash in a deep link', long('https://example.com\\@evil.example/'), null],
    ['U+007F in a deep link', long('https://example.com/a\u007f'), null],
    ['an upper-case deep link scheme', long('HTTPS://Example.COM'), long('https://example.com/')],
    [
      'a deep link query right after the host',
      long('https://example.com?id=7&x=1'),
      long('https://example.com/?id=7'),
    ],
    [
      'a deep link payload value that cannot be decoded',
      long('https://example.com/p?id=%E0%A4&lang=uk'),
      long('https://example.com/p?lang=uk'),
    ],
    [
      'utm_* inside a deep link (never a payload key)',
      long('https://example.com/p?utm_source=x', '&utm_source=y'),
      `${long('https://example.com/p')}&utm_source=y`,
    ],
    [
      'payload keys of the outer URL of a long link',
      `${long('https://example.com/p')}&id=7`,
      long('https://example.com/p'),
    ],
    // The deep link's host only has to be made of host characters; the server decides the rest.
    ['a dotted IPv4 deep link host', long('https://192.0.2.1/p'), long('https://192.0.2.1/p')],
    // `link` is found like any key: decoded, first occurrence, a part without "=" is empty.
    [
      'an encoded link key',
      'https://go.example.com/?%6Cink=https%3A%2F%2Fexample.com',
      long('https://example.com/'),
    ],
    ['link without "="', 'https://go.example.com/?link&id=7', null],
    [
      'a link key that cannot be decoded',
      'https://go.example.com/?li%ZZnk=https%3A%2F%2Fexample.com&id=7',
      'https://go.example.com/?id=7',
    ],
    // Route paths, as received.
    ['an encoded slash', `https://${host}/a%2Fb`, `https://${host}/a%2Fb`],
    ['a dot segment spelled with one escape', `https://${host}/a/%2e./b`, null],
    ['a dot segment at the end', `https://${host}/a/..`, null],
    [
      '/_strybok itself is a slug, checked first',
      `https://${host}/_strybok?id=7`,
      `https://${host}/_strybok?id=7`,
    ],
    ['under /_strybok', `https://${host}/_strybok/`, null],
    [
      'a reserved name in another case',
      `https://${host}/Favicon.ico`,
      `https://${host}/Favicon.ico`,
    ],
    // Payload values: C1 control characters are dropped, U+00A0 is kept.
    [
      'U+009F in a payload value',
      `https://${host}/p?id=%C2%9F&lang=uk`,
      `https://${host}/p?lang=uk`,
    ],
    ['U+00A0 in a payload value', `https://${host}/p?id=%C2%A0`, `https://${host}/p?id=%C2%A0`],
  ])('%s', (_name, url, expected) => {
    expect(lookup(url)).toBe(expected);
  });

  it('reads "link" as a payload key on any other path', () => {
    expect(lookup(`https://${host}/product?link=abc`, ['link'])).toBe(
      `https://${host}/product?link=abc`,
    );
    expect(lookup(long('https://example.com/p?link=abc&id=1'), ['link'])).toBe(
      long('https://example.com/p?link=abc'),
    );
  });

  it('without payload keys sends what 0.3.0 sent, or nothing', () => {
    for (const url of [`https://${host}/promo?id=7&utm_source=a`, `https://${host}/a/b`]) {
      expect(parseStrybokLink(url, hosts)).toEqual(parseStrybokLink(url, hosts, null));
    }
    expect(parseStrybokLink(`https://${host}/a/b`, hosts)).toBeNull();
    expect(parseStrybokLink(`https://${host}/a/b`, hosts, [])?.lookupUrl).toBe(
      `https://${host}/a/b`,
    );
  });
});

describe('the option', () => {
  const base: StrybokOptions = {
    apiBaseUrl,
    allowedHosts,
    linkSource: new FakeLinkSource(),
    fetch: new Api().fetch,
  };

  it('is not set by default; null means the same', () => {
    expect(new Strybok(base).parameterLinks).toBeNull();
    expect(new Strybok({ ...base, parameterLinks: null }).parameterLinks).toBeNull();
    expect(new Strybok({ ...base, parameterLinks: undefined }).parameterLinks).toBeNull();
  });

  it('is copied: changing the array afterwards changes nothing', async () => {
    const payloadKeys = ['id'];
    const api = new Api();
    const sdk = bridge(api, { allowedHosts, parameterLinks: { payloadKeys } });
    payloadKeys.push('lang');
    payloadKeys[0] = 'other';
    expect(sdk.parameterLinks).toEqual({ payloadKeys: ['id'] });
    expect(Object.isFrozen(sdk.parameterLinks)).toBe(true);
    expect(Object.isFrozen(sdk.parameterLinks?.payloadKeys)).toBe(true);
    await sdk.resolveUrl(`https://${host}/p/1?id=7&lang=uk&other=x`);
    expect(api.resolves[0]!.query).toEqual({ url: `https://${host}/p/1?id=7` });
  });

  it('ignores fields it does not know', () => {
    const parameterLinks = { payloadKeys: ['id'], routePatterns: ['/p/*'] };
    expect(new Strybok({ ...base, parameterLinks }).parameterLinks).toEqual({
      payloadKeys: ['id'],
    });
  });

  it.each<[string, unknown]>([
    ['a list instead of the object', ['id']],
    ['an object without payloadKeys', {}],
    ['payloadKeys that is not a list', { payloadKeys: 'id' }],
    ['payloadKeys that is a set', { payloadKeys: new Set(['id']) }],
    ['a key that is not a string', { payloadKeys: [7] }],
    ['an undefined key', { payloadKeys: [undefined, 'id'] }],
    ['a key with surrounding spaces (never trimmed)', { payloadKeys: [' id'] }],
    ['true', true],
    ['a string', 'id'],
  ])('rejects %s like any invalid option', (_name, parameterLinks) => {
    expect(() => new Strybok({ ...base, parameterLinks } as unknown as StrybokOptions)).toThrow(
      /^Strybok: parameterLinks/,
    );
  });
});

describe('links without an API call', () => {
  const answer = (fields: Record<string, unknown>) => () =>
    response(200, JSON.stringify({ appId: 'app_1', ...fields }));

  it('deliver the route and payload of the answer, never those of the tapped URL', async () => {
    const api = new Api(
      answer({
        linkId: 'link_path',
        routePath: '/catalog/item',
        payload: { sku: 'A-1' },
        campaign: { source: 'newsletter' },
      }),
    );
    const source = new FakeLinkSource();
    const sdk = bridge(api, { allowedHosts, parameterLinks: keys, source });
    const received: ResolvedLink[] = [];
    sdk.onLink((link) => received.push(link));
    await sdk.initialize();

    const tapped = `https://${host}/product/42?id=7&lang=uk&utm_source=mail#reviews`;
    source.emit(tapped);
    await settle();
    expect(received).toEqual([
      {
        url: tapped,
        linkId: 'link_path',
        appId: 'app_1',
        routePath: '/catalog/item',
        payload: { sku: 'A-1' },
        campaign: { source: 'newsletter' },
        isDeferred: false,
        isProbabilisticMatch: false,
      },
    ]);
  });

  it('deliver a long link with the route and payload of the answer', async () => {
    const api = new Api(
      answer({ linkId: 'link_firebase', routePath: '/product/42', payload: { id: '7' } }),
    );
    const tapped =
      'https://go.example.com/?link=https%3A%2F%2Fexample.com%2Fproduct%2F42%3Fid%3D7&apn=com.example.app';
    const link = await bridge(api, { allowedHosts, parameterLinks: keys }).resolveUrl(tapped);
    expect(link).toMatchObject({
      url: tapped,
      linkId: 'link_firebase',
      routePath: '/product/42',
      payload: { id: '7' },
    });
  });

  it('report app_open with the linkId of the answer', async () => {
    const api = new Api(answer({ linkId: 'link_path_kind', routePath: '/product/42' }));
    const source = new FakeLinkSource();
    const sdk = bridge(api, { allowedHosts, parameterLinks: keys, source, platform: 'android' });
    sdk.onLink(() => {});
    await sdk.initialize();
    source.emit(`https://${host}/product/42?id=7`);
    await settle();
    expect(api.events).toEqual([
      {
        eventId: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
        linkId: 'link_path_kind',
        type: 'app_open',
        platform: 'android',
        sdkVersion: expect.any(String) as unknown,
      },
    ]);
  });

  it('report an address that is no link like an unknown slug: LinkNotFound to onError', async () => {
    const api = new Api(() => response(404));
    const errors: StrybokError[] = [];
    const tapped = `https://${host}/no/such/route`;
    const sdk = bridge(api, {
      allowedHosts,
      parameterLinks: keys,
      source: new FakeLinkSource({ initialUrl: tapped }),
      errors,
    });
    await sdk.initialize();
    expect(errors).toMatchObject([{ kind: 'link_not_found', url: tapped }]);
  });

  it('are de-duplicated by the URL as received, as every link', async () => {
    const api = new Api(answer({ linkId: 'l', routePath: '/p' }));
    const source = new FakeLinkSource();
    const sdk = bridge(api, { allowedHosts, parameterLinks: keys, source });
    const received: ResolvedLink[] = [];
    sdk.onLink((link) => received.push(link));
    await sdk.initialize();
    source.emit(`https://${host}/p/1?id=7&x=1`);
    source.emit(`https://${host}/p/1?id=7&x=1`);
    source.emit(`https://${host}/p/1?id=7&x=2`);
    await settle();
    expect(received.map((link) => link.url)).toEqual([
      `https://${host}/p/1?id=7&x=1`,
      `https://${host}/p/1?id=7&x=2`,
    ]);
    // Two taps, the same lookup: the difference was never sent.
    expect(new Set(api.resolves.map((request) => request.url))).toEqual(
      new Set([resolveRequest(`https://${host}/p/1?id=7`)]),
    );
  });

  it('without the option, every URL of the vectors is handled by the slug rule alone', async () => {
    const hosts = new Set(allowedHosts);
    for (const vector of vectors.lookups) {
      const api = new Api();
      const sdk = bridge(api, { allowedHosts });
      const expected = parseStrybokLink(vector.url, hosts)?.lookupUrl ?? null;
      const sent = await sdk.resolveUrl(vector.url).then(
        () => api.resolves[0]!.query.url,
        () => null,
      );
      expect(sent, vector.name).toBe(expected);
      expect(api.resolves.length, vector.name).toBe(expected === null ? 0 : 1);
      if (vector.parameterLinks === null) expect(sent, vector.name).toBe(vector.lookup);
    }
  });
});

// Decision 0045: the server offers deferred links for path links and long links too, so the
// `url` of a redeem or match answer and a pasted text pass by the rules of links without an API
// call, whether or not `parameterLinks` is set. Only the click id is sent, as before; the route,
// payload and campaign are the answer's.
describe('deferred links of links without an API call', () => {
  const clickId = `dc_${'aB3x'.repeat(8)}`;
  const bundleId = 'com.example.App';
  const redeemPath = '/v1/public/deferred-links/redeem';
  const matchPath = '/v1/public/deferred-links/match';
  const pathLink = `https://${host}/product/42?id=7`;
  const longLink = `https://${host}/?link=https%3A%2F%2Fexample.com%2Fproduct%2F42%3Fid%3D7`;

  /** Survives nothing; enough for one launch. */
  function memoryStore() {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
  }

  /** A redeem or match answer naming `url`, with the route, payload and campaign it read. */
  const deferredAnswer = (url: string, extra: Record<string, unknown> = {}): FetchResponseLike =>
    response(
      200,
      JSON.stringify({
        linkId: 'link_d',
        appId: 'app_1',
        routePath: '/product/42',
        payload: { id: '7' },
        campaign: { source: 'newsletter' },
        url,
        deferred: true,
        ...extra,
      }),
    );

  /** What that answer delivers: everything from the answer, `url` included. */
  const deferredLink = (url: string, isProbabilisticMatch = false): ResolvedLink => ({
    url,
    linkId: 'link_d',
    appId: 'app_1',
    routePath: '/product/42',
    payload: { id: '7' },
    campaign: { source: 'newsletter' },
    isDeferred: true,
    isProbabilisticMatch,
  });

  /** Answers redeem and match with `answer`, and resolve with a normal link. */
  const server = (answer: () => FetchResponseLike) =>
    new Api((request) =>
      request.path === redeemPath || request.path === matchPath
        ? answer()
        : response(200, JSON.stringify({ linkId: 'link_n', appId: 'app_1', routePath: '/n' })),
    );

  interface Launched {
    readonly api: Api;
    readonly sdk: Strybok;
    readonly received: ResolvedLink[];
    readonly statuses: DeferredLinkStatus[];
    readonly errors: StrybokError[];
  }

  function launch(
    api: Api,
    parameterLinks: ParameterLinksOptions | null,
    options: Partial<StrybokOptions>,
    launchUrl: string | null = null,
  ): Launched {
    const received: ResolvedLink[] = [];
    const statuses: DeferredLinkStatus[] = [];
    const errors: StrybokError[] = [];
    const sdk = bridge(api, {
      allowedHosts,
      parameterLinks,
      source: new FakeLinkSource({ initialUrl: launchUrl }),
      errors,
      deferredLinks: true,
      deferredLinkStore: memoryStore(),
      ...options,
    });
    sdk.onDeferredLinkStatus((status) => statuses.push(status));
    sdk.onLink((link) => received.push(link));
    return { api, sdk, received, statuses, errors };
  }

  const android = (
    api: Api,
    parameterLinks: ParameterLinksOptions | null,
    launchUrl: string | null = null,
  ): Launched =>
    launch(
      api,
      parameterLinks,
      {
        platform: 'android',
        androidPackageName: 'com.example.app',
        installReferrerSources: [
          () => ({ status: 'referrer', referrer: `strybok_click=${clickId}` }),
        ],
      },
      launchUrl,
    );

  const ios = (
    api: Api,
    parameterLinks: ParameterLinksOptions | null,
    options: Partial<StrybokOptions> = {},
  ): Launched =>
    launch(api, parameterLinks, { platform: 'ios', iosBundleId: bundleId, ...options });

  async function finished(launched: Launched): Promise<void> {
    await launched.sdk.initialize();
    await expect
      .poll(() => launched.sdk.deferredLinkStatus, { interval: 5 })
      .not.toMatch(/^(checking|pending)$/);
  }

  describe.each<[string, ParameterLinksOptions | null]>([
    ['without parameterLinks', null],
    ['with parameterLinks', keys],
  ])('%s', (_option, parameterLinks) => {
    it.each([
      ['a path link of several segments', pathLink],
      ['a Firebase long link', longLink],
      [
        'a long link on another host of the app',
        'https://go.example.com/?link=https%3A%2F%2Fexample.com%2Fp',
      ],
      ['a path link with a trailing slash', `https://${host}/product/`],
      ['the root', `https://${host}/`],
      ['one slug, as before', `https://${host}/invite777`],
    ])('Android: delivers a redeem answer whose url is %s', async (_case, url) => {
      const launched = android(
        server(() => deferredAnswer(url)),
        parameterLinks,
      );
      await finished(launched);
      expect(launched.sdk.deferredLinkStatus).toBe('delivered');
      expect(launched.statuses).toEqual(['checking', 'delivered']);
      expect(launched.received).toEqual([deferredLink(url)]);
      expect(launched.api.resolves.map((request) => request.path)).toEqual([redeemPath]);
      await settle();
      expect(launched.api.events).toEqual([]); // No app_open for a deferred link.
      expect(launched.errors).toEqual([]);
    });

    it.each([
      ['a host outside allowedHosts', 'https://evil.example/product/42?id=7'],
      ['a reserved path', `https://${host}/favicon.ico`],
      ['a path with //', `https://${host}/product//42`],
      ['a dot segment', `https://${host}/product/../42`],
      ['an encoded dot segment', `https://${host}/product/%2E%2E/42`],
      ['http:', `http://${host}/product/42?id=7`],
      ['a long link whose deep link is not http(s)', `https://${host}/?link=javascript%3Aalert(1)`],
    ])('Android: refuses a redeem answer whose url has %s', async (_case, url) => {
      const launched = android(
        server(() => deferredAnswer(url)),
        parameterLinks,
      );
      await finished(launched);
      expect(launched.sdk.deferredLinkStatus).toBe('failed');
      expect(launched.received).toEqual([]);
      expect(launched.api.resolves.map((request) => request.path)).toEqual([redeemPath]);
      expect(launched.errors).toEqual([]);
    });

    it.each([
      ['path link', `${pathLink}&strybok_click=${clickId}`, pathLink],
      [
        'long link',
        `https://${host}/?link=https%3A%2F%2Fexample.com%2Fp&strybok_click=${clickId}`,
        `https://${host}/?link=https%3A%2F%2Fexample.com%2Fp`,
      ],
    ])('iOS: redeems a pasted %s with the click id only', async (_case, pasted, url) => {
      const launched = ios(
        server(() => deferredAnswer(url)),
        parameterLinks,
      );
      await launched.sdk.initialize();
      expect(await launched.sdk.redeemPastedLink(pasted)).toBe('delivered');
      expect(launched.api.resolves).toHaveLength(1);
      const request = launched.api.resolves[0]!;
      expect(request.url).toBe(`${apiBaseUrl}${redeemPath}`);
      expect(request.init.body).toBe(
        `{"platform":"ios","clickId":"${clickId}","bundleId":"${bundleId}","sdkVersion":"${SDK_VERSION}"}`,
      );
      // The answer's url, never the pasted text with its click id.
      expect(launched.received).toEqual([deferredLink(url)]);
      expect(launched.sdk.deferredLinkStatus).toBe('delivered');
      expect(launched.errors).toEqual([]);
    });

    it.each([
      [
        'a long link whose only click id is inside the deep link',
        `https://${host}/?link=https%3A%2F%2Fexample.com%2Fp%3Fstrybok_click%3D${clickId}`,
      ],
      [
        'a long link whose deep link carries the click id unencoded',
        `https://${host}/?link=https://example.com/p?strybok_click=${clickId}`,
      ],
      ['a reserved path', `https://${host}/favicon.ico?strybok_click=${clickId}`],
      ['a path with //', `https://${host}/product//42?strybok_click=${clickId}`],
      ['a dot segment', `https://${host}/product/../42?strybok_click=${clickId}`],
      ['a path link of another host', `https://evil.example/product/42?strybok_click=${clickId}`],
    ])('iOS: answers notOurs for %s, without a request', async (_case, pasted) => {
      const launched = ios(
        server(() => deferredAnswer(pathLink)),
        parameterLinks,
      );
      await launched.sdk.initialize();
      expect(await launched.sdk.redeemPastedLink(pasted)).toBe('notOurs');
      expect(launched.api.resolves).toEqual([]);
      // Nothing was stored: the right link can still be pasted.
      expect(await launched.sdk.redeemPastedLink(`${pathLink}&strybok_click=${clickId}`)).toBe(
        'delivered',
      );
    });

    it('iOS matching: accepts an answer whose url is a path link, by the same rules', async () => {
      const launched = ios(
        server(() => deferredAnswer(pathLink, { matched: 'probabilistic' })),
        parameterLinks,
        { allowProbabilisticMatching: true, deviceFamily: () => 'iphone', locale: () => 'en-GB' },
      );
      await finished(launched);
      expect(launched.sdk.deferredLinkStatus).toBe('delivered');
      expect(launched.received).toEqual([deferredLink(pathLink, true)]);
      expect(launched.api.resolves.map((request) => request.path)).toEqual([matchPath]);
    });
  });

  it('with the option, a path link that opened the app is a normal link, which wins', async () => {
    const launched = android(
      server(() => deferredAnswer(pathLink)),
      keys,
      `https://${host}/product/7?id=1`,
    );
    await finished(launched);
    expect(launched.sdk.deferredLinkStatus).toBe('superseded');
    expect(launched.received).toMatchObject([{ linkId: 'link_n', isDeferred: false }]);
    expect(launched.api.resolves.map((request) => request.path)).not.toContain(redeemPath);
  });

  it('without the option, a path link that opened the app is not ours and wins nothing', async () => {
    const launched = android(
      server(() => deferredAnswer(pathLink)),
      null,
      `https://${host}/product/7?id=1`,
    );
    await finished(launched);
    expect(launched.sdk.deferredLinkStatus).toBe('delivered');
    expect(launched.received).toEqual([deferredLink(pathLink)]);
    expect(launched.api.resolves.map((request) => request.path)).toEqual([redeemPath]);
  });

  it('takes the click id of a pasted slug, path link or long link', () => {
    const hosts = new Set(allowedHosts);
    const otherId = `dc_${'Zz90'.repeat(8)}`;
    for (const pasted of [
      `https://${host}/invite777?strybok_click=${clickId}`,
      `https://${host}/product/42?id=7&strybok_click=${clickId}`,
      `https://${host}/product/?strybok_click=${clickId}`,
      `https://${host}/?strybok_click=${clickId}`,
      `https://${host}?strybok_click=${clickId}`, // An empty path is read as "/".
      `https://go.example.com/?link=https%3A%2F%2Fexample.com%2Fp&strybok_click=${clickId}`,
      `https://go.example.com/?strybok_click=${clickId}&link=https%3A%2F%2Fexample.com%2Fp`,
      // The long link's own parameter counts, never the one inside the deep link.
      `https://go.example.com/?link=https%3A%2F%2Fexample.com%2Fp%3Fstrybok_click%3D${otherId}&strybok_click=${clickId}`,
    ]) {
      expect(pastedClickId(pasted, hosts), pasted).toBe(clickId);
    }
    for (const pasted of [
      `https://go.example.com/?link=https%3A%2F%2Fexample.com%2Fp%3Fstrybok_click%3D${clickId}`,
      `https://${host}/favicon.ico?strybok_click=${clickId}`,
      `https://${host}/.well-known/x?strybok_click=${clickId}`,
      `https://${host}/a//b?strybok_click=${clickId}`,
      `https://${host}/a/%2e%2e/b?strybok_click=${clickId}`,
      `https://${host}/?link=javascript%3Aalert(1)&strybok_click=${clickId}`,
      `http://${host}/product/42?strybok_click=${clickId}`,
      `https://other.example/product/42?strybok_click=${clickId}`,
    ]) {
      expect(pastedClickId(pasted, hosts), pasted).toBeNull();
    }
  });
});
