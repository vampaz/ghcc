import type { PrView } from '@/types/pr';

/**
 * True when a waiting PR's remaining gate is its own CI run.
 * A PR still needing review, or needing a rebase, stays in the broader wait.
 */
export function isWaitingOnCi(pr: PrView): boolean {
  return (
    pr.bucket === 'waiting' &&
    pr.ci.state === 'pending' &&
    pr.merge.state !== 'behind' &&
    pr.review.decision !== 'required'
  );
}
