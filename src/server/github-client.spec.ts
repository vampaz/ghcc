import { describe, expect, it, vi } from 'vitest';
import { createTokenStore } from '@/server/auth';
import { makeBaseRawPr } from '@/server/derive/__fixtures__/pull-requests';
import { createGitHubClient, GitHubRateLimitError } from '@/server/github-client';

function clientWithFetch(fetchFn: typeof fetch) {
  const tokenStore = createTokenStore();
  vi.spyOn(tokenStore, 'getToken').mockResolvedValue('test');
  return createGitHubClient({ tokenStore, fetchFn });
}

describe('repository pull request batches', () => {
  it('paginates IDs, reuses loaded PRs and fetches missing details concurrently in stable order', async () => {
    const pulls = Array.from({ length: 111 }, (_, i) =>
      makeBaseRawPr({ id: String(i), number: i + 1 }),
    );
    const byId = new Map(pulls.map((pr) => [pr.id, pr]));
    const knownPulls = new Map(pulls.slice(0, 3).map((pr) => [pr.id, pr]));
    const seen: string[] = [];
    const cursors: (string | null)[] = [];
    let active = 0;
    let peak = 0;
    let requests = 0;
    const client = clientWithFetch(async (_url, init) => {
      const { variables } = JSON.parse(String(init?.body));
      const rateLimit = {
        remaining: 5000 - ++requests,
        limit: 5000,
        cost: 1,
        resetAt: '2026-12-27T00:00:00Z',
      };
      if (!variables.ids) {
        cursors.push(variables.cursor);
        const first = variables.cursor === null;
        const nodes = (first ? pulls.slice(0, 100) : pulls.slice(99)).map(({ id }) => ({ id }));
        return Response.json({
          data: {
            repository: {
              pullRequests: { nodes, pageInfo: { hasNextPage: first, endCursor: 'next' } },
            },
            rateLimit,
          },
        });
      }
      const ids: string[] = variables.ids;
      seen.push(...ids);
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, ids[0] === '3' ? 10 : 1));
      active--;
      return Response.json({ data: { nodes: ids.map((id) => byId.get(id)), rateLimit } });
    });
    const result = await client.fetchRepoPulls('acme', 'web-app', { knownPulls });
    expect(cursors).toEqual([null, 'next']);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(4);
    expect(seen).toEqual(pulls.slice(3).map((pr) => pr.id));
    expect(result.pullRequests).toEqual(pulls);
    expect(result.cost).toBe(requests);
    expect(result.rateLimit?.remaining).toBe(5000 - requests);
  });

  it('limits concurrent requests across several large repositories', async () => {
    let peak = 0;
    let active = 0;
    const client = clientWithFetch(async (_url, init) => {
      const { variables } = JSON.parse(String(init?.body));
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      if (variables.ids)
        return Response.json({
          data: { nodes: variables.ids.map((id: string) => makeBaseRawPr({ id })) },
        });
      const nodes = Array.from({ length: 48 }, (_, i) => ({ id: variables.repo + i }));
      return Response.json({
        data: { repository: { pullRequests: { nodes, pageInfo: { hasNextPage: false } } } },
      });
    });
    const results = await Promise.all(
      ['one', 'two', 'three', 'four'].map((repo) => client.fetchRepoPulls('acme', repo)),
    );
    expect(peak).toBeLessThanOrEqual(6);
    expect(results.map((r) => r.pullRequests.length)).toEqual([48, 48, 48, 48]);
  });

  it('stops sibling repositories from starting more batches after a rate limit and permits a later refresh', async () => {
    const release = Promise.withResolvers<void>();
    let blocked = true;
    const client = clientWithFetch(async (_url, init) => {
      const { variables } = JSON.parse(String(init?.body));
      if (!variables.ids) {
        const nodes = Array.from({ length: variables.repo === 'one' ? 1 : 60 }, (_, i) => ({
          id: variables.repo + i,
        }));
        return Response.json({
          data: { repository: { pullRequests: { nodes, pageInfo: { hasNextPage: false } } } },
        });
      }
      if (blocked && variables.ids[0] === 'one0') return new Response('limited', { status: 429 });
      await release.promise;
      return Response.json({
        data: { nodes: variables.ids.map((id: string) => makeBaseRawPr({ id })) },
      });
    });
    const first = client.fetchRepoPulls('acme', 'one');
    const second = client.fetchRepoPulls('acme', 'two');
    await expect(first).rejects.toBeInstanceOf(GitHubRateLimitError);
    release.resolve();
    await expect(second).rejects.toBeInstanceOf(GitHubRateLimitError);
    blocked = false;
    expect((await client.fetchRepoPulls('acme', 'one')).pullRequests).toHaveLength(1);
  });

  it('warns when an indexed PR disappears during detail loading', async () => {
    const client = clientWithFetch(async (_url, init) => {
      const { variables } = JSON.parse(String(init?.body));
      if (variables.ids) return Response.json({ data: { nodes: [null] } });
      return Response.json({
        data: {
          repository: {
            pullRequests: { nodes: [{ id: 'one' }], pageInfo: { hasNextPage: false } },
          },
        },
      });
    });
    const result = await client.fetchRepoPulls('acme', 'one');
    expect(result.warnings[0]?.code).toBe('graphql-partial-error');
  });

  it('does not retry a rate-limited batch or schedule additional batches', async () => {
    let calls = 0;
    const client = clientWithFetch(async (_url, init) => {
      const { variables } = JSON.parse(String(init?.body));
      if (!variables.ids) {
        const nodes = Array.from({ length: 80 }, (_, i) => ({ id: String(i) }));
        return Response.json({
          data: { repository: { pullRequests: { nodes, pageInfo: { hasNextPage: false } } } },
        });
      }
      calls++;
      return new Response('rate limit', { status: 429 });
    });
    await expect(client.fetchRepoPulls('acme', 'web-app')).rejects.toBeInstanceOf(
      GitHubRateLimitError,
    );
    expect(calls).toBeLessThanOrEqual(4);
  });
});
