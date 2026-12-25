import type { PrView } from '@/types/pr';

const lanesPerMap = 5;

export function groupActivityPulls(pulls: PrView[]) {
  const targets = new Map<string, PrView[]>();
  for (const pr of pulls) {
    const key = `${pr.repository}:${pr.baseRefName}`;
    const group = targets.get(key) ?? [];
    group.push(pr);
    targets.set(key, group);
  }

  return Array.from(targets, ([target, group]) => {
    const maps = [];
    for (let start = 0; start < group.length; start += lanesPerMap) {
      maps.push({
        key: `${target}:${start}`,
        repository: group[start]!.repository,
        base: group[start]!.baseRefName,
        start,
        total: group.length,
        pulls: group.slice(start, start + lanesPerMap),
      });
    }
    return maps;
  }).flat();
}

const reviewLabels = {
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Requested changes',
  COMMENTED: 'Commented',
};

export function branchEvents(pulls: PrView[]) {
  return pulls
    .flatMap((pr, lane) => {
      const events = [
        {
          pr,
          lane,
          action: 'Opened',
          title: pr.title,
          at: pr.createdAt,
          actor: pr.author,
          avatar: pr.authorAvatarUrl,
        },
      ];
      const commit = pr.latestCommit;
      if (commit) {
        events.push({
          pr,
          lane,
          action: 'Committed',
          title: commit.headline,
          at: pr.lastCommittedAt,
          actor: commit.author ?? '',
          avatar: commit.avatarUrl,
        });
      }
      const review = pr.latestReview;
      if (review) {
        events.push({
          pr,
          lane,
          action: reviewLabels[review.state],
          title: pr.title,
          at: review.submittedAt,
          actor: review.author,
          avatar: review.avatarUrl,
        });
      }
      return events;
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
