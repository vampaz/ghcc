import type { APIRoute } from 'astro';
import { deriveRepoShipRadar, sortShipRadarRepos } from '@/server/derive/ship-radar';
import { GitHubApiError, GitHubAuthError, GitHubRateLimitError } from '@/server/github-client';
import { sanitizeErrorMessage } from '@/server/redact';
import { getRuntime } from '@/server/runtime';
import type { RepoShipRadar, ShipRadarResponse } from '@/types/pr';

const MAX_SHIP_RADAR_REPOS = 8;

export const GET: APIRoute = async ({ request }) => {
  const { githubClient, snapshotService, tokenStore } = getRuntime();
  const force = new URL(request.url).searchParams.get('force') === '1';

  try {
    if (!githubClient.fetchRepoShipRadar) {
      throw new GitHubApiError('Ship radar is unavailable in this runtime', 501);
    }
    const { snapshot } = await snapshotService.getSnapshot();
    const repoNames = Array.from(
      new Set(
        snapshot.pullRequests.map((pr) => pr.repository).filter((name) => name.includes('/')),
      ),
    )
      .sort()
      .slice(0, MAX_SHIP_RADAR_REPOS);

    const nowMs = Date.now();
    const queue = [...repoNames];
    const results: RepoShipRadar[] = [];
    const concurrency = Math.min(2, queue.length);

    async function worker(): Promise<void> {
      while (queue.length > 0) {
        const fullName = queue.shift();
        if (!fullName) {
          continue;
        }
        const [owner, repo] = fullName.split('/');
        if (!owner || !repo) {
          continue;
        }
        try {
          const raw = await githubClient.fetchRepoShipRadar!(owner, repo, { force });
          results.push(deriveRepoShipRadar(raw, nowMs));
        } catch (error) {
          if (error instanceof GitHubAuthError || error instanceof GitHubRateLimitError) {
            throw error;
          }
          // Skip inaccessible repos so partial failures don't break the whole radar
        }
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    const body: ShipRadarResponse = {
      fetchedAt: new Date().toISOString(),
      repositories: sortShipRadarRepos(results),
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-cache',
      },
    });
  } catch (error) {
    const message = sanitizeErrorMessage(error, tokenStore.peekToken());
    let status = 502;
    if (error instanceof GitHubAuthError) {
      status = 401;
    } else if (error instanceof GitHubRateLimitError) {
      status = 429;
    } else if (error instanceof GitHubApiError) {
      status = error.status;
    }
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    });
  }
};
