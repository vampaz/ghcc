// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { PrView } from '@/types/pr';
import { isWaitingOnCi } from '@/utils/waiting';

function makePr(overrides: Partial<PrView> = {}): PrView {
  return {
    key: 'acme/app#1',
    owner: 'acme',
    repo: 'app',
    repository: 'acme/app',
    number: 1,
    title: 'feat: test',
    url: 'https://github.com/acme/app/pull/1',
    author: 'vampaz',
    baseRefName: 'main',
    headRefName: 'feat/1',
    headRefOid: 'a'.repeat(40),
    isDraft: false,
    labels: [],
    sources: ['authored'],
    bucket: 'waiting',
    myAction: 'none',
    blockers: ['ci-pending'],
    ci: { state: 'pending', passing: 3, failing: [], pending: 2, hiddenCount: 0 },
    review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
    merge: { state: 'blocked', source: 'fresh' },
    autoMerge: false,
    autoMergeMethod: null,
    mergeQueue: null,
    size: { additions: 1, deletions: 0, files: 1 },
    createdAt: '2026-11-24T10:00:00Z',
    updatedAt: '2026-11-24T11:00:00Z',
    lastCommittedAt: '2026-11-24T11:00:00Z',
    ageDays: 1,
    idleDays: 0,
    blockerSummary: 'CI 2 pending · blocked by branch rule · Approved ✓',
    ...overrides,
  };
}

describe('isWaitingOnCi', () => {
  it('treats an approved waiting PR with pending CI as waiting on CI', () => {
    expect(isWaitingOnCi(makePr())).toBe(true);
    expect(
      isWaitingOnCi(
        makePr({ review: { decision: 'none', approvals: [], changesRequested: [], pending: [] } }),
      ),
    ).toBe(true);
  });

  it('keeps review, rebase, passing, and non-waiting PRs in the broader wait', () => {
    expect(
      isWaitingOnCi(
        makePr({
          review: { decision: 'required', approvals: [], changesRequested: [], pending: ['ana'] },
        }),
      ),
    ).toBe(false);
    expect(isWaitingOnCi(makePr({ merge: { state: 'behind', source: 'fresh' } }))).toBe(false);
    expect(
      isWaitingOnCi(
        makePr({ ci: { state: 'passing', passing: 4, failing: [], pending: 0, hiddenCount: 0 } }),
      ),
    ).toBe(false);
    expect(isWaitingOnCi(makePr({ bucket: 'ready' }))).toBe(false);
  });
});
