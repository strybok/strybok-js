import type { FetchRequestInit, FetchResponseLike } from '@strybok/js';

export const host = 'my-app.strybok.link';
export const apiBaseUrl = 'https://api.strybok.com';
export const invite = `https://${host}/invite777`;
/** Where every resolve request goes: never with a query, whatever is resolved. */
export const resolveEndpoint = `${apiBaseUrl}/v1/public/resolve`;

/** What a resolve request looks up: the `url` of its JSON body (empty when there is none). */
export function lookupOf(init: FetchRequestInit): string {
  const url = (JSON.parse(init.body ?? 'null') as { url?: unknown } | null)?.url;
  return typeof url === 'string' ? url : '';
}

export interface FakeApi {
  /** The URLs of the requests other than events: resolve calls, unless a test makes others. */
  readonly resolves: string[];
  /** What each of these requests looked up. */
  readonly lookups: string[];
  readonly events: Record<string, unknown>[];
  fetch(url: string, init: FetchRequestInit): Promise<FetchResponseLike>;
}

/** Answers every resolve call with route `/p/<slug>` and records `app_open` events. */
export function fakeApi(): FakeApi {
  const resolves: string[] = [];
  const lookups: string[] = [];
  const events: Record<string, unknown>[] = [];
  return {
    resolves,
    lookups,
    events,
    fetch(url, init) {
      if (url.endsWith('/v1/public/events')) {
        events.push(JSON.parse(init.body ?? 'null') as Record<string, unknown>);
        return Promise.resolve({ status: 202, text: () => Promise.resolve('') });
      }
      resolves.push(url);
      const lookup = lookupOf(init);
      lookups.push(lookup);
      const slug = lookup.split('/').pop() as string;
      const body = JSON.stringify({
        linkId: `link_${slug}`,
        appId: 'app_1',
        routePath: `/p/${slug}`,
        payload: { slug },
      });
      return Promise.resolve({ status: 200, text: () => Promise.resolve(body) });
    },
  };
}

export function settle(ms = 20): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
