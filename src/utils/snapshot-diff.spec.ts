// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { PrView } from '@/types/pr';
import { diffSnapshots, mergeRecentChanges } from '@/utils/snapshot-diff';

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
    bucket: 'needs-me',
    myAction: 'fix-ci',
    blockers: ['ci-failing'],
    ci: {
      state: 'failing',
      passing: 1,
      failing: [{ name: 'test', url: '' }],
      pending: 0,
      hiddenCount: 0,
    },
    review: { decision: 'required', approvals: [], changesRequested: [], pending: ['ana'] },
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
    blockerSummary: 'CI 1 failing',
    ...overrides,
  };
}

describe('diffSnapshots', () => {
  it('detects CI green, approval, ready-to-merge, conflict, new review request, and merged/closed transitions', () => {
    const prev = [
      makePr({ key: 'acme/app#1', number: 1 }),
      makePr({
        key: 'acme/app#2',
        number: 2,
        ci: { state: 'passing', passing: 2, failing: [], pending: 0, hiddenCount: 0 },
        merge: { state: 'clean', source: 'fresh' },
      }),
      makePr({ key: 'acme/app#3', number: 3 }),
    ];

    const next = [
      // #1 turned green + approved -> ready to merge
      makePr({
        key: 'acme/app#1',
        number: 1,
        bucket: 'ready',
        blockers: [],
        ci: { state: 'passing', passing: 2, failing: [], pending: 0, hiddenCount: 0 },
        review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
        merge: { state: 'clean', source: 'fresh' },
      }),
      // #2 developed a conflict and CI failed
      makePr({
        key: 'acme/app#2',
        number: 2,
        ci: {
          state: 'failing',
          passing: 1,
          failing: [{ name: 'unit', url: '' }],
          pending: 0,
          hiddenCount: 0,
        },
        merge: { state: 'conflicting', source: 'fresh' },
      }),
      // #4 newly requested review
      makePr({
        key: 'acme/app#4',
        number: 4,
        sources: ['review-requested'],
        author: 'bob',
      }),
    ];

    const events = diffSnapshots(prev, next, '2026-11-29T10:45:00Z');
    const kindsByPr = events.map((e) => `${e.prKey}:${e.kind}`);

    expect(kindsByPr).toContain('acme/app#1:ready');
    expect(kindsByPr).toContain('acme/app#1:ci-green');
    expect(kindsByPr).toContain('acme/app#1:approved');
    expect(kindsByPr).toContain('acme/app#2:ci-red');
    expect(kindsByPr).toContain('acme/app#2:conflicted');
    expect(kindsByPr).toContain('acme/app#4:review-requested');
    expect(kindsByPr).toContain('acme/app#3:closed');

    for (const event of events) {
      expect(event.repository).toBe('acme/app');
    }

    // Ready event suppresses duplicate notification on ci-green/approved for same PR
    const readyEvt = events.find((e) => e.prKey === 'acme/app#1' && e.kind === 'ready')!;
    const greenEvt = events.find((e) => e.prKey === 'acme/app#1' && e.kind === 'ci-green')!;
    expect(readyEvt.notifiable).toBe(true);
    expect(greenEvt.notifiable).toBe(false);
  });

  it('bounds and deduplicates merged recent changes', () => {
    const a = {
      id: '1',
      kind: 'ready' as const,
      prKey: 'acme/app#1',
      repository: 'acme/app',
      title: 'a',
      summary: 'a',
      tone: 'ok' as const,
      detectedAt: '2026-11-29T10:00:00Z',
      notifiable: true,
    };
    const b = { ...a, id: '2', summary: 'b' };
    expect(mergeRecentChanges([a], [b, a], 2).map((x) => x.id)).toEqual(['2', '1']);
  });
});
