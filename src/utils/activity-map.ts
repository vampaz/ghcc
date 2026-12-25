import { extractTicketKeys, matchesDependencyLabel } from '@/server/derive/missions';
import type { PrView } from '@/types/pr';

export function groupActivityPulls(pulls: PrView[]) {
  const repos = new Map<string, PrView[]>();
  for (const pr of pulls) {
    const group = repos.get(pr.repository) ?? [];
    group.push(pr);
    repos.set(pr.repository, group);
  }

  return Array.from(repos, ([repository, pulls]) => ({
    repository,
    bases: Array.from(new Set(pulls.map((pr) => pr.baseRefName))),
    pulls,
  }));
}

interface ActivityLink {
  target: PrView;
  label: string;
}

export function activityLinks(pulls: PrView[]) {
  const byKey = new Map(pulls.map((pr) => [pr.key, pr]));
  const links = new Map<string, Map<string, ActivityLink>>();
  const tickets = new Map<string, PrView[]>();

  function connect(pr: PrView, key: string, label: string, inverse: string) {
    const target = byKey.get(key);
    if (!target || target.repository === pr.repository) return;
    if (links.get(pr.key)?.has(key)) return;
    const forward = links.get(pr.key) ?? new Map<string, ActivityLink>();
    const reverse = links.get(key) ?? new Map<string, ActivityLink>();
    forward.set(key, { target, label });
    reverse.set(pr.key, { target: pr, label: inverse });
    links.set(pr.key, forward);
    links.set(key, reverse);
  }

  // A directed dependency takes precedence over a mention or a shared ticket.
  for (const pr of pulls) {
    for (const key of pr.mission?.blockedByKeys ?? []) {
      connect(pr, key, 'Depends on', 'Blocks');
    }
    for (const ref of pr.references ?? []) {
      if (ref.relation === 'depends-on') connect(pr, ref.key, 'Depends on', 'Blocks');
      if (ref.relation === 'blocks') connect(pr, ref.key, 'Blocks', 'Depends on');
    }
  }
  for (const pr of pulls) {
    for (const ref of pr.references ?? []) {
      const peer = byKey.get(ref.key);
      if (ref.relation !== 'linked' || !peer) continue;
      if (pr.labels.some((label) => matchesDependencyLabel(pr, peer, label.name))) {
        connect(pr, peer.key, 'Depends on', 'Blocks');
      } else if (peer.labels.some((label) => matchesDependencyLabel(peer, pr, label.name))) {
        connect(peer, pr.key, 'Depends on', 'Blocks');
      } else {
        connect(pr, peer.key, 'Linked to', 'Linked to');
      }
    }
  }
  for (const pr of pulls) {
    for (const ticket of extractTicketKeys(pr.title, pr.headRefName)) {
      const peers = tickets.get(ticket) ?? [];
      for (const peer of peers) {
        connect(pr, peer.key, 'Shared ' + ticket, 'Shared ' + ticket);
      }
      peers.push(pr);
      tickets.set(ticket, peers);
    }
  }
  return links;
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
