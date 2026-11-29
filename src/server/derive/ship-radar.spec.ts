// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { deriveRepoShipRadar, sortShipRadarRepos } from '@/server/derive/ship-radar';

describe('deriveRepoShipRadar', () => {
  it('filters merged default-branch PRs newer than the latest release and flags risk labels', () => {
    const radar = deriveRepoShipRadar(
      {
        repository: 'acme/api',
        defaultBranch: 'master',
        latestRelease: {
          tagName: 'v1.4.0',
          name: 'Release v1.4.0',
          publishedAt: '2026-11-27T12:00:00Z',
          createdAt: '2026-11-27T11:55:00Z',
          url: 'https://github.com/acme/api/releases/tag/v1.4.0',
        },
        latestTag: { name: 'v1.4.0', committedDate: '2026-11-27T11:50:00Z' },
        mergedPulls: [
          {
            number: 105,
            title: 'feat: add billing table',
            url: 'https://github.com/acme/api/pull/105',
            mergedAt: '2026-11-28T10:00:00Z',
            baseRefName: 'master',
            author: 'alice',
            labels: [{ name: 'Has migration', color: 'f97316' }],
          },
          {
            number: 104,
            title: 'fix: merged before release',
            url: 'https://github.com/acme/api/pull/104',
            mergedAt: '2026-11-26T10:00:00Z',
            baseRefName: 'master',
            author: 'bob',
            labels: [],
          },
          {
            number: 106,
            title: 'chore: non-default branch merge',
            url: 'https://github.com/acme/api/pull/106',
            mergedAt: '2026-11-28T11:00:00Z',
            baseRefName: 'release/next',
            author: 'carol',
            labels: [],
          },
        ],
      },
      Date.parse('2026-11-29T10:00:00Z'),
    );

    expect(radar.mode).toBe('since-release');
    expect(radar.latestShip?.name).toBe('v1.4.0');
    expect(radar.unshippedCount).toBe(1);
    expect(radar.riskCount).toBe(1);
    expect(radar.unshippedPulls[0]!.number).toBe(105);
    expect(radar.unshippedPulls[0]!.riskLabels).toEqual(['Has migration']);
  });

  it('falls back to last 14 days merged when a repository has no releases or tags', () => {
    const nowMs = Date.parse('2026-11-29T10:00:00Z');
    const radar = deriveRepoShipRadar(
      {
        repository: 'acme/web',
        defaultBranch: 'main',
        latestRelease: null,
        latestTag: null,
        mergedPulls: [
          {
            number: 20,
            title: 'feat: recent',
            url: 'https://github.com/acme/web/pull/20',
            mergedAt: '2026-11-28T10:00:00Z',
            baseRefName: 'main',
            author: 'alice',
            labels: [],
          },
          {
            number: 10,
            title: 'chore: old',
            url: 'https://github.com/acme/web/pull/10',
            mergedAt: '2026-10-01T10:00:00Z',
            baseRefName: 'main',
            author: 'alice',
            labels: [],
          },
        ],
      },
      nowMs,
    );

    expect(radar.mode).toBe('recent-merged');
    expect(radar.unshippedCount).toBe(1);
    expect(radar.unshippedPulls[0]!.number).toBe(20);
    expect(sortShipRadarRepos([radar])).toHaveLength(1);
  });

  it('sorts repos with high-attention risk and active unshipped releases ahead of no-release 14d fallback repos', () => {
    const docsFallback = deriveRepoShipRadar(
      {
        repository: 'acme/docs',
        defaultBranch: 'master',
        latestRelease: null,
        latestTag: null,
        mergedPulls: [
          {
            number: 1,
            title: 'docs: update 1',
            url: 'https://github.com/acme/docs/pull/1',
            mergedAt: '2026-11-28T10:00:00Z',
            baseRefName: 'master',
            author: 'alice',
            labels: [],
          },
          {
            number: 2,
            title: 'docs: update 2',
            url: 'https://github.com/acme/docs/pull/2',
            mergedAt: '2026-11-28T11:00:00Z',
            baseRefName: 'master',
            author: 'alice',
            labels: [],
          },
        ],
      },
      Date.parse('2026-11-29T10:00:00Z'),
    );

    const apiReleaseUnshipped = deriveRepoShipRadar(
      {
        repository: 'acme/api',
        defaultBranch: 'master',
        latestRelease: {
          tagName: 'v2.0.0',
          name: 'v2.0.0',
          publishedAt: '2026-11-27T10:00:00Z',
          createdAt: '2026-11-27T10:00:00Z',
          url: null,
        },
        latestTag: null,
        mergedPulls: [
          {
            number: 99,
            title: 'fix: hotfix patch',
            url: 'https://github.com/acme/api/pull/99',
            mergedAt: '2026-11-28T10:00:00Z',
            baseRefName: 'master',
            author: 'bob',
            labels: [{ name: 'Hotfix', color: 'dc2626' }],
          },
        ],
      },
      Date.parse('2026-11-29T10:00:00Z'),
    );

    const webReleaseClean = deriveRepoShipRadar(
      {
        repository: 'acme/web',
        defaultBranch: 'master',
        latestRelease: {
          tagName: 'v3.0.0',
          name: 'v3.0.0',
          publishedAt: '2026-11-29T09:00:00Z',
          createdAt: '2026-11-29T09:00:00Z',
          url: null,
        },
        latestTag: null,
        mergedPulls: [],
      },
      Date.parse('2026-11-29T10:00:00Z'),
    );

    const sorted = sortShipRadarRepos([docsFallback, webReleaseClean, apiReleaseUnshipped]);
    expect(sorted.map((r) => r.repository)).toEqual(['acme/api', 'acme/docs', 'acme/web']);
  });
});
