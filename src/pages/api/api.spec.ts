// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { APIContext } from 'astro';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as getHealth } from '@/pages/api/health';
import { DELETE as deletePreset, GET as getPresets, POST as postPreset } from '@/pages/api/presets';
import { GET as getPullDetail } from '@/pages/api/pull/[owner]/[repo]/[number]';
import { POST as autoMergeRoute } from '@/pages/api/pull/[owner]/[repo]/[number]/auto-merge';
import { GET as getCheckSummary } from '@/pages/api/pull/[owner]/[repo]/[number]/checks/[checkRunId]/summary';
import { POST as postToggleDraft } from '@/pages/api/pull/[owner]/[repo]/[number]/draft';
import { POST as postPullLabels } from '@/pages/api/pull/[owner]/[repo]/[number]/labels';
import { POST as postMergePull } from '@/pages/api/pull/[owner]/[repo]/[number]/merge';
import { POST as postRerunFailed } from '@/pages/api/pull/[owner]/[repo]/[number]/rerun-failed';
import { POST as postReview } from '@/pages/api/pull/[owner]/[repo]/[number]/review';
import { POST as postReviewers } from '@/pages/api/pull/[owner]/[repo]/[number]/reviewers';
import { POST as postThreadReply } from '@/pages/api/pull/[owner]/[repo]/[number]/threads/[threadId]/reply';
import { POST as postThreadResolve } from '@/pages/api/pull/[owner]/[repo]/[number]/threads/[threadId]/resolve';
import { POST as postTriage } from '@/pages/api/pull/[owner]/[repo]/[number]/triage';
import { POST as postUpdateBranch } from '@/pages/api/pull/[owner]/[repo]/[number]/update-branch';
import { isAllowedSameOriginPost, POST as postRefresh } from '@/pages/api/refresh';
import { GET as getRepoLabels } from '@/pages/api/repo/[owner]/[repo]/labels';
import { GET as getRepoReviewers } from '@/pages/api/repo/[owner]/[repo]/reviewers';
import { GET as getShipRadar } from '@/pages/api/ship-radar';
import { GET as getSnapshot } from '@/pages/api/snapshot';
import type { TokenStore } from '@/server/auth';
import {
  FIXTURE_NOW_MS,
  VIEWER_LOGIN,
  fixtureArchivedRepo,
  fixtureNoCiRollup,
} from '@/server/derive/__fixtures__/pull-requests';
import {
  createGitHubClient,
  selectFailedLatestWorkflowRunIds,
  type GitHubClient,
} from '@/server/github-client';
import { MetricsStore } from '@/server/metrics-store';
import { getRuntime, setRuntimeForTesting } from '@/server/runtime';
import { createSnapshotService } from '@/server/snapshot-service';

const metricsStore = new MetricsStore(join(tmpdir(), 'ghcc-api-spec-metrics.jsonl'));
import { StateStore } from '@/server/state-store';
import type { SnapshotResponse } from '@/types/pr';

const TEST_SECRET = 'gho_SuperSecretTokenNeverExpose999';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function makeApiContext(
  request: Request,
  params: Record<string, string | undefined> = {},
): APIContext {
  return {
    request,
    params,
  } as unknown as APIContext;
}

describe('API routes (mocked fetch)', () => {
  const dirs: string[] = [];

  async function setupRuntime(fetchFn: typeof fetch, nowFn: () => number = () => FIXTURE_NOW_MS) {
    const dir = await mkdtemp(join(tmpdir(), 'ghcc-api-'));
    dirs.push(dir);
    const stateStore = new StateStore(join(dir, 'state.json'));
    const tokenStore: TokenStore = {
      getToken: vi.fn<TokenStore['getToken']>().mockResolvedValue(TEST_SECRET),
      reloadToken: vi.fn<TokenStore['reloadToken']>().mockResolvedValue(TEST_SECRET),
      getLogin: vi.fn<TokenStore['getLogin']>().mockResolvedValue(VIEWER_LOGIN),
      getTokenSource: vi.fn<TokenStore['getTokenSource']>().mockReturnValue('gh-cli'),
      peekToken: vi.fn<TokenStore['peekToken']>().mockReturnValue(TEST_SECRET),
    };
    const githubClient = createGitHubClient({ tokenStore, fetchFn, now: nowFn });
    const snapshotService = createSnapshotService({
      tokenStore,
      githubClient,
      stateStore,
      now: nowFn,
    });
    setRuntimeForTesting({ tokenStore, githubClient, stateStore, metricsStore, snapshotService });
    return { snapshotService };
  }

  afterEach(async () => {
    setRuntimeForTesting(null);
    while (dirs.length > 0) {
      const dir = dirs.pop();
      if (dir) {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  it('serves /api/health without leaking token', async () => {
    await setupRuntime(vi.fn<typeof fetch>());
    const res = await getHealth(makeApiContext(new Request('http://127.0.0.1:4321/api/health')));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(TEST_SECRET);
    expect(JSON.parse(text)).toEqual({
      gh: 'ok',
      login: VIEWER_LOGIN,
      tokenSource: 'gh-cli',
    });
  });

  it('returns 304 Not Modified when If-None-Match matches Snapshot ETag', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
            rateLimit: {
              limit: 5000,
              cost: 1,
              remaining: 4999,
              resetAt: '2026-11-24T13:00:00.000Z',
            },
          },
        });
      }
      return jsonResponse({
        data: {
          search: { nodes: [] },
          rateLimit: { limit: 5000, cost: 1, remaining: 4998, resetAt: '2026-11-24T13:00:00.000Z' },
        },
      });
    });

    await setupRuntime(fetchFn);

    const first = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    expect(first.status).toBe(200);
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();

    const second = await getSnapshot(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/snapshot', {
          headers: { 'if-none-match': etag! },
        }),
      ),
    );
    expect(second.status).toBe(304);
    expect(await second.text()).toBe('');
    expect(first.headers.get('x-ghcc-refreshing')).toBeNull();
  });

  it('keeps progressive snapshots out of metrics and sends the final result after the preview', async () => {
    await setupRuntime(vi.fn<typeof fetch>());
    const { githubClient } = getRuntime();
    const review = Promise.withResolvers<void>();
    const base = { rateLimit: null, cost: 1, warnings: [] };
    githubClient.fetchAuthoredPulls = async () => ({
      ...base,
      login: VIEWER_LOGIN,
      pullRequests: [fixtureNoCiRollup],
    });
    githubClient.fetchReviewQueue = async () => {
      await review.promise;
      return { ...base, pullRequests: [] };
    };
    githubClient.fetchRepoPulls = async () => ({ ...base, pullRequests: [] });
    githubClient.fetchPullFilesBatch = async () => ({ filesByKey: {}, rateLimit: null });
    const record = vi.spyOn(metricsStore, 'record').mockResolvedValue(undefined);
    try {
      const url = 'http://127.0.0.1:4321/api/snapshot';
      const headers = { 'x-ghcc-progressive': '1' };
      const first = await getSnapshot(makeApiContext(new Request(url, { headers })));
      expect(first.headers.get('x-ghcc-refreshing')).toBe('1');
      expect(first.headers.get('cache-control')).toBe('no-store');
      expect((await first.json()).partial).toBe(true);
      expect(record).not.toHaveBeenCalled();
      const last = getSnapshot(
        makeApiContext(
          new Request(url + '?wait=1', {
            headers: { ...headers, 'if-none-match': first.headers.get('etag')! },
          }),
        ),
      );
      review.resolve();
      const result = await last;
      expect(result.headers.get('x-ghcc-refreshing')).toBeNull();
      expect((await result.json()).partial).toBeUndefined();
      expect(record).toHaveBeenCalledTimes(1);
    } finally {
      record.mockRestore();
    }
  });

  it('signals x-ghcc-refreshing on stale warm-start and awaits fresh snapshot on ?wait=1', async () => {
    let nowMs = FIXTURE_NOW_MS;
    const dir = await mkdtemp(join(tmpdir(), 'ghcc-api-swr-'));
    dirs.push(dir);
    const stateStore = new StateStore(join(dir, 'state.json'));
    const tokenStore: TokenStore = {
      getToken: vi.fn<TokenStore['getToken']>().mockResolvedValue(TEST_SECRET),
      reloadToken: vi.fn<TokenStore['reloadToken']>().mockResolvedValue(TEST_SECRET),
      getLogin: vi.fn<TokenStore['getLogin']>().mockResolvedValue(VIEWER_LOGIN),
      getTokenSource: vi.fn<TokenStore['getTokenSource']>().mockReturnValue('gh-cli'),
      peekToken: vi.fn<TokenStore['peekToken']>().mockReturnValue(TEST_SECRET),
    };

    let releaseSecondSnapshot = (): void => {};
    let snapshotCalls = 0;
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        snapshotCalls++;
        if (snapshotCalls === 2) {
          await new Promise<void>((resolve) => {
            releaseSecondSnapshot = resolve;
          });
        }
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
          },
        });
      }
      return jsonResponse({ data: { search: { nodes: [] } } });
    });

    const gh1 = createGitHubClient({ tokenStore, fetchFn, now: () => nowMs });
    const svc1 = createSnapshotService({
      tokenStore,
      githubClient: gh1,
      stateStore,
      now: () => nowMs,
    });
    setRuntimeForTesting({
      tokenStore,
      githubClient: gh1,
      stateStore,
      metricsStore,
      snapshotService: svc1,
    });

    // Populate persisted snapshot on disk
    const initial = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    expect(initial.status).toBe(200);
    await stateStore.getLastSnapshot();

    // Simulate restart 2 minutes later (stale disk snapshot)
    nowMs += 120_000;
    const gh2 = createGitHubClient({ tokenStore, fetchFn, now: () => nowMs });
    const svc2 = createSnapshotService({
      tokenStore,
      githubClient: gh2,
      stateStore,
      now: () => nowMs,
    });
    setRuntimeForTesting({
      tokenStore,
      githubClient: gh2,
      stateStore,
      metricsStore,
      snapshotService: svc2,
    });

    const warmRes = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    expect(warmRes.status).toBe(200);
    expect(warmRes.headers.get('x-ghcc-refreshing')).toBe('1');

    const waitPromise = getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot?wait=1')),
    );
    releaseSecondSnapshot();
    const freshRes = await waitPromise;
    expect(freshRes.status).toBe(200);
    expect(freshRes.headers.get('x-ghcc-refreshing')).toBeNull();
    const freshBody = (await freshRes.json()) as SnapshotResponse;
    expect(freshBody.fetchedAt).toBe(new Date(nowMs).toISOString());
  });

  it('handles HTTP 200 GraphQL partial FORBIDDEN/SSO error and strips secret query params', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        return jsonResponse(
          {
            data: {
              viewer: {
                login: VIEWER_LOGIN,
                pullRequests: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [fixtureNoCiRollup],
                },
              },
              rateLimit: {
                limit: 5000,
                cost: 1,
                remaining: 4990,
                resetAt: '2026-11-24T13:00:00.000Z',
              },
            },
            errors: [
              {
                type: 'FORBIDDEN',
                message: `Resource protected by organization SAML enforcement (${TEST_SECRET})`,
              },
            ],
          },
          200,
          {
            'x-github-sso':
              'required; url=https://github.com/orgs/acme/sso?authorization_token=secret123',
          },
        );
      }
      return jsonResponse({
        data: {
          search: { nodes: [] },
          rateLimit: { limit: 5000, cost: 1, remaining: 4989, resetAt: '2026-11-24T13:00:00.000Z' },
        },
      });
    });

    await setupRuntime(fetchFn);
    const res = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    const text = await res.text();
    expect(text).not.toContain(TEST_SECRET);
    expect(text).not.toContain('authorization_token');

    const body = JSON.parse(text) as SnapshotResponse;
    expect(body.state).toBe('degraded');
    expect(body.pullRequests).toHaveLength(1);
    expect(body.warnings[0]?.code).toBe('sso-required');
    expect(body.warnings[0]?.ssoUrl).toBe('https://github.com/orgs/acme/sso');
  });

  it('handles partial section failure (review queue fails) and enters degraded with cached authored PRs', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
            rateLimit: {
              limit: 5000,
              cost: 1,
              remaining: 4990,
              resetAt: '2026-11-24T13:00:00.000Z',
            },
          },
        });
      }
      if (parsed.query?.includes('query ReviewQueue')) {
        return new Response(`Search backend failure for ${TEST_SECRET}`, { status: 502 });
      }
      return jsonResponse({
        data: {
          repository: {
            pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
          },
        },
      });
    });

    await setupRuntime(fetchFn);
    const res = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    const text = await res.text();
    expect(text).not.toContain(TEST_SECRET);

    const body = JSON.parse(text) as SnapshotResponse;
    expect(body.state).toBe('degraded');
    expect(body.pullRequests).toHaveLength(1);
    expect(body.warnings[0]?.code).toBe('review-queue-failed');
  });

  it('retains cached snapshot when a subsequent fetch hits 403 rate limit', async () => {
    let nowMs = FIXTURE_NOW_MS;
    let shouldRateLimit = false;
    const resetEpoch = Math.floor((nowMs + 180_000) / 1000);

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      if (shouldRateLimit) {
        return new Response(`API rate limit exceeded (${TEST_SECRET})`, {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-limit': '5000',
            'x-ratelimit-reset': String(resetEpoch),
          },
        });
      }
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
            rateLimit: {
              limit: 5000,
              cost: 1,
              remaining: 5,
              resetAt: new Date(resetEpoch * 1000).toISOString(),
            },
          },
        });
      }
      return jsonResponse({ data: { search: { nodes: [] } } });
    });

    await setupRuntime(fetchFn, () => nowMs);
    const okRes = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    expect((await okRes.json()).state).toBe('ready');

    shouldRateLimit = true;
    nowMs += 95_000;
    const limitedRes = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    const text = await limitedRes.text();
    expect(text).not.toContain(TEST_SECRET);
    const body = JSON.parse(text) as SnapshotResponse;
    expect(body.state).toBe('rate-limited');
    expect(body.pullRequests).toHaveLength(1);
    expect(body.warnings[0]?.code).toBe('rate-limited');
  });

  it('rejects cross-origin POST /api/refresh and allows same-origin POST /api/refresh', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        data: {
          viewer: {
            login: VIEWER_LOGIN,
            pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
          },
        },
      }),
    );
    await setupRuntime(fetchFn);

    const crossSite = await postRefresh(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/refresh', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
        }),
      ),
    );
    expect(crossSite.status).toBe(403);

    const foreignOrigin = await postRefresh(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/refresh', {
          method: 'POST',
          headers: { origin: 'http://evil.example:4321', host: '127.0.0.1:4321' },
        }),
      ),
    );
    expect(foreignOrigin.status).toBe(403);

    const noHeaders = await postRefresh(
      makeApiContext(new Request('http://127.0.0.1:4321/api/refresh', { method: 'POST' })),
    );
    expect(noHeaders.status).toBe(403);

    const valid = await postRefresh(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/refresh', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
          },
        }),
      ),
    );
    expect(valid.status).toBe(200);
  });

  it('allows same-origin POST on any host by default and enforces optional GHCC_ALLOWED_HOSTS allowlist', () => {
    const lanDirect = new Request('http://pr-box.local:4321/api/refresh', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'same-origin',
        origin: 'http://pr-box.local:4321',
        host: 'pr-box.local:4321',
      },
    });
    expect(isAllowedSameOriginPost(lanDirect, {})).toBe(true);
    expect(isAllowedSameOriginPost(lanDirect, { GHCC_ALLOWED_HOSTS: 'pr-box.local' })).toBe(true);

    const proxiedHttps = new Request('http://127.0.0.1:4321/api/refresh', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'same-origin',
        origin: 'https://dashboard.example',
        host: 'ghcc:4321',
        'x-forwarded-host': 'dashboard.example:443',
      },
    });
    expect(isAllowedSameOriginPost(proxiedHttps, {})).toBe(true);
    expect(isAllowedSameOriginPost(proxiedHttps, { GHCC_ALLOWED_HOSTS: 'dashboard.example' })).toBe(
      true,
    );

    const wrongPort = new Request('http://pr-box.local:4321/api/refresh', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'same-origin',
        origin: 'http://pr-box.local:9999',
        host: 'pr-box.local:4321',
      },
    });
    expect(isAllowedSameOriginPost(wrongPort, {})).toBe(false);
    expect(isAllowedSameOriginPost(wrongPort, { GHCC_ALLOWED_HOSTS: 'pr-box.local' })).toBe(false);

    const mismatchedOrigin = new Request('http://pr-box.local:4321/api/refresh', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'same-origin',
        origin: 'http://evil.example:4321',
        host: 'pr-box.local:4321',
      },
    });
    expect(isAllowedSameOriginPost(mismatchedOrigin, {})).toBe(false);

    const unlistedHost = new Request('http://other.example:4321/api/refresh', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'same-origin',
        origin: 'http://other.example:4321',
        host: 'other.example:4321',
      },
    });
    expect(isAllowedSameOriginPost(unlistedHost, { GHCC_ALLOWED_HOSTS: 'pr-box.local' })).toBe(
      false,
    );
  });

  it('rejects invalid owner/repo/number segments on /api/pull without calling fetch', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    await setupRuntime(fetchFn);

    const badOwner = await getPullDetail(
      makeApiContext(new Request('http://127.0.0.1:4321/api/pull/..%2Fetc/repo/1'), {
        owner: '../etc',
        repo: 'repo',
        number: '1',
      }),
    );
    expect(badOwner.status).toBe(400);

    const badNumber = await getPullDetail(
      makeApiContext(new Request('http://127.0.0.1:4321/api/pull/acme/repo/abc'), {
        owner: 'acme',
        repo: 'repo',
        number: 'abc',
      }),
    );
    expect(badNumber.status).toBe(400);

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('filters archived PRs out of /api/snapshot and queries review-requested with archived:false', async () => {
    const queries: string[] = [];
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      const q = parsed.query ?? '';
      queries.push(q);
      if (q.includes('query Snapshot')) {
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureArchivedRepo, fixtureNoCiRollup],
              },
            },
          },
        });
      }
      return jsonResponse({
        data: {
          search: { nodes: [] },
        },
      });
    });

    await setupRuntime(fetchFn);
    const res = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as SnapshotResponse;

    expect(queries.some((q) => q.includes('archived:false review-requested:@me'))).toBe(true);
    expect(body.pullRequests.map((p) => p.key)).toEqual(['acme/docs#202']);
    expect(body.counts.ready).toBe(1);
    expect(body.counts.waiting).toBe(0);
  });

  it('synchronizes a behind PR branch via GitHub update-branch API, enforces same-origin, and invalidates snapshot cache', async () => {
    const validSha = 'a'.repeat(40);
    let snapshotFetches = 0;
    const calls: Array<{ url: string; method: string; body?: string }> = [];

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });

      if (url.endsWith('/pulls/42/update-branch') && method === 'PUT') {
        return jsonResponse(
          {
            message: 'Updating pull request branch.',
            url: 'https://api.github.com/repos/acme/core-api/pulls/42',
          },
          202,
        );
      }

      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        snapshotFetches++;
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
          },
        });
      }
      return jsonResponse({ data: { search: { nodes: [] } } });
    });

    await setupRuntime(fetchFn);

    // Cross-origin POST is rejected without calling GitHub
    const forbidden = await postUpdateBranch(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/update-branch', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(forbidden.status).toBe(403);
    expect(fetchFn).not.toHaveBeenCalled();

    // Invalid expectedHeadSha is rejected with 400
    const badSha = await postUpdateBranch(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/update-branch', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ expectedHeadSha: 'not-a-sha' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(badSha.status).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();

    // Prime snapshot cache
    await getSnapshot(makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')));
    expect(snapshotFetches).toBe(1);

    // Valid same-origin update-branch call
    const okRes = await postUpdateBranch(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/update-branch', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ expectedHeadSha: validSha }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(okRes.status).toBe(202);
    expect(await okRes.json()).toEqual({
      ok: true,
      message: 'Updating pull request branch.',
      url: 'https://api.github.com/repos/acme/core-api/pulls/42',
    });

    const putCall = calls.find((c) => c.method === 'PUT');
    expect(putCall?.url).toBe('https://api.github.com/repos/acme/core-api/pulls/42/update-branch');
    expect(JSON.parse(putCall?.body ?? '{}')).toEqual({ expected_head_sha: validSha });

    // Next snapshot fetch bypasses TTL because cache was invalidated
    await getSnapshot(makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')));
    expect(snapshotFetches).toBe(2);
  });

  it('redacts tokens and surfaces GitHub 422 errors from update-branch', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ message: `expected head sha does not match (${TEST_SECRET})` }, 422),
      );
    await setupRuntime(fetchFn);

    const res = await postUpdateBranch(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/update-branch', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
          },
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(res.status).toBe(422);
    const text = await res.text();
    expect(text).not.toContain(TEST_SECRET);
    expect(JSON.parse(text)).toEqual({
      error: 'expected head sha does not match ([REDACTED])',
    });
  });

  it('toggles PR draft state via GitHub GraphQL mutations, enforces same-origin, handles idempotency, and invalidates snapshot cache', async () => {
    let snapshotFetches = 0;
    let currentIsDraft = false;
    const queries: Array<{ query: string; variables: Record<string, unknown> }> = [];

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      const q = parsed.query ?? '';
      queries.push({ query: q, variables: parsed.variables ?? {} });

      if (q.includes('query PullNodeId')) {
        return jsonResponse({
          data: {
            repository: {
              pullRequest: { id: 'PR_node_42', isDraft: currentIsDraft },
            },
          },
        });
      }
      if (q.includes('mutation ConvertPullRequestToDraft')) {
        currentIsDraft = true;
        return jsonResponse({
          data: {
            convertPullRequestToDraft: {
              pullRequest: { id: 'PR_node_42', isDraft: true },
            },
          },
        });
      }
      if (q.includes('mutation MarkPullRequestReadyForReview')) {
        currentIsDraft = false;
        return jsonResponse({
          data: {
            markPullRequestReadyForReview: {
              pullRequest: { id: 'PR_node_42', isDraft: false },
            },
          },
        });
      }
      if (q.includes('query Snapshot')) {
        snapshotFetches++;
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [{ ...fixtureNoCiRollup, isDraft: currentIsDraft }],
              },
            },
          },
        });
      }
      return jsonResponse({ data: { search: { nodes: [] } } });
    });

    await setupRuntime(fetchFn);

    // Cross-origin POST is rejected without calling GitHub
    const forbidden = await postToggleDraft(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/draft', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
          body: JSON.stringify({ draft: true }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(forbidden.status).toBe(403);
    expect(fetchFn).not.toHaveBeenCalled();

    // Non-boolean draft payload is rejected with 400
    const badBody = await postToggleDraft(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/draft', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ draft: 'yes' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(badBody.status).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();

    // Prime snapshot cache
    await getSnapshot(makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')));
    expect(snapshotFetches).toBe(1);

    // Convert ready PR -> draft
    const toDraftRes = await postToggleDraft(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/draft', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ draft: true }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(toDraftRes.status).toBe(200);
    expect(await toDraftRes.json()).toEqual({ ok: true, isDraft: true });
    expect(queries.some((q) => q.query.includes('mutation ConvertPullRequestToDraft'))).toBe(true);

    // Idempotent repeat when already draft skips mutation
    const mutationsBeforeRepeat = queries.filter((q) =>
      q.query.includes('mutation ConvertPullRequestToDraft'),
    ).length;
    const repeatDraftRes = await postToggleDraft(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/draft', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ draft: true }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(repeatDraftRes.status).toBe(200);
    expect(
      queries.filter((q) => q.query.includes('mutation ConvertPullRequestToDraft')).length,
    ).toBe(mutationsBeforeRepeat);

    // Next snapshot fetch bypasses TTL because cache was invalidated
    await getSnapshot(makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')));
    expect(snapshotFetches).toBe(2);

    // Mark draft PR -> ready for review
    const toReadyRes = await postToggleDraft(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/draft', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ draft: false }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(toReadyRes.status).toBe(200);
    expect(await toReadyRes.json()).toEqual({ ok: true, isDraft: false });
    expect(queries.some((q) => q.query.includes('mutation MarkPullRequestReadyForReview'))).toBe(
      true,
    );
  });

  it('redacts tokens and maps GraphQL FORBIDDEN errors on /api/pull/.../draft', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: { repository: { pullRequest: { id: 'PR_node_42', isDraft: false } } },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: { convertPullRequestToDraft: null },
          errors: [
            {
              type: 'FORBIDDEN',
              message: `Resource not accessible by integration (${TEST_SECRET})`,
            },
          ],
        }),
      );
    await setupRuntime(fetchFn);

    const res = await postToggleDraft(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/draft', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ draft: true }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(res.status).toBe(403);
    const text = await res.text();
    expect(text).not.toContain(TEST_SECRET);
    expect(JSON.parse(text)).toEqual({
      error: 'Resource not accessible by integration ([REDACTED])',
    });
  });

  it('merges a PR via GitHub REST merge API (defaulting to squash or regular merge), enforces same-origin, and invalidates snapshot cache', async () => {
    const validSha = 'f'.repeat(40);
    let snapshotFetches = 0;
    const putCalls: Array<{ url: string; body: Record<string, unknown> }> = [];

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/pulls/42/merge') && method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        putCalls.push({ url, body });
        return jsonResponse({
          sha: '1'.repeat(40),
          merged: true,
          message: 'Pull Request successfully merged',
        });
      }

      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        snapshotFetches++;
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
          },
        });
      }
      return jsonResponse({ data: { search: { nodes: [] } } });
    });

    await setupRuntime(fetchFn);

    // Cross-origin POST is rejected without calling GitHub
    const forbidden = await postMergePull(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/merge', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
          body: JSON.stringify({ mergeMethod: 'squash' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(forbidden.status).toBe(403);
    expect(fetchFn).not.toHaveBeenCalled();

    // Invalid mergeMethod is rejected with 400
    const badMethod = await postMergePull(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/merge', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ mergeMethod: 'rebase' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(badMethod.status).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();

    // Prime snapshot cache
    await getSnapshot(makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')));
    expect(snapshotFetches).toBe(1);

    // Default squash merge with expectedHeadSha
    const squashRes = await postMergePull(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/merge', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ expectedHeadSha: validSha }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(squashRes.status).toBe(200);
    expect(await squashRes.json()).toEqual({
      ok: true,
      merged: true,
      sha: '1'.repeat(40),
      message: 'Pull Request successfully merged',
      mergeMethod: 'squash',
    });
    expect(putCalls[0]).toEqual({
      url: 'https://api.github.com/repos/acme/core-api/pulls/42/merge',
      body: { merge_method: 'squash', sha: validSha },
    });

    // Cache was invalidated -> next snapshot fetches fresh data
    await getSnapshot(makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')));
    expect(snapshotFetches).toBe(2);

    // Regular merge commit option
    const mergeRes = await postMergePull(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/merge', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ mergeMethod: 'merge' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(mergeRes.status).toBe(200);
    expect(putCalls[1]).toEqual({
      url: 'https://api.github.com/repos/acme/core-api/pulls/42/merge',
      body: { merge_method: 'merge' },
    });
  });

  it('redacts tokens and surfaces GitHub 405 errors from /api/pull/.../merge', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ message: `Pull Request is not mergeable (${TEST_SECRET})` }, 405),
      );
    await setupRuntime(fetchFn);

    const res = await postMergePull(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/merge', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ mergeMethod: 'squash' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(res.status).toBe(405);
    const text = await res.text();
    expect(text).not.toContain(TEST_SECRET);
    expect(JSON.parse(text)).toEqual({
      error: 'Pull Request is not mergeable ([REDACTED])',
    });
  });

  it('lists repository labels and updates PR labels via GitHub REST API with same-origin enforcement and cache invalidation', async () => {
    let snapshotFetches = 0;
    const putCalls: Array<{ url: string; body: Record<string, unknown> }> = [];

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/repos/acme/core-api/labels?per_page=100') && method === 'GET') {
        return jsonResponse([
          { name: 'frontend', color: '1d76db', description: 'UI changes' },
          { name: 'backend', color: '#d73a4a', description: 'Server changes' },
        ]);
      }

      if (url.endsWith('/repos/acme/core-api/issues/42/labels') && method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        putCalls.push({ url, body });
        return jsonResponse([
          { name: 'backend', color: 'd73a4a', description: 'Server changes' },
          { name: 'frontend', color: '1d76db', description: 'UI changes' },
        ]);
      }

      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        snapshotFetches++;
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
          },
        });
      }
      return jsonResponse({ data: { search: { nodes: [] } } });
    });

    await setupRuntime(fetchFn);

    // Fetch repo labels -> sorted alphabetically with normalized hex colors
    const listRes = await getRepoLabels(
      makeApiContext(new Request('http://127.0.0.1:4321/api/repo/acme/core-api/labels'), {
        owner: 'acme',
        repo: 'core-api',
      }),
    );
    expect(listRes.status).toBe(200);
    expect(await listRes.json()).toEqual({
      repository: 'acme/core-api',
      labels: [
        { name: 'backend', color: 'd73a4a', description: 'Server changes' },
        { name: 'frontend', color: '1d76db', description: 'UI changes' },
      ],
    });

    // Cross-origin POST is rejected
    const forbidden = await postPullLabels(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/labels', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
          body: JSON.stringify({ labels: ['backend'] }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(forbidden.status).toBe(403);

    // Invalid body is rejected with 400
    const badBody = await postPullLabels(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/labels', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ labels: 'backend' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(badBody.status).toBe(400);

    // Prime snapshot cache
    await getSnapshot(makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')));
    expect(snapshotFetches).toBe(1);

    // Valid same-origin label update
    const okRes = await postPullLabels(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/labels', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ labels: ['backend', 'frontend', 'Backend'] }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      ok: true,
      labels: [
        { name: 'backend', color: 'd73a4a', description: 'Server changes' },
        { name: 'frontend', color: '1d76db', description: 'UI changes' },
      ],
    });
    expect(putCalls[0]).toEqual({
      url: 'https://api.github.com/repos/acme/core-api/issues/42/labels',
      body: { labels: ['backend', 'frontend'] },
    });

    // Snapshot cache invalidated
    await getSnapshot(makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')));
    expect(snapshotFetches).toBe(2);
  });

  it('retries transient GitHub GraphQL timeouts with smaller PR batches and caches repo labels and PR detail', async () => {
    const repoBatchSizes: number[] = [];
    let repoLabelFetches = 0;
    let pullDetailFetches = 0;

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/repos/acme/core-api/labels?per_page=100') && method === 'GET') {
        repoLabelFetches++;
        return jsonResponse([{ name: 'bug', color: 'd73a4a', description: 'Bug' }]);
      }

      if (url.endsWith('/repos/acme/core-api/issues/42/labels') && method === 'PUT') {
        return jsonResponse([{ name: 'bug', color: 'd73a4a', description: 'Bug' }]);
      }

      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        query?: string;
        variables?: { ids?: string[] };
      };

      if (parsed.query?.includes('query RepoPullIds')) {
        const nodes = Array.from({ length: 12 }, (_, i) => ({ id: String(i + 1) }));
        return jsonResponse({
          data: {
            repository: {
              pullRequests: { nodes, pageInfo: { hasNextPage: false, endCursor: null } },
            },
          },
        });
      }
      if (parsed.query?.includes('query RepoPulls')) {
        const ids = parsed.variables?.ids ?? [];
        repoBatchSizes.push(ids.length);
        if (ids.length >= 12) {
          return jsonResponse({
            data: null,
            errors: [
              {
                message:
                  'Something went wrong while executing your query on 2026-11-25T16:37:08Z. Please include `TEST:123` when reporting this issue.',
              },
            ],
          });
        }
        return jsonResponse({
          data: {
            nodes: ids.map((id) => ({ ...fixtureNoCiRollup, id, number: Number(id) })),
          },
        });
      }

      if (parsed.query?.includes('query PullDetail')) {
        pullDetailFetches++;
        return jsonResponse({
          data: {
            repository: {
              pullRequest: {
                number: 42,
                title: 'Cached detail PR',
                url: 'https://github.com/acme/core-api/pull/42',
                isDraft: false,
                bodyText: 'Body',
                baseRefName: 'main',
                headRefName: 'feat/cache',
                latestReviews: { nodes: [] },
                reviewRequests: { nodes: [] },
                commits: { nodes: [] },
                timelineItems: { nodes: [] },
              },
            },
          },
        });
      }

      if (parsed.query?.includes('query Snapshot')) {
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
          },
        });
      }

      return jsonResponse({ data: { search: { nodes: [] } } });
    });

    await setupRuntime(fetchFn);

    // Both halves of a timed-out batch must still be loaded.
    const snapRes = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    expect(snapRes.status).toBe(200);
    const snapBody = (await snapRes.json()) as SnapshotResponse;
    expect(snapBody.state).toBe('ready');
    expect(snapBody.warnings).toHaveLength(0);
    expect(snapBody.pullRequests).toHaveLength(13);
    expect(repoBatchSizes).toEqual([12, 12, 6, 6]);

    // Repo labels are cached across repeated requests
    await getRepoLabels(
      makeApiContext(new Request('http://127.0.0.1:4321/api/repo/acme/core-api/labels'), {
        owner: 'acme',
        repo: 'core-api',
      }),
    );
    await getRepoLabels(
      makeApiContext(new Request('http://127.0.0.1:4321/api/repo/acme/core-api/labels'), {
        owner: 'acme',
        repo: 'core-api',
      }),
    );
    expect(repoLabelFetches).toBe(1);

    // PR detail is cached within 30s on server, sends Cache-Control: no-cache, and invalidates on mutations and manual refresh
    const detailRes = await getPullDetail(
      makeApiContext(new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42'), {
        owner: 'acme',
        repo: 'core-api',
        number: '42',
      }),
    );
    expect(detailRes.headers.get('cache-control')).toBe('no-cache');
    await getPullDetail(
      makeApiContext(new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42'), {
        owner: 'acme',
        repo: 'core-api',
        number: '42',
      }),
    );
    expect(pullDetailFetches).toBe(1);

    await postPullLabels(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/labels', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ labels: ['bug'] }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    await getPullDetail(
      makeApiContext(new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42'), {
        owner: 'acme',
        repo: 'core-api',
        number: '42',
      }),
    );
    expect(pullDetailFetches).toBe(2);

    const refreshRes = await postRefresh(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/refresh', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
          },
        }),
      ),
    );
    expect(refreshRes.status).toBe(200);
    await getPullDetail(
      makeApiContext(new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42'), {
        owner: 'acme',
        repo: 'core-api',
        number: '42',
      }),
    );
    expect(pullDetailFetches).toBe(3);
  });

  it('selects only the latest failed workflow run per workflow_id', () => {
    const ids = selectFailedLatestWorkflowRunIds([
      // Workflow 10: older failed, newer succeeded -> excluded
      {
        id: 1001,
        workflow_id: 10,
        run_number: 1,
        status: 'completed',
        conclusion: 'failure',
        created_at: '2026-11-24T10:00:00.000Z',
      },
      {
        id: 1002,
        workflow_id: 10,
        run_number: 2,
        status: 'completed',
        conclusion: 'success',
        created_at: '2026-11-24T10:15:00.000Z',
      },
      // Workflow 20: older failed, newer failed -> pick newer 2002
      {
        id: 2001,
        workflow_id: 20,
        run_number: 1,
        status: 'completed',
        conclusion: 'failure',
        created_at: '2026-11-24T10:00:00.000Z',
      },
      {
        id: 2002,
        workflow_id: 20,
        run_number: 2,
        status: 'completed',
        conclusion: 'timed_out',
        created_at: '2026-11-24T10:30:00.000Z',
      },
      // Workflow 30: older failed, newer in_progress -> excluded
      {
        id: 3001,
        workflow_id: 30,
        run_number: 1,
        status: 'completed',
        conclusion: 'failure',
        created_at: '2026-11-24T10:00:00.000Z',
      },
      {
        id: 3002,
        workflow_id: 30,
        run_number: 2,
        status: 'in_progress',
        conclusion: null,
        created_at: '2026-11-24T10:45:00.000Z',
      },
      // Workflow 40: single failed run -> included
      {
        id: 4001,
        workflow_id: 40,
        run_number: 1,
        status: 'completed',
        conclusion: 'failure',
        created_at: '2026-11-24T11:00:00.000Z',
      },
      // Workflow 50: succeeded run + newer duplicate cancelled run -> excluded
      {
        id: 5001,
        workflow_id: 50,
        run_number: 1,
        status: 'completed',
        conclusion: 'success',
        created_at: '2026-11-24T10:00:00.000Z',
        updated_at: '2026-11-24T10:50:00.000Z',
      },
      {
        id: 5002,
        workflow_id: 50,
        run_number: 2,
        status: 'completed',
        conclusion: 'cancelled',
        created_at: '2026-11-24T10:01:00.000Z',
        updated_at: '2026-11-24T10:01:15.000Z',
      },
    ]);

    expect(ids).toEqual([2002, 4001]);
  });

  it('filters pull detail checks to only the current workflow run per workflow', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://api.github.com/graphql') {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
        if (parsed.query?.includes('query PullDetail')) {
          return jsonResponse({
            data: {
              repository: {
                pullRequest: {
                  number: 5703,
                  title: 'feat: zip export',
                  url: 'https://github.com/acme/web/pull/5703',
                  isDraft: false,
                  bodyText: '',
                  bodyHTML: '',
                  baseRefName: 'master',
                  headRefName: 'feat/zip-export',
                  latestReviews: { nodes: [] },
                  reviewRequests: { nodes: [] },
                  commits: {
                    nodes: [
                      {
                        commit: {
                          statusCheckRollup: {
                            contexts: {
                              totalCount: 4,
                              nodes: [
                                {
                                  __typename: 'CheckRun',
                                  databaseId: 101,
                                  name: 'setup - ${{ github.event.deployment_status.environment }}',
                                  status: 'COMPLETED',
                                  conclusion: 'CANCELLED',
                                  detailsUrl: 'https://github.com/acme/web/actions/runs/91370',
                                  startedAt: '2026-12-02T19:24:05Z',
                                  completedAt: '2026-12-02T19:24:40Z',
                                  checkSuite: {
                                    databaseId: 8001,
                                    status: 'COMPLETED',
                                    conclusion: 'CANCELLED',
                                    workflowRun: {
                                      databaseId: 91370,
                                      runNumber: 91370,
                                      createdAt: '2026-12-02T19:24:01Z',
                                      updatedAt: '2026-12-02T19:25:57Z',
                                      workflow: { id: 'W_e2e', databaseId: 70942441 },
                                    },
                                  },
                                },
                                {
                                  __typename: 'CheckRun',
                                  databaseId: 201,
                                  name: 'setup - Preview',
                                  status: 'COMPLETED',
                                  conclusion: 'SUCCESS',
                                  detailsUrl: 'https://github.com/acme/web/actions/runs/91371',
                                  startedAt: '2026-12-02T19:25:03Z',
                                  completedAt: '2026-12-02T19:26:10Z',
                                  checkSuite: {
                                    databaseId: 8002,
                                    status: 'IN_PROGRESS',
                                    conclusion: null,
                                    workflowRun: {
                                      databaseId: 91371,
                                      runNumber: 91371,
                                      createdAt: '2026-12-02T19:24:28Z',
                                      updatedAt: '2026-12-02T19:26:17Z',
                                      workflow: { id: 'W_e2e', databaseId: 70942441 },
                                    },
                                  },
                                },
                                {
                                  __typename: 'CheckRun',
                                  databaseId: 202,
                                  name: 'playwright-tests - Preview (1/2)',
                                  status: 'IN_PROGRESS',
                                  conclusion: null,
                                  detailsUrl: 'https://github.com/acme/web/actions/runs/91371',
                                  startedAt: '2026-12-02T19:26:13Z',
                                  completedAt: null,
                                  checkSuite: {
                                    databaseId: 8002,
                                    status: 'IN_PROGRESS',
                                    conclusion: null,
                                    workflowRun: {
                                      databaseId: 91371,
                                      runNumber: 91371,
                                      createdAt: '2026-12-02T19:24:28Z',
                                      updatedAt: '2026-12-02T19:26:17Z',
                                      workflow: { id: 'W_e2e', databaseId: 70942441 },
                                    },
                                  },
                                },
                                {
                                  __typename: 'StatusContext',
                                  context: 'E2E',
                                  state: 'PENDING',
                                  targetUrl: null,
                                  description: 'E2E running',
                                },
                              ],
                            },
                          },
                        },
                      },
                    ],
                  },
                  timelineItems: { nodes: [] },
                },
              },
            },
          });
        }
      }
      return jsonResponse({});
    });

    await setupRuntime(fetchFn);

    const detailRes = await getPullDetail(
      makeApiContext(new Request('http://127.0.0.1:4321/api/pull/acme/web/5703'), {
        owner: 'acme',
        repo: 'web',
        number: '5703',
      }),
    );
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as {
      checksTotalCount: number;
      checks: Array<{ name: string; bucket: string; workflowRunId?: number | null }>;
    };
    expect(detail.checksTotalCount).toBe(3);
    expect(detail.checks.map((c) => ({ name: c.name, bucket: c.bucket }))).toEqual([
      { name: 'setup - Preview', bucket: 'passing' },
      { name: 'playwright-tests - Preview (1/2)', bucket: 'pending' },
      { name: 'E2E', bucket: 'pending' },
    ]);
  });

  it('re-runs failed GitHub Actions workflow runs and individual jobs via POST /api/pull/:owner/:repo/:number/rerun-failed', async () => {
    const headSha = 'a'.repeat(40);
    const rerunPostUrls: string[] = [];

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === 'https://api.github.com/graphql') {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
        if (parsed.query?.includes('query PullDetail')) {
          return jsonResponse({
            data: {
              repository: {
                pullRequest: {
                  number: 42,
                  title: 'fix: flaky suite',
                  url: 'https://github.com/acme/core-api/pull/42',
                  isDraft: false,
                  bodyText: '',
                  bodyHTML: '',
                  baseRefName: 'main',
                  headRefName: 'fix/flaky',
                  latestReviews: { nodes: [] },
                  reviewRequests: { nodes: [] },
                  commits: {
                    nodes: [
                      {
                        commit: {
                          statusCheckRollup: {
                            contexts: {
                              totalCount: 2,
                              nodes: [
                                {
                                  __typename: 'CheckRun',
                                  databaseId: 55501,
                                  name: 'unit-tests',
                                  status: 'COMPLETED',
                                  conclusion: 'FAILURE',
                                  detailsUrl: 'https://github.com/acme/core-api/actions/runs/9001',
                                  startedAt: '2026-11-24T10:00:00.000Z',
                                  completedAt: '2026-11-24T10:05:00.000Z',
                                  checkSuite: { workflowRun: { databaseId: 9001 } },
                                },
                                {
                                  __typename: 'CheckRun',
                                  databaseId: 55502,
                                  name: 'external-ci',
                                  status: 'COMPLETED',
                                  conclusion: 'FAILURE',
                                  detailsUrl: 'https://ci.example.com/build/1',
                                  startedAt: '2026-11-24T10:00:00.000Z',
                                  completedAt: '2026-11-24T10:05:00.000Z',
                                  checkSuite: { workflowRun: null },
                                },
                              ],
                            },
                          },
                        },
                      },
                    ],
                  },
                  timelineItems: { nodes: [] },
                },
              },
            },
          });
        }
      }

      if (
        method === 'GET' &&
        url ===
          `https://api.github.com/repos/acme/core-api/actions/runs?head_sha=${headSha}&per_page=100`
      ) {
        return jsonResponse({
          workflow_runs: [
            {
              id: 9000,
              workflow_id: 1,
              run_number: 1,
              status: 'completed',
              conclusion: 'failure',
              created_at: '2026-11-24T09:00:00.000Z',
            },
            {
              id: 9001,
              workflow_id: 1,
              run_number: 2,
              status: 'completed',
              conclusion: 'failure',
              created_at: '2026-11-24T10:00:00.000Z',
            },
          ],
        });
      }

      if (
        method === 'POST' &&
        url === 'https://api.github.com/repos/acme/core-api/actions/runs/9001/rerun-failed-jobs'
      ) {
        rerunPostUrls.push(url);
        return new Response(null, { status: 201 });
      }

      if (
        method === 'POST' &&
        url === 'https://api.github.com/repos/acme/core-api/actions/jobs/55501/rerun'
      ) {
        rerunPostUrls.push(url);
        return new Response(null, { status: 201 });
      }

      if (
        method === 'POST' &&
        url === 'https://api.github.com/repos/acme/core-api/actions/jobs/99999/rerun'
      ) {
        return jsonResponse({ message: `Resource not accessible by ${TEST_SECRET}` }, 403);
      }

      return jsonResponse({ workflow_runs: [] });
    });

    await setupRuntime(fetchFn);

    // Pull detail exposes Actions checkRunId & workflowRunId while leaving external checks null
    const detailRes = await getPullDetail(
      makeApiContext(new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42'), {
        owner: 'acme',
        repo: 'core-api',
        number: '42',
      }),
    );
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as {
      checks: Array<{ name: string; checkRunId?: number | null; workflowRunId?: number | null }>;
    };
    expect(detail.checks[0]?.checkRunId).toBe(55501);
    expect(detail.checks[0]?.workflowRunId).toBe(9001);
    expect(detail.checks[1]?.checkRunId).toBe(55502);
    expect(detail.checks[1]?.workflowRunId).toBeNull();

    // Cross-origin POST is rejected with 403
    const crossOrigin = await postRerunFailed(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/rerun-failed', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
          body: JSON.stringify({ expectedHeadSha: headSha }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(crossOrigin.status).toBe(403);

    // Providing both jobId and runId returns 400
    const badBody = await postRerunFailed(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/rerun-failed', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ jobId: 55501, runId: 9001 }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(badBody.status).toBe(400);

    // PR-wide rerun targets only latest failed workflow run 9001 and returns 202
    const allRes = await postRerunFailed(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/rerun-failed', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ expectedHeadSha: headSha }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(allRes.status).toBe(202);
    expect(await allRes.json()).toMatchObject({
      ok: true,
      scope: 'all',
      rerunCount: 1,
      runIds: [9001],
    });

    // Single job rerun targets /actions/jobs/55501/rerun and returns 202
    const jobRes = await postRerunFailed(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/rerun-failed', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ jobId: 55501 }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(jobRes.status).toBe(202);
    expect(await jobRes.json()).toMatchObject({
      ok: true,
      scope: 'job',
      rerunCount: 1,
      jobId: 55501,
    });
    expect(rerunPostUrls).toEqual([
      'https://api.github.com/repos/acme/core-api/actions/runs/9001/rerun-failed-jobs',
      'https://api.github.com/repos/acme/core-api/actions/jobs/55501/rerun',
    ]);

    // 403 error redacts token and adds Actions permission hint
    const forbiddenRes = await postRerunFailed(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/rerun-failed', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ jobId: 99999 }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(forbiddenRes.status).toBe(403);
    const forbiddenText = await forbiddenRes.text();
    expect(forbiddenText).not.toContain(TEST_SECRET);
    expect(forbiddenText).toContain('Actions write permission');

    // Commit with no failed Actions runs returns 409
    const noneRes = await postRerunFailed(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/rerun-failed', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ expectedHeadSha: 'b'.repeat(40) }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(noneRes.status).toBe(409);
  });

  it('fetches check summary, strips Authorization on Actions log redirect, redacts token, and caches completed results', async () => {
    const redirectUrl =
      'https://pipelines.actions.githubusercontent.com/org/_apis/logs/55501?sig=signed';
    let checkRunFetchCount = 0;
    let blobAuthHeader: string | null = null;
    let evilFetchCount = 0;

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url === 'https://api.github.com/repos/acme/core-api/check-runs/55501') {
        checkRunFetchCount++;
        return jsonResponse({
          name: 'unit-tests',
          status: 'completed',
          html_url: 'https://github.com/acme/core-api/runs/55501',
          app: { slug: 'github-actions' },
          output: {
            title: `Test failures (${TEST_SECRET})`,
            summary: '1 test failed',
            annotations_count: 1,
          },
        });
      }

      if (
        url ===
        'https://api.github.com/repos/acme/core-api/check-runs/55501/annotations?per_page=25'
      ) {
        return jsonResponse([
          {
            path: 'src/retry.ts',
            start_line: 42,
            end_line: 44,
            annotation_level: 'failure',
            title: 'Assertion failed',
            message: `Expected retry count 3 (${TEST_SECRET})`,
          },
        ]);
      }

      if (url === 'https://api.github.com/repos/acme/core-api/actions/jobs/55501/logs') {
        return new Response(null, {
          status: 302,
          headers: { location: redirectUrl },
        });
      }

      if (url === redirectUrl) {
        const headers = new Headers(init?.headers);
        blobAuthHeader = headers.get('authorization');
        return new Response(
          [
            '2026-11-24T10:00:00.000Z ##[group]Run npm run test',
            `2026-11-24T10:00:01.000Z \u001B[31mFAIL\u001B[0m src/retry.spec.ts (${TEST_SECRET})`,
            '2026-11-24T10:00:02.000Z ##[error]Process completed with exit code 1.',
          ].join('\n'),
          { status: 200, headers: { 'content-type': 'text/plain' } },
        );
      }

      if (url === 'https://api.github.com/repos/acme/core-api/check-runs/55502') {
        return jsonResponse({
          name: 'suspicious-redirect',
          status: 'completed',
          html_url: 'https://github.com/acme/core-api/runs/55502',
          app: { slug: 'github-actions' },
          output: { title: null, summary: null, annotations_count: 0 },
        });
      }

      if (url === 'https://api.github.com/repos/acme/core-api/actions/jobs/55502/logs') {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/steal-log' },
        });
      }

      if (url === 'https://evil.example/steal-log') {
        evilFetchCount++;
        return new Response('should never be fetched', { status: 200 });
      }

      return jsonResponse({ message: 'Not found' }, 404);
    });

    await setupRuntime(fetchFn);

    // Invalid checkRunId returns 400
    const badRes = await getCheckSummary(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/checks/not-a-num/summary'),
        { owner: 'acme', repo: 'core-api', number: '42', checkRunId: 'not-a-num' },
      ),
    );
    expect(badRes.status).toBe(400);

    // Valid completed Actions job returns annotations + redacted log excerpt without forwarding Authorization
    const res = await getCheckSummary(
      makeApiContext(
        new Request(
          'http://127.0.0.1:4321/api/pull/acme/core-api/42/checks/55501/summary?actions=1',
        ),
        { owner: 'acme', repo: 'core-api', number: '42', checkRunId: '55501' },
      ),
    );
    expect(res.status).toBe(200);
    const rawText = await res.text();
    expect(rawText).not.toContain(TEST_SECRET);
    expect(blobAuthHeader).toBeNull();

    const summary = JSON.parse(rawText) as {
      checkRunId: number;
      failedStep: string | null;
      annotations: Array<{ path: string; startLine: number; endLine: number; level: string }>;
      logExcerpt: string | null;
      logUnavailableReason: string | null;
    };
    expect(summary.checkRunId).toBe(55501);
    expect(summary.failedStep).toBe('Run npm run test');
    expect(summary.annotations).toHaveLength(1);
    expect(summary.annotations[0]?.path).toBe('src/retry.ts');
    expect(summary.logExcerpt).toContain('FAIL src/retry.spec.ts');
    expect(summary.logUnavailableReason).toBeNull();

    // Second call hits in-memory cache for completed check run
    await getCheckSummary(
      makeApiContext(
        new Request(
          'http://127.0.0.1:4321/api/pull/acme/core-api/42/checks/55501/summary?actions=1',
        ),
        { owner: 'acme', repo: 'core-api', number: '42', checkRunId: '55501' },
      ),
    );
    expect(checkRunFetchCount).toBe(1);

    // Untrusted redirect target is blocked cleanly without fetching
    const blockedRes = await getCheckSummary(
      makeApiContext(
        new Request(
          'http://127.0.0.1:4321/api/pull/acme/core-api/42/checks/55502/summary?actions=1',
        ),
        { owner: 'acme', repo: 'core-api', number: '42', checkRunId: '55502' },
      ),
    );
    expect(blockedRes.status).toBe(200);
    const blockedBody = (await blockedRes.json()) as { logUnavailableReason: string | null };
    expect(blockedBody.logUnavailableReason).toContain('Blocked unexpected log redirect');
    expect(evilFetchCount).toBe(0);
  });

  it('persists pin and snooze via POST /api/pull/:owner/:repo/:number/triage and updates snapshot ETag without GitHub calls', async () => {
    let graphqlCalls = 0;
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      graphqlCalls++;
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('query Snapshot')) {
        return jsonResponse({
          data: {
            viewer: {
              login: VIEWER_LOGIN,
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [fixtureNoCiRollup],
              },
            },
          },
        });
      }
      return jsonResponse({ data: { search: { nodes: [] } } });
    });

    await setupRuntime(fetchFn);

    const initialSnap = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    expect(initialSnap.status).toBe(200);
    const initialEtag = initialSnap.headers.get('etag');
    const callsAfterInitial = graphqlCalls;

    // Cross-origin triage POST is forbidden
    const crossOrigin = await postTriage(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/docs/202/triage', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
          body: JSON.stringify({ action: 'pin' }),
        }),
        { owner: 'acme', repo: 'docs', number: '202' },
      ),
    );
    expect(crossOrigin.status).toBe(403);

    // Missing condition for snooze returns 400
    const badSnooze = await postTriage(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/docs/202/triage', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ action: 'snooze' }),
        }),
        { owner: 'acme', repo: 'docs', number: '202' },
      ),
    );
    expect(badSnooze.status).toBe(400);

    // Pinning updates cached snapshot immediately with zero GitHub calls
    const pinRes = await postTriage(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/docs/202/triage', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ action: 'pin' }),
        }),
        { owner: 'acme', repo: 'docs', number: '202' },
      ),
    );
    expect(pinRes.status).toBe(200);
    expect(await pinRes.json()).toMatchObject({
      ok: true,
      key: 'acme/docs#202',
      triage: { pinned: true, isSnoozed: false },
    });

    const afterPinSnap = await getSnapshot(
      makeApiContext(new Request('http://127.0.0.1:4321/api/snapshot')),
    );
    expect(afterPinSnap.headers.get('etag')).not.toBe(initialEtag);
    expect(graphqlCalls).toBe(callsAfterInitial);
    const afterPinBody = (await afterPinSnap.json()) as SnapshotResponse;
    expect(afterPinBody.pullRequests[0]?.triage?.pinned).toBe(true);

    // Snoozing clears pin and marks PR snoozed
    const snoozeRes = await postTriage(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/docs/202/triage', {
          method: 'POST',
          headers: {
            'sec-fetch-site': 'same-origin',
            origin: 'http://127.0.0.1:4321',
            host: '127.0.0.1:4321',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            action: 'snooze',
            condition: { kind: 'until-push', headRefOid: fixtureNoCiRollup.headRefOid },
          }),
        }),
        { owner: 'acme', repo: 'docs', number: '202' },
      ),
    );
    expect(snoozeRes.status).toBe(200);
    expect(await snoozeRes.json()).toMatchObject({
      ok: true,
      triage: {
        pinned: false,
        isSnoozed: true,
        snoozeCondition: { kind: 'until-push' },
      },
    });
  });

  it('supports quick review submission, thread reply/resolve, and repo reviewer management', async () => {
    let repoReviewersFetches = 0;
    const requestedMethods: string[] = [];

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (
        url === 'https://api.github.com/repos/acme/core-api/pulls/42/reviews' &&
        method === 'POST'
      ) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { event?: string };
        return jsonResponse({ id: 1, state: body.event === 'APPROVE' ? 'APPROVED' : 'COMMENTED' });
      }

      if (url === 'https://api.github.com/repos/acme/core-api/pulls/42/requested_reviewers') {
        requestedMethods.push(method);
        return jsonResponse({
          requested_reviewers: method === 'POST' ? [{ login: 'ana' }] : [],
          requested_teams: [],
        });
      }

      if (url === 'https://api.github.com/graphql') {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
        if (parsed.query?.includes('AddPullRequestReviewThreadReply')) {
          return jsonResponse({
            data: {
              addPullRequestReviewThreadReply: {
                comment: {
                  id: 'PRRC_reply1',
                  createdAt: '2026-11-24T12:00:00.000Z',
                  url: 'https://github.com/acme/core-api/pull/42#discussion_r1',
                  bodyText: 'Fixed in latest push',
                  bodyHTML: '<p>Fixed in latest push</p><script>alert(1)</script>',
                  author: { login: VIEWER_LOGIN },
                },
              },
            },
          });
        }
        if (parsed.query?.includes('ResolveReviewThread')) {
          return jsonResponse({
            data: { resolveReviewThread: { thread: { id: 'PRRT_thread1', isResolved: true } } },
          });
        }
        if (parsed.query?.includes('RepoReviewers')) {
          repoReviewersFetches++;
          return jsonResponse({
            data: {
              repository: {
                assignableUsers: {
                  nodes: [
                    { login: 'leo', name: 'Leo' },
                    { login: 'ana', name: 'Ana' },
                  ],
                },
              },
            },
          });
        }
      }

      return jsonResponse({ message: 'Not found' }, 404);
    });

    await setupRuntime(fetchFn);
    const sameOriginHeaders = {
      'sec-fetch-site': 'same-origin',
      origin: 'http://127.0.0.1:4321',
      host: '127.0.0.1:4321',
      'content-type': 'application/json',
    };

    // REQUEST_CHANGES without body -> 400
    const missingBody = await postReview(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/review', {
          method: 'POST',
          headers: sameOriginHeaders,
          body: JSON.stringify({ event: 'REQUEST_CHANGES', body: '   ' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(missingBody.status).toBe(400);

    // APPROVE without body -> 200
    const approveRes = await postReview(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/review', {
          method: 'POST',
          headers: sameOriginHeaders,
          body: JSON.stringify({ event: 'APPROVE' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(approveRes.status).toBe(200);
    expect(await approveRes.json()).toEqual({ ok: true, event: 'APPROVE', state: 'APPROVED' });

    // Thread reply sanitizes returned HTML
    const replyRes = await postThreadReply(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/threads/PRRT_thread1/reply', {
          method: 'POST',
          headers: sameOriginHeaders,
          body: JSON.stringify({ body: 'Fixed in latest push' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42', threadId: 'PRRT_thread1' },
      ),
    );
    expect(replyRes.status).toBe(200);
    const replyBody = (await replyRes.json()) as {
      ok: boolean;
      comment: { bodyHtml: string; author: string };
    };
    expect(replyBody.ok).toBe(true);
    expect(replyBody.comment.bodyHtml).not.toContain('<script>');

    // Resolve thread
    const resolveRes = await postThreadResolve(
      makeApiContext(
        new Request(
          'http://127.0.0.1:4321/api/pull/acme/core-api/42/threads/PRRT_thread1/resolve',
          {
            method: 'POST',
            headers: sameOriginHeaders,
            body: JSON.stringify({ resolved: true }),
          },
        ),
        { owner: 'acme', repo: 'core-api', number: '42', threadId: 'PRRT_thread1' },
      ),
    );
    expect(resolveRes.status).toBe(200);
    expect(await resolveRes.json()).toEqual({
      ok: true,
      threadId: 'PRRT_thread1',
      isResolved: true,
    });

    // Repo reviewers are cached and sorted
    const revList1 = await getRepoReviewers(
      makeApiContext(new Request('http://127.0.0.1:4321/api/repo/acme/core-api/reviewers'), {
        owner: 'acme',
        repo: 'core-api',
      }),
    );
    await getRepoReviewers(
      makeApiContext(new Request('http://127.0.0.1:4321/api/repo/acme/core-api/reviewers'), {
        owner: 'acme',
        repo: 'core-api',
      }),
    );
    expect(repoReviewersFetches).toBe(1);
    const revBody = (await revList1.json()) as { reviewers: Array<{ login: string }> };
    expect(revBody.reviewers.map((r) => r.login)).toEqual(['ana', 'leo']);

    // Add and remove reviewers
    const updateRevRes = await postReviewers(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/42/reviewers', {
          method: 'POST',
          headers: sameOriginHeaders,
          body: JSON.stringify({ addUsers: ['ana'], removeUsers: ['leo'] }),
        }),
        { owner: 'acme', repo: 'core-api', number: '42' },
      ),
    );
    expect(updateRevRes.status).toBe(200);
    expect(requestedMethods).toEqual(['POST', 'DELETE']);
  });

  it('persists, lists, and deletes filter presets via /api/presets', async () => {
    await setupRuntime(vi.fn<typeof fetch>());
    const sameOriginHeaders = {
      'sec-fetch-site': 'same-origin',
      origin: 'http://127.0.0.1:4321',
      host: '127.0.0.1:4321',
      'content-type': 'application/json',
    };

    const initial = await getPresets(
      makeApiContext(new Request('http://127.0.0.1:4321/api/presets')),
    );
    expect(initial.status).toBe(200);
    expect(await initial.json()).toEqual({ presets: [] });

    const crossOrigin = await postPreset(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/presets', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
          body: JSON.stringify({ name: 'Bad', filters: {} }),
        }),
      ),
    );
    expect(crossOrigin.status).toBe(403);

    const created = await postPreset(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/presets', {
          method: 'POST',
          headers: sameOriginHeaders,
          body: JSON.stringify({
            name: 'Core Stale',
            filters: {
              view: 'mine',
              bucket: '',
              q: '',
              repos: ['acme/core-api'],
              drafts: false,
              snoozed: false,
              staleOnly: true,
              groupByMission: true,
              dependenciesOnly: true,
            },
          }),
        }),
      ),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      preset: { id: string; name: string; filters: { groupByMission?: boolean } };
      presets: Array<{ id: string; filters: { groupByMission?: boolean } }>;
    };
    expect(createdBody.preset.name).toBe('Core Stale');
    expect(createdBody.preset.filters.groupByMission).toBe(true);
    expect(createdBody.preset.filters).toMatchObject({ dependenciesOnly: true });
    expect(createdBody.presets).toHaveLength(1);
    expect(createdBody.presets[0]!.filters.groupByMission).toBe(true);

    const deleted = await deletePreset(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/presets', {
          method: 'DELETE',
          headers: sameOriginHeaders,
          body: JSON.stringify({ id: createdBody.preset.id }),
        }),
      ),
    );
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ presets: [] });
  });

  it('POST /api/pull/:owner/:repo/:number/auto-merge enforces same-origin, validates body, and arms/disarms auto-merge', async () => {
    const { setPullAutoMerge } = (() => {
      const fn = vi.fn<NonNullable<GitHubClient['setPullAutoMerge']>>(
        async (_o, _r, _n, enabled) => ({
          ok: true,
          autoMerge: enabled,
          autoMergeMethod: enabled ? 'SQUASH' : null,
        }),
      );
      return { setPullAutoMerge: fn };
    })();

    const runtime = getRuntime();
    runtime.githubClient.setPullAutoMerge = setPullAutoMerge;

    const crossOrigin = await autoMergeRoute(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/101/auto-merge', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'https://evil.example',
            'sec-fetch-site': 'cross-site',
          },
          body: JSON.stringify({ enabled: true }),
        }),
        { owner: 'acme', repo: 'core-api', number: '101' },
      ),
    );
    expect(crossOrigin.status).toBe(403);

    const sameOriginHeaders = {
      'content-type': 'application/json',
      origin: 'http://127.0.0.1:4321',
      'sec-fetch-site': 'same-origin',
    };

    const badBody = await autoMergeRoute(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/101/auto-merge', {
          method: 'POST',
          headers: sameOriginHeaders,
          body: JSON.stringify({ enabled: 'yes' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '101' },
      ),
    );
    expect(badBody.status).toBe(400);

    const armed = await autoMergeRoute(
      makeApiContext(
        new Request('http://127.0.0.1:4321/api/pull/acme/core-api/101/auto-merge', {
          method: 'POST',
          headers: sameOriginHeaders,
          body: JSON.stringify({ enabled: true, mergeMethod: 'squash' }),
        }),
        { owner: 'acme', repo: 'core-api', number: '101' },
      ),
    );
    expect(armed.status).toBe(200);
    expect(await armed.json()).toEqual({ ok: true, autoMerge: true, autoMergeMethod: 'SQUASH' });
    expect(setPullAutoMerge).toHaveBeenCalledWith('acme', 'core-api', 101, true, {
      mergeMethod: 'squash',
      expectedHeadSha: undefined,
    });
  });

  it('GET /api/ship-radar aggregates unshipped merged PRs across active repositories', async () => {
    await setupRuntime(vi.fn<typeof fetch>());
    const runtime = getRuntime();
    runtime.snapshotService.getSnapshot = vi.fn<typeof runtime.snapshotService.getSnapshot>(
      async () => ({
        snapshot: {
          fetchedAt: new Date(FIXTURE_NOW_MS).toISOString(),
          viewer: { login: VIEWER_LOGIN },
          state: 'ready',
          counts: { needsMe: 0, ready: 1, waiting: 0, draft: 0 },
          rateLimit: { graphql: null, core: null },
          warnings: [],
          pullRequests: [
            {
              key: 'acme/core-api#101',
              owner: 'acme',
              repo: 'core-api',
              repository: 'acme/core-api',
              number: 101,
            } as unknown as import('@/types/pr').PrView,
          ],
        },
        etag: 'W/"test"',
      }),
    );
    runtime.githubClient.fetchRepoShipRadar = vi.fn<
      NonNullable<GitHubClient['fetchRepoShipRadar']>
    >(async (owner, repo) => ({
      repository: `${owner}/${repo}`,
      defaultBranch: 'main',
      latestRelease: {
        tagName: 'v2.0.0',
        name: 'v2.0.0',
        publishedAt: '2026-11-27T00:00:00Z',
        createdAt: '2026-11-27T00:00:00Z',
        url: `https://github.com/${owner}/${repo}/releases/tag/v2.0.0`,
      },
      latestTag: null,
      mergedPulls: [
        {
          number: 99,
          title: 'feat: db schema update',
          url: `https://github.com/${owner}/${repo}/pull/99`,
          mergedAt: '2026-11-28T12:00:00Z',
          baseRefName: 'main',
          author: 'alice',
          labels: [{ name: 'Has migration', color: 'f97316' }],
        },
      ],
    }));

    const res = await getShipRadar(
      makeApiContext(new Request('http://127.0.0.1:4321/api/ship-radar')),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      repositories: Array<{ repository: string; unshippedCount: number; riskCount: number }>;
    };
    expect(body.repositories.length).toBeGreaterThanOrEqual(1);
    expect(body.repositories[0]!.unshippedCount).toBe(1);
    expect(body.repositories[0]!.riskCount).toBe(1);
  });
});
