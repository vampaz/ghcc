// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { PrView } from '@/types/pr';
import { deriveReviewerLoad } from '@/utils/reviewer-load';

function makePr(overrides: Partial<PrView>): PrView {
  return {
    key: 'acme/app#1',
    owner: 'acme',
    repo: 'app',
    repository: 'acme/app',
    number: 1,
    title: 'feat: test',
    url: 'https://github.com/acme/app/pull/1',
    author: 'alice',
    baseRefName: 'main',
    headRefName: 'feat/1',
    headRefOid: 'a'.repeat(40),
    isDraft: false,
    labels: [],
    sources: ['repo'],
    bucket: 'waiting',
    myAction: 'none',
    blockers: ['review-required'],
    ci: { state: 'passing', passing: 1, failing: [], pending: 0, hiddenCount: 0 },
    review: { decision: 'required', approvals: [], changesRequested: [], pending: [] },
    merge: { state: 'clean', source: 'fresh' },
    autoMerge: false,
    autoMergeMethod: null,
    mergeQueue: null,
    size: { additions: 10, deletions: 2, files: 1 },
    createdAt: '2026-11-24T10:00:00Z',
    updatedAt: '2026-11-24T11:00:00Z',
    lastCommittedAt: '2026-11-24T11:00:00Z',
    ageDays: 1,
    idleDays: 0,
    blockerSummary: 'waiting on review',
    ...overrides,
  };
}

describe('deriveReviewerLoad', () => {
  it('aggregates pending review load across non-draft PRs, ranks bottlenecks first, and ignores drafts', () => {
    const prs = [
      makePr({
        key: 'acme/app#1',
        idleDays: 4,
        review: {
          decision: 'required',
          approvals: [],
          changesRequested: [],
          pending: ['bob', '@core'],
        },
      }),
      makePr({
        key: 'acme/app#2',
        idleDays: 1,
        review: { decision: 'required', approvals: [], changesRequested: [], pending: ['bob'] },
      }),
      makePr({
        key: 'acme/app#3',
        idleDays: 2,
        review: { decision: 'required', approvals: [], changesRequested: [], pending: ['bob'] },
      }),
      makePr({
        key: 'acme/app#4',
        idleDays: 0,
        review: { decision: 'required', approvals: [], changesRequested: [], pending: ['bob'] },
      }),
      makePr({
        key: 'acme/app#5',
        idleDays: 0,
        review: {
          decision: 'required',
          approvals: [],
          changesRequested: [],
          pending: ['bob', 'carol'],
        },
      }),
      // Draft should be ignored
      makePr({
        key: 'acme/app#6',
        isDraft: true,
        idleDays: 10,
        review: { decision: 'required', approvals: [], changesRequested: [], pending: ['carol'] },
      }),
    ];

    const { entries, loadByLogin } = deriveReviewerLoad(prs);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      login: 'bob',
      isTeam: false,
      pendingCount: 5,
      oldestIdleDays: 4,
      loadLevel: 'heavy',
    });
    expect(entries[1]).toMatchObject({
      login: '@core',
      isTeam: true,
      pendingCount: 1,
      oldestIdleDays: 4,
      loadLevel: 'light',
    });
    expect(entries[2]).toMatchObject({
      login: 'carol',
      pendingCount: 1,
      oldestIdleDays: 0,
      loadLevel: 'light',
    });
    expect(loadByLogin.bob).toBe(5);
    expect(loadByLogin.core).toBe(1);
    expect(loadByLogin.carol).toBe(1);
  });
});
