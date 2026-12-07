import type { PrView } from '@/types/pr';
import { isPrReadyToMerge } from '@/utils/ready-to-merge';

export type SnapshotChangeKind =
  | 'ready'
  | 'ci-green'
  | 'ci-red'
  | 'approved'
  | 'changes-requested'
  | 'conflicted'
  | 'review-requested'
  | 'closed';

export interface SnapshotChangeEvent {
  id: string;
  kind: SnapshotChangeKind;
  prKey: string;
  repository: string;
  title: string;
  summary: string;
  tone: 'ok' | 'amber' | 'red' | 'blue' | 'muted';
  detectedAt: string;
  notifiable: boolean;
}

export const MAX_RECENT_CHANGES = 25;

function isViewerRelevant(pr: PrView): boolean {
  return pr.sources.includes('authored') || pr.sources.includes('review-requested');
}

/**
 * Diffs consecutive pull request snapshots to identify high-signal state
 * transitions ("what just changed") without extra API calls.
 */
export function diffSnapshots(
  previousPulls: readonly PrView[],
  nextPulls: readonly PrView[],
  detectedAt: string,
): SnapshotChangeEvent[] {
  if (previousPulls.length === 0) {
    return [];
  }

  const prevByKey = new Map(previousPulls.map((pr) => [pr.key, pr]));
  const nextByKey = new Map(nextPulls.map((pr) => [pr.key, pr]));
  const events: SnapshotChangeEvent[] = [];

  for (const next of nextPulls) {
    const prev = prevByKey.get(next.key);
    const relevant = isViewerRelevant(next);

    if (!prev) {
      if (next.sources.includes('review-requested') && !next.isDraft) {
        events.push({
          id: `${detectedAt}:${next.key}:review-requested`,
          kind: 'review-requested',
          prKey: next.key,
          repository: next.repository,
          title: next.title,
          summary: `Review requested on ${next.key}`,
          tone: 'blue',
          detectedAt,
          notifiable: true,
        });
      }
      continue;
    }

    const wasReady = isPrReadyToMerge(prev);
    const nowReady = isPrReadyToMerge(next);
    if (!wasReady && nowReady) {
      events.push({
        id: `${detectedAt}:${next.key}:ready`,
        kind: 'ready',
        prKey: next.key,
        repository: next.repository,
        title: next.title,
        summary: `${next.key} is now ready to merge`,
        tone: 'ok',
        detectedAt,
        notifiable: relevant,
      });
    }

    if (prev.ci.state !== 'passing' && next.ci.state === 'passing' && prev.ci.state !== 'none') {
      events.push({
        id: `${detectedAt}:${next.key}:ci-green`,
        kind: 'ci-green',
        prKey: next.key,
        repository: next.repository,
        title: next.title,
        summary: `CI passed on ${next.key}`,
        tone: 'ok',
        detectedAt,
        notifiable: relevant && !nowReady,
      });
    } else if (prev.ci.state !== 'failing' && next.ci.state === 'failing') {
      events.push({
        id: `${detectedAt}:${next.key}:ci-red`,
        kind: 'ci-red',
        prKey: next.key,
        repository: next.repository,
        title: next.title,
        summary: `CI failed on ${next.key}`,
        tone: 'red',
        detectedAt,
        notifiable: relevant,
      });
    }

    if (prev.review.decision !== 'approved' && next.review.decision === 'approved') {
      events.push({
        id: `${detectedAt}:${next.key}:approved`,
        kind: 'approved',
        prKey: next.key,
        repository: next.repository,
        title: next.title,
        summary: `${next.key} was approved`,
        tone: 'ok',
        detectedAt,
        notifiable: relevant && !nowReady,
      });
    } else if (
      prev.review.decision !== 'changes-requested' &&
      next.review.decision === 'changes-requested'
    ) {
      events.push({
        id: `${detectedAt}:${next.key}:changes-requested`,
        kind: 'changes-requested',
        prKey: next.key,
        repository: next.repository,
        title: next.title,
        summary: `Changes requested on ${next.key}`,
        tone: 'amber',
        detectedAt,
        notifiable: relevant,
      });
    }

    if (prev.merge.state !== 'conflicting' && next.merge.state === 'conflicting') {
      events.push({
        id: `${detectedAt}:${next.key}:conflicted`,
        kind: 'conflicted',
        prKey: next.key,
        repository: next.repository,
        title: next.title,
        summary: `Merge conflict on ${next.key}`,
        tone: 'red',
        detectedAt,
        notifiable: relevant,
      });
    }

    if (!prev.sources.includes('review-requested') && next.sources.includes('review-requested')) {
      events.push({
        id: `${detectedAt}:${next.key}:review-requested`,
        kind: 'review-requested',
        prKey: next.key,
        repository: next.repository,
        title: next.title,
        summary: `Review requested on ${next.key}`,
        tone: 'blue',
        detectedAt,
        notifiable: true,
      });
    }
  }

  for (const prev of previousPulls) {
    if (!nextByKey.has(prev.key) && isViewerRelevant(prev)) {
      events.push({
        id: `${detectedAt}:${prev.key}:closed`,
        kind: 'closed',
        prKey: prev.key,
        repository: prev.repository,
        title: prev.title,
        summary: `${prev.key} merged or closed`,
        tone: 'muted',
        detectedAt,
        notifiable: false,
      });
    }
  }

  return events;
}

export function mergeRecentChanges(
  existing: readonly SnapshotChangeEvent[],
  incoming: readonly SnapshotChangeEvent[],
  maxItems: number = MAX_RECENT_CHANGES,
): SnapshotChangeEvent[] {
  if (incoming.length === 0) {
    return [...existing];
  }
  const seen = new Set<string>();
  const combined: SnapshotChangeEvent[] = [];
  for (const item of [...incoming, ...existing]) {
    if (seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    combined.push(item);
    if (combined.length >= maxItems) {
      break;
    }
  }
  return combined;
}
