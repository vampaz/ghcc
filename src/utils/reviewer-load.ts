import type { PrView } from '@/types/pr';

export type ReviewerLoadLevel = 'light' | 'moderate' | 'heavy';

export interface ReviewerLoadEntry {
  login: string;
  isTeam: boolean;
  pendingCount: number;
  oldestIdleDays: number;
  prKeys: string[];
  loadLevel: ReviewerLoadLevel;
}

export function classifyReviewerLoad(pendingCount: number): ReviewerLoadLevel {
  if (pendingCount >= 5) {
    return 'heavy';
  }
  if (pendingCount >= 2) {
    return 'moderate';
  }
  return 'light';
}

/**
 * Computes pending review load across all open non-draft PRs so users can spot
 * review bottlenecks and pick the lightest-loaded reviewers when requesting reviews.
 */
export function deriveReviewerLoad(pullRequests: readonly PrView[]): {
  entries: ReviewerLoadEntry[];
  loadByLogin: Record<string, number>;
} {
  const acc = new Map<
    string,
    { login: string; isTeam: boolean; prKeys: Set<string>; oldestIdleDays: number }
  >();

  for (const pr of pullRequests) {
    if (pr.isDraft) {
      continue;
    }
    for (const rawReviewer of pr.review.pending) {
      const trimmed = rawReviewer.trim();
      if (!trimmed) {
        continue;
      }
      const isTeam = trimmed.startsWith('@');
      const key = trimmed.toLowerCase();
      const existing = acc.get(key);
      if (existing) {
        existing.prKeys.add(pr.key);
        existing.oldestIdleDays = Math.max(existing.oldestIdleDays, pr.idleDays);
      } else {
        acc.set(key, {
          login: trimmed,
          isTeam,
          prKeys: new Set([pr.key]),
          oldestIdleDays: pr.idleDays,
        });
      }
    }
  }

  const entries: ReviewerLoadEntry[] = [];
  const loadByLogin: Record<string, number> = {};

  for (const item of acc.values()) {
    const pendingCount = item.prKeys.size;
    const normalizedKey = item.isTeam
      ? item.login.slice(1).toLowerCase()
      : item.login.toLowerCase();
    loadByLogin[normalizedKey] = pendingCount;
    loadByLogin[item.login.toLowerCase()] = pendingCount;

    entries.push({
      login: item.login,
      isTeam: item.isTeam,
      pendingCount,
      oldestIdleDays: item.oldestIdleDays,
      prKeys: Array.from(item.prKeys).sort(),
      loadLevel: classifyReviewerLoad(pendingCount),
    });
  }

  entries.sort((a, b) => {
    if (b.pendingCount !== a.pendingCount) {
      return b.pendingCount - a.pendingCount;
    }
    if (b.oldestIdleDays !== a.oldestIdleDays) {
      return b.oldestIdleDays - a.oldestIdleDays;
    }
    return a.login.localeCompare(b.login);
  });

  return { entries, loadByLogin };
}
