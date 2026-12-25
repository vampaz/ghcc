import type { APIRoute } from 'astro';
import { getRuntime } from '@/server/runtime';

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (!header) {
    return false;
  }
  const trimmed = header.trim();
  if (trimmed === '*') {
    return true;
  }
  return trimmed
    .split(',')
    .map((part) => part.trim().replace(/^W\//, ''))
    .includes(etag);
}

export const GET: APIRoute = async ({ request }) => {
  const { snapshotService, metricsStore } = getRuntime();
  const url = new URL(request.url);
  const waitForInFlight = url.searchParams.get('wait') === '1';
  const result = await snapshotService.getSnapshot({
    waitForInFlight,
    progressive: request.headers.get('x-ghcc-progressive') === '1',
    afterEtag: request.headers.get('if-none-match'),
  });
  const refreshingHeader: Record<string, string> = result.isRefreshing
    ? { 'x-ghcc-refreshing': '1' }
    : {};

  if (
    !result.isRefreshing &&
    matchesIfNoneMatch(request.headers.get('if-none-match'), result.etag)
  ) {
    return new Response(null, {
      status: 304,
      headers: {
        etag: result.etag,
        'cache-control': 'no-cache',
      },
    });
  }

  if (!result.isRefreshing) void metricsStore.record(result.snapshot);

  return new Response(JSON.stringify(result.snapshot), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      etag: result.etag,
      'cache-control': result.isRefreshing ? 'no-store' : 'no-cache',
      ...refreshingHeader,
    },
  });
};
