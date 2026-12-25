import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MergeabilityContext } from '@/server/derive/mergeability';
import {
  computeCounts,
  isActivePullRequest,
  mergeRawPullRequests,
  normalizePullRequests,
  sortPullRequests,
} from '@/server/derive/normalize';
import {
  FIXTURE_NOW_MS,
  VIEWER_LOGIN,
  fixtureArchivedRepo,
  fixtureAutoMerge,
  fixtureBlockedReviewRequired,
  fixtureClosedPr,
  fixtureConflictingDraft,
  fixtureDirectReviewRequest,
  fixtureDisabledRepo,
  fixtureDraftChangesRequested,
  fixtureLockedRepo,
  fixtureMergeQueue,
  fixtureNoCiRollup,
  fixtureNullReviewDecisionTwoApprovals,
  fixtureTeamReviewRequest,
  fixtureTruncatedFailingCi,
  fixtureUnknownMergeable,
  makeBaseRawPr,
} from '@/server/derive/__fixtures__/pull-requests';
import { StateStore } from '@/server/state-store';
import type { PrView } from '@/types/pr';

function makeSortablePr(overrides: Partial<PrView> = {}): PrView {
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
    headRefOid: 'oid-1',
    isDraft: false,
    labels: [],
    sources: ['authored'],
    bucket: 'needs-me',
    myAction: 'none',
    blockers: [],
    ci: { state: 'pending', passing: 0, failing: [], pending: 1, hiddenCount: 0 },
    review: { decision: 'required', approvals: [], changesRequested: [], pending: [] },
    merge: { state: 'clean', source: 'fresh' },
    autoMerge: false,
    autoMergeMethod: null,
    mergeQueue: null,
    size: { additions: 1, deletions: 1, files: 1 },
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    lastCommittedAt: '2026-11-01T00:00:00Z',
    ageDays: 7,
    idleDays: 0,
    blockerSummary: '',
    ...overrides,
  };
}

describe('derive/normalize fixtures', () => {
  const dirs: string[] = [];

  async function makeStore(): Promise<StateStore> {
    const dir = await mkdtemp(join(tmpdir(), 'ghcc-norm-'));
    dirs.push(dir);
    return new StateStore(join(dir, 'state.json'));
  }

  afterEach(async () => {
    while (dirs.length > 0) {
      const dir = dirs.pop();
      if (dir) {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  it('resolves cross-repository references to open PRs without exposing the description', async () => {
    const raw = makeBaseRawPr({
      title: 'Update web client for acme/api#2',
      body: [
        '- **Depends on:** [service](https://github.com/ACME/api/pull/2/files)',
        'Also see acme/api#2 and acme/web-app#102',
        'Blocks acme/worker#3',
        'Related acme/lib#4 and acme/other#99',
        '**Merge [backend #6](https://github.com/acme/backend/pull/6) first, then merge acme/web-app#101.**',
        'Ignore example `acme/hidden#5`',
        '<!-- acme/hidden#5 -->',
        '> acme/hidden#5',
        '```',
        'acme/hidden#5',
        '```',
      ].join('\n'),
    });
    const others = ['api', 'worker', 'lib', 'hidden', 'backend', 'web-app'].map((repo, i) =>
      makeBaseRawPr({
        repository: { nameWithOwner: 'acme/' + repo },
        number: repo === 'web-app' ? 102 : i + 2,
      }),
    );
    const { pullRequests } = await normalizePullRequests(
      [raw, ...others].map((item) => ({ raw: item, sources: ['repo'] })),
      { viewerLogin: VIEWER_LOGIN, stateStore: await makeStore(), nowMs: FIXTURE_NOW_MS },
    );
    const web = pullRequests.find((pr) => pr.number === 101);
    expect(web?.references).toEqual([
      { key: 'acme/api#2', relation: 'depends-on' },
      { key: 'acme/worker#3', relation: 'blocks' },
      { key: 'acme/lib#4', relation: 'linked' },
      { key: 'acme/backend#6', relation: 'depends-on' },
    ]);
    expect(web).not.toHaveProperty('body');
  });

  it('keeps the head commit and most recent submitted review for the activity map', async () => {
    const raw = makeBaseRawPr({
      author: { login: 'ava', avatarUrl: 'https://avatars.githubusercontent.com/u/123' },
      latestReviews: {
        nodes: [
          { author: { login: 'sam' }, state: 'APPROVED', submittedAt: '2026-11-23T09:00:00Z' },
          { author: { login: 'max' }, state: 'DISMISSED', submittedAt: '2026-11-24T11:00:00Z' },
          {
            author: { login: 'lee' },
            state: 'CHANGES_REQUESTED',
            submittedAt: '2026-11-22T09:00:00Z',
          },
          { author: { login: 'eli' }, state: 'PENDING', submittedAt: null },
          null,
        ],
      },
    });
    const commit = raw.commits.nodes[0]!.commit;
    commit.messageHeadline = 'Fix the retry timer';
    commit.author = { user: { login: 'dev' } };
    const result = await normalizePullRequests([{ raw, sources: ['repo'] }], {
      viewerLogin: VIEWER_LOGIN,
      stateStore: await makeStore(),
      nowMs: FIXTURE_NOW_MS,
    });
    expect(result.pullRequests[0]).toMatchObject({
      authorAvatarUrl: raw.author?.avatarUrl,
      latestCommit: { headline: 'Fix the retry timer', author: 'dev' },
      latestReview: { state: 'APPROVED', author: 'sam', submittedAt: '2026-11-23T09:00:00Z' },
    });
  });

  it('deduplicates PRs present in both authored and review-requested queues preserving both sources', () => {
    const merged = mergeRawPullRequests(
      [fixtureAutoMerge],
      [fixtureAutoMerge, fixtureDirectReviewRequest],
    );
    expect(merged).toHaveLength(2);
    expect(merged[0]!.sources).toEqual(['authored', 'review-requested']);
    expect(merged[1]!.sources).toEqual(['review-requested']);
  });

  it('keeps bucket and urgency order while sorting needs-you ties newest first', () => {
    const sorted = sortPullRequests([
      makeSortablePr({
        key: 'acme/app#old-tie',
        idleDays: 8,
        updatedAt: '2026-11-01T09:00:00Z',
      }),
      makeSortablePr({
        key: 'acme/app#new-tie',
        idleDays: 2,
        updatedAt: '2026-11-05T09:00:00Z',
      }),
      makeSortablePr({
        key: 'acme/app#failing',
        idleDays: 9,
        updatedAt: '2026-11-01T08:00:00Z',
        ci: {
          state: 'failing',
          passing: 0,
          failing: [{ name: 'ci', url: '' }],
          pending: 0,
          hiddenCount: 0,
        },
      }),
      makeSortablePr({ key: 'acme/app#ready', bucket: 'ready', idleDays: 12 }),
      makeSortablePr({ key: 'acme/app#waiting', bucket: 'waiting', idleDays: 12 }),
      makeSortablePr({ key: 'acme/app#draft', bucket: 'draft', isDraft: true, idleDays: 12 }),
    ]);

    // Urgency still wins over recency, then ties break newest first.
    expect(sorted.map((pr) => pr.key)).toEqual([
      'acme/app#failing',
      'acme/app#new-tie',
      'acme/app#old-tie',
      'acme/app#ready',
      'acme/app#waiting',
      'acme/app#draft',
    ]);
  });

  it('breaks equal-idle needs-you and authored waiting ties by most recent update', () => {
    const tied = sortPullRequests([
      makeSortablePr({
        key: 'acme/app#early',
        idleDays: 0,
        updatedAt: '2026-11-01T09:00:00Z',
      }),
      makeSortablePr({
        key: 'acme/app#late',
        idleDays: 0,
        updatedAt: '2026-11-02T09:00:00Z',
      }),
    ]);
    expect(tied.map((pr) => pr.key)).toEqual(['acme/app#late', 'acme/app#early']);

    const waiting = sortPullRequests([
      makeSortablePr({
        key: 'acme/app#mine-old',
        bucket: 'waiting',
        sources: ['authored'],
        idleDays: 6,
      }),
      makeSortablePr({
        key: 'acme/app#mine-new',
        bucket: 'waiting',
        sources: ['authored'],
        idleDays: 1,
      }),
      makeSortablePr({
        key: 'acme/app#team-old',
        bucket: 'waiting',
        sources: ['repo'],
        idleDays: 0,
        updatedAt: '2026-11-01T00:00:00Z',
      }),
      makeSortablePr({
        key: 'acme/app#team-new',
        bucket: 'waiting',
        sources: ['repo'],
        idleDays: 9,
        updatedAt: '2026-11-06T00:00:00Z',
      }),
    ]);
    expect(waiting.map((pr) => pr.key)).toEqual([
      'acme/app#mine-new',
      'acme/app#mine-old',
      'acme/app#team-new',
      'acme/app#team-old',
    ]);
  });

  it('normalizes all mandatory §11 fixtures into expected buckets, actions, and summaries', async () => {
    const store = await makeStore();
    const authored = [
      fixtureUnknownMergeable,
      fixtureNoCiRollup,
      fixtureTruncatedFailingCi,
      fixtureNullReviewDecisionTwoApprovals,
      fixtureBlockedReviewRequired,
      fixtureAutoMerge,
      fixtureMergeQueue,
      fixtureConflictingDraft,
      fixtureDraftChangesRequested,
    ];
    const reviewRequested = [fixtureDirectReviewRequest, fixtureTeamReviewRequest];
    const merged = mergeRawPullRequests(authored, reviewRequested);

    const { pullRequests } = await normalizePullRequests(merged, {
      viewerLogin: VIEWER_LOGIN,
      stateStore: store,
      nowMs: FIXTURE_NOW_MS,
    });

    const byKey = new Map(pullRequests.map((pr) => [pr.key, pr]));

    // Unknown mergeable
    const unknownPr = byKey.get('acme/core-api#201')!;
    expect(unknownPr.merge).toEqual({ state: 'unknown', source: 'unknown' });
    expect(unknownPr.blockerSummary).toContain('merge ?');

    // No CI at all -> ready still reachable
    const noCiPr = byKey.get('acme/docs#202')!;
    expect(noCiPr.ci.state).toBe('none');
    expect(noCiPr.bucket).toBe('ready');
    expect(noCiPr.myAction).toBe('merge');

    // Truncated failing checks -> needs-me + CI failing (see details)
    const truncPr = byKey.get('acme/worker#203')!;
    expect(truncPr.ci.state).toBe('failing');
    expect(truncPr.ci.hiddenCount).toBe(5);
    expect(truncPr.bucket).toBe('needs-me');
    expect(truncPr.blockerSummary).toContain('CI failing (see details)');

    // reviewDecision: null with two approvals -> ready + Approved ✓
    const nullDecPr = byKey.get('vampaz/tools#204')!;
    expect(nullDecPr.review.decision).toBe('none');
    expect(nullDecPr.review.approvals).toEqual(['ana', 'leo']);
    expect(nullDecPr.bucket).toBe('ready');
    expect(nullDecPr.blockerSummary).toContain('Approved ✓');

    // mergeStateStatus: BLOCKED + REVIEW_REQUIRED -> waiting, sorted by idleDays
    const blockedPr = byKey.get('acme/core-api#205')!;
    expect(blockedPr.bucket).toBe('waiting');
    expect(blockedPr.idleDays).toBe(4);
    expect(blockedPr.blockerSummary).toContain('blocked by review');
    expect(blockedPr.blockerSummary).toContain('4d since update');

    // Direct vs team-only review request
    const directPr = byKey.get('acme/core-api#301')!;
    expect(directPr.bucket).toBe('needs-me');
    expect(directPr.review.requestKind).toBe('direct');
    expect(directPr.blockerSummary).toContain('Your review requested');

    const teamPr = byKey.get('acme/web-app#302')!;
    expect(teamPr.bucket).toBe('needs-me');
    expect(teamPr.review.requestKind).toBe('team');
    expect(teamPr.blockerSummary).toContain('Team review requested');

    // Auto-merge -> waiting
    const autoPr = byKey.get('acme/web-app#206')!;
    expect(autoPr.bucket).toBe('waiting');
    expect(autoPr.autoMerge).toBe(true);
    expect(autoPr.blockerSummary).toContain('auto-merge on');

    // Merge queue -> waiting
    const mqPr = byKey.get('acme/core-api#207')!;
    expect(mqPr.bucket).toBe('waiting');
    expect(mqPr.merge.state).toBe('queued');
    expect(mqPr.blockerSummary).toContain('In merge queue (#2)');

    // Conflicting draft vs draft with changes requested
    const conflictDraft = byKey.get('acme/worker#208')!;
    expect(conflictDraft.bucket).toBe('draft');
    const changesDraft = byKey.get('acme/core-api#209')!;
    expect(changesDraft.bucket).toBe('needs-me');

    const counts = computeCounts(pullRequests);
    expect(counts).toEqual({
      needsMe: 4, // truncPr, directPr, teamPr, changesDraft
      ready: 2, // noCiPr, nullDecPr
      waiting: 4, // unknownPr, blockedPr, autoPr, mqPr
      draft: 1, // conflictDraft
    });
  });

  it('excludes archived, disabled, locked repositories and closed PRs before probing or counting', async () => {
    expect(isActivePullRequest(fixtureArchivedRepo)).toBe(false);
    expect(isActivePullRequest(fixtureDisabledRepo)).toBe(false);
    expect(isActivePullRequest(fixtureLockedRepo)).toBe(false);
    expect(isActivePullRequest(fixtureClosedPr)).toBe(false);
    expect(isActivePullRequest(fixtureNoCiRollup)).toBe(true);

    const store = await makeStore();
    const probeFn = vi.fn<NonNullable<MergeabilityContext['probeFn']>>();
    const merged = mergeRawPullRequests(
      [fixtureArchivedRepo, fixtureDisabledRepo, fixtureNoCiRollup],
      [fixtureLockedRepo, fixtureClosedPr],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]!.raw.id).toBe(fixtureNoCiRollup.id);

    const { pullRequests } = await normalizePullRequests(merged, {
      viewerLogin: VIEWER_LOGIN,
      stateStore: store,
      probeFn,
      nowMs: FIXTURE_NOW_MS,
    });

    expect(probeFn).not.toHaveBeenCalled();
    expect(pullRequests).toHaveLength(1);
    expect(computeCounts(pullRequests)).toEqual({
      needsMe: 0,
      ready: 1,
      waiting: 0,
      draft: 0,
    });
  });

  it('keeps behind-base drafts in the draft bucket while exposing merge.state behind and behind-base blocker', async () => {
    const store = await makeStore();
    const behindDraft = makeBaseRawPr({
      id: 'PR_behind_draft',
      number: 299,
      isDraft: true,
      mergeable: 'MERGEABLE',
      mergeStateStatus: 'BEHIND',
      reviewDecision: null,
      latestReviews: { nodes: [] },
      reviewRequests: { nodes: [] },
    });
    const merged = mergeRawPullRequests([behindDraft], []);

    const { pullRequests } = await normalizePullRequests(merged, {
      viewerLogin: VIEWER_LOGIN,
      stateStore: store,
      nowMs: FIXTURE_NOW_MS,
    });

    expect(pullRequests).toHaveLength(1);
    const pr = pullRequests[0]!;
    expect(pr.bucket).toBe('draft');
    expect(pr.myAction).toBe('none');
    expect(pr.merge.state).toBe('behind');
    expect(pr.blockers).toContain('draft');
    expect(pr.blockers).toContain('behind-base');
    expect(pr.blockerSummary).toContain('Draft');
    expect(pr.blockerSummary).toContain('behind base');
  });
});
