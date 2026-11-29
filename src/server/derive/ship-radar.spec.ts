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
});
