import { deriveBlockers, deriveBucket, deriveMyAction } from '@/server/derive/bucket';
import { deriveCiInfo } from '@/server/derive/checks';
import { MAX_PROBES_PER_REFRESH, resolveMergeability } from '@/server/derive/mergeability';
import { deriveBlockerSummary } from '@/server/derive/summary';
import type { RawPullRequest, RawReviewDecision } from '@/server/derive/types';
import type { ProbeMergeabilityResult } from '@/server/github-client';
import type { StateStore } from '@/server/state-store';
import type {
  Bucket,
  PrLabel,
  PrReference,
  PrReviewInfo,
  PrSource,
  PrView,
  SnapshotCounts,
} from '@/types/pr';

const SAFE_HEX_COLOR_RE = /^[0-9a-f]{6}$/i;

function normalizeLabels(raw: RawPullRequest): PrLabel[] {
  const nodes = raw.labels?.nodes;
  if (!nodes || nodes.length === 0) {
    return [];
  }
  const out: PrLabel[] = [];
  for (const node of nodes) {
    if (!node || typeof node.name !== 'string' || !node.name.trim()) {
      continue;
    }
    const rawColor = typeof node.color === 'string' ? node.color.trim().replace(/^#/, '') : '';
    out.push({
      name: node.name,
      color: SAFE_HEX_COLOR_RE.test(rawColor) ? rawColor.toLowerCase() : '64748b',
      description:
        typeof node.description === 'string' && node.description.trim().length > 0
          ? node.description.trim()
          : null,
    });
  }
  return out;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface RawPrInput {
  raw: RawPullRequest;
  sources: PrSource[];
}

export interface NormalizeOptions {
  viewerLogin: string;
  stateStore: StateStore;
  probeFn?: (
    owner: string,
    repo: string,
    number: number,
    etag?: string,
  ) => Promise<ProbeMergeabilityResult>;
  nowMs?: number;
  draftBehindByKey?: ReadonlyMap<string, boolean>;
  bypassMergeabilityCache?: boolean;
  preview?: boolean;
}

function mapReviewDecision(raw: RawReviewDecision): PrReviewInfo['decision'] {
  if (raw === 'APPROVED') {
    return 'approved';
  }
  if (raw === 'CHANGES_REQUESTED') {
    return 'changes-requested';
  }
  if (raw === 'REVIEW_REQUIRED') {
    return 'required';
  }
  return 'none';
}

function crossRepoReferences(
  raw: RawPullRequest,
  openKeys: Map<string, string>,
): PrView['references'] {
  const links = new Map<string, PrReference['relation']>();
  const text = [raw.title, ...(raw.labels?.nodes ?? []).map((label) => label?.name), raw.body]
    .join('\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '');
  for (const line of text.split('\n')) {
    if (/^\s*>/.test(line)) continue;
    const prefix = line.replace(/^[\s#*+_-]+/, '');
    const reference =
      /(?<![\w./-])(?:https:\/\/github\.com\/([\w-]+\/[\w.-]+)\/pull\/(\d+)|([\w-]+\/[\w.-]+)#(\d+))\b/gi;
    for (const match of line.matchAll(reference)) {
      const repository = match[1] ?? match[3]!;
      if (repository.toLowerCase() === raw.repository.nameWithOwner.toLowerCase()) continue;
      const key = openKeys.get(repository.toLowerCase() + '#' + (match[2] ?? match[4]));
      if (!key) continue;

      const suffix = line.slice(match.index + match[0].length);
      const mergeFirst = /^merge\s/i.test(prefix) && /^[)>*]*\s+first\b/i.test(suffix);
      if (mergeFirst || /^(?:depends on|blocked by|requires)\b/i.test(prefix)) {
        links.set(key, 'depends-on');
      } else if (/^blocks\b/i.test(prefix)) {
        links.set(key, 'blocks');
      } else if (!links.has(key)) {
        links.set(key, 'linked');
      }
    }
  }
  return links.size ? Array.from(links, ([key, relation]) => ({ key, relation })) : undefined;
}

function latestReview(raw: RawPullRequest): PrView['latestReview'] {
  let latest: PrView['latestReview'];
  for (const review of raw.latestReviews.nodes) {
    if (
      !review?.submittedAt ||
      !review.author ||
      review.state === 'PENDING' ||
      review.state === 'DISMISSED'
    ) {
      continue;
    }
    if (!latest || Date.parse(review.submittedAt) > Date.parse(latest.submittedAt)) {
      latest = {
        state: review.state,
        submittedAt: review.submittedAt,
        author: review.author.login,
        avatarUrl: review.author.avatarUrl,
      };
    }
  }
  return latest;
}

function deriveReviewInfo(
  raw: RawPullRequest,
  sources: PrSource[],
  viewerLogin: string,
): PrReviewInfo {
  const approvals: string[] = [];
  const changesRequested: string[] = [];

  for (const rev of raw.latestReviews.nodes) {
    const login = rev?.author?.login;
    if (!login) {
      continue;
    }
    if (rev.state === 'APPROVED') {
      approvals.push(login);
    } else if (rev.state === 'CHANGES_REQUESTED') {
      changesRequested.push(login);
    }
  }

  const pending: string[] = [];
  let hasDirectViewerRequest = false;
  let hasTeamRequest = false;

  for (const req of raw.reviewRequests.nodes) {
    const reviewer = req?.requestedReviewer;
    if (!reviewer) {
      continue;
    }
    if (reviewer.login) {
      pending.push(reviewer.login);
      if (reviewer.login.toLowerCase() === viewerLogin.toLowerCase()) {
        hasDirectViewerRequest = true;
      }
    } else if (reviewer.slug) {
      pending.push(`@${reviewer.slug}`);
      hasTeamRequest = true;
    }
  }

  let requestKind: PrReviewInfo['requestKind'];
  if (sources.includes('review-requested')) {
    if (hasDirectViewerRequest) {
      requestKind = 'direct';
    } else if (hasTeamRequest) {
      requestKind = 'team';
    } else {
      requestKind = 'direct';
    }
  }

  return {
    decision: mapReviewDecision(raw.reviewDecision),
    ...(requestKind ? { requestKind } : {}),
    approvals,
    changesRequested,
    pending,
  };
}

function computeWholeDays(isoDate: string, nowMs: number): number {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) {
    return 0;
  }
  return Math.max(0, Math.floor((nowMs - ts) / MS_PER_DAY));
}

export function isActivePullRequest(raw: RawPullRequest): boolean {
  if (raw.closed === true) {
    return false;
  }
  if (raw.state !== undefined && raw.state !== 'OPEN') {
    return false;
  }
  if (
    raw.repository.isArchived === true ||
    raw.repository.isDisabled === true ||
    raw.repository.isLocked === true
  ) {
    return false;
  }
  return true;
}

export function mergeRawPullRequests(
  authored: RawPullRequest[],
  reviewRequested: RawPullRequest[],
  repoPulls: RawPullRequest[] = [],
): RawPrInput[] {
  const merged = new Map<string, RawPrInput>();

  for (const pr of authored) {
    if (!isActivePullRequest(pr)) {
      continue;
    }
    merged.set(pr.id, { raw: pr, sources: ['authored'] });
  }

  for (const pr of reviewRequested) {
    if (!isActivePullRequest(pr)) {
      continue;
    }
    const existing = merged.get(pr.id);
    if (existing) {
      if (!existing.sources.includes('review-requested')) {
        existing.sources.push('review-requested');
      }
    } else {
      merged.set(pr.id, { raw: pr, sources: ['review-requested'] });
    }
  }

  for (const pr of repoPulls) {
    if (!isActivePullRequest(pr)) {
      continue;
    }
    const existing = merged.get(pr.id);
    if (existing) {
      if (!existing.sources.includes('repo')) {
        existing.sources.push('repo');
      }
    } else {
      merged.set(pr.id, { raw: pr, sources: ['repo'] });
    }
  }

  return Array.from(merged.values());
}

const BUCKET_ORDER: Record<Bucket, number> = {
  'needs-me': 0,
  ready: 1,
  waiting: 2,
  draft: 3,
};

function priorityScore(pr: PrView): number {
  if (pr.bucket === 'needs-me') {
    if (pr.ci.state === 'failing') {
      return 0;
    }
    if (pr.merge.state === 'conflicting') {
      return 1;
    }
    if (pr.review.decision === 'changes-requested' || pr.review.changesRequested.length > 0) {
      return 2;
    }
    if (pr.review.requestKind === 'direct') {
      return 3;
    }
    return 4;
  }
  return 0;
}

// Newest first: least idle, then most recently updated.
function compareNewestFirst(a: PrView, b: PrView): number {
  const idleDiff = a.idleDays - b.idleDays;
  if (idleDiff !== 0) {
    return idleDiff;
  }
  return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
}

export function sortPullRequests(prs: PrView[]): PrView[] {
  return [...prs].sort((a, b) => {
    const bucketDiff = BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket];
    if (bucketDiff !== 0) {
      return bucketDiff;
    }
    if (a.bucket === 'needs-me') {
      const scoreDiff = priorityScore(a) - priorityScore(b);
      if (scoreDiff !== 0) {
        return scoreDiff;
      }
      return compareNewestFirst(a, b);
    }
    if (a.bucket === 'waiting') {
      const aAuthored = a.sources.includes('authored');
      const bAuthored = b.sources.includes('authored');
      if (aAuthored !== bAuthored) {
        return aAuthored ? -1 : 1;
      }
      if (aAuthored) {
        return compareNewestFirst(a, b);
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    }
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}

export function computeCounts(prs: PrView[]): SnapshotCounts {
  const counts: SnapshotCounts = {
    needsMe: 0,
    ready: 0,
    waiting: 0,
    draft: 0,
  };
  for (const pr of prs) {
    if (pr.bucket === 'needs-me') {
      counts.needsMe++;
    } else if (pr.bucket === 'ready') {
      counts.ready++;
    } else if (pr.bucket === 'waiting') {
      counts.waiting++;
    } else {
      counts.draft++;
    }
  }
  return counts;
}

export async function normalizePullRequests(
  inputs: RawPrInput[],
  options: NormalizeOptions,
): Promise<{ pullRequests: PrView[]; hasCachedMergeability: boolean }> {
  const nowMs = options.nowMs ?? Date.now();
  const probeBudget = { remaining: MAX_PROBES_PER_REFRESH };
  const views: PrView[] = [];
  const openKeys = new Map(
    inputs.map(({ raw }) => {
      const key = raw.repository.nameWithOwner + '#' + raw.number;
      return [key.toLowerCase(), key];
    }),
  );
  let hasCachedMergeability = false;

  for (const item of inputs) {
    const { raw, sources } = item;
    const [owner = '', repo = ''] = raw.repository.nameWithOwner.split('/');
    const key = `${raw.repository.nameWithOwner}#${raw.number}`;

    const lastCommit = raw.commits.nodes[0]?.commit;
    const lastCommittedAt = lastCommit?.committedDate ?? raw.updatedAt;
    const ci = deriveCiInfo(lastCommit?.statusCheckRollup ?? null, raw.url);
    const review = deriveReviewInfo(raw, sources, options.viewerLogin);
    const resolvedMerge = await resolveMergeability(raw, {
      stateStore: options.stateStore,
      probeFn: options.probeFn,
      nowMs,
      probeBudget,
      isBehindBase: options.draftBehindByKey?.get(key),
      bypassCache: options.bypassMergeabilityCache,
      preview: options.preview,
    });
    if (resolvedMerge.merge.source === 'cached') {
      hasCachedMergeability = true;
    }

    const mergeQueue = raw.mergeQueueEntry
      ? {
          position: raw.mergeQueueEntry.position,
          state: raw.mergeQueueEntry.state,
          estimatedTimeToMerge: raw.mergeQueueEntry.estimatedTimeToMerge,
        }
      : null;

    const bucketInput = {
      isDraft: raw.isDraft,
      sources,
      ci,
      review,
      merge: resolvedMerge.merge,
      effectiveMergeStateStatus: resolvedMerge.effectiveMergeStateStatus,
      autoMerge: raw.autoMergeRequest !== null,
      mergeQueue,
    };

    const bucket = deriveBucket(bucketInput);
    const myAction = deriveMyAction(bucketInput, bucket);
    const blockers = deriveBlockers(bucketInput);
    const ageDays = computeWholeDays(raw.createdAt, nowMs);
    const idleDays = computeWholeDays(lastCommittedAt, nowMs);
    const blockerSummary = deriveBlockerSummary({
      isDraft: raw.isDraft,
      sources,
      bucket,
      ci,
      review,
      merge: resolvedMerge.merge,
      autoMerge: raw.autoMergeRequest !== null,
      mergeQueue,
      idleDays,
      viewerLogin: options.viewerLogin,
    });

    const unresolvedThreadCount = (raw.reviewThreads?.nodes ?? []).filter(
      (node) => node !== null && node.isResolved === false,
    ).length;

    views.push({
      key,
      owner,
      repo,
      repository: raw.repository.nameWithOwner,
      number: raw.number,
      title: raw.title,
      url: raw.url,
      author: raw.author?.login ?? (sources.includes('authored') ? options.viewerLogin : 'ghost'),
      references: crossRepoReferences(raw, openKeys),
      authorAvatarUrl: raw.author?.avatarUrl,
      latestCommit: lastCommit?.messageHeadline
        ? {
            headline: lastCommit.messageHeadline,
            author: lastCommit.author?.user?.login,
            avatarUrl: lastCommit.author?.user?.avatarUrl,
          }
        : undefined,
      latestReview: latestReview(raw),
      baseRefName: raw.baseRefName,
      headRefName: raw.headRefName,
      headRefOid: raw.headRefOid,
      isDraft: raw.isDraft,
      labels: normalizeLabels(raw),
      sources,
      bucket,
      myAction,
      blockers,
      ci,
      review,
      merge: resolvedMerge.merge,
      autoMerge: raw.autoMergeRequest !== null,
      autoMergeMethod: raw.autoMergeRequest?.mergeMethod ?? null,
      mergeQueue,
      size: {
        additions: raw.additions,
        deletions: raw.deletions,
        files: raw.changedFiles,
      },
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
      lastCommittedAt,
      ageDays,
      idleDays,
      blockerSummary,
      unresolvedThreadCount,
    });
  }

  return {
    pullRequests: sortPullRequests(views),
    hasCachedMergeability,
  };
}
