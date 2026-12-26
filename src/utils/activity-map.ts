import { matchesRepoSelection, type RepoSelection } from '@/composables/use-url-state';
import { extractTicketKeys, matchesDependencyLabel } from '@/server/derive/missions';
import type { PrView } from '@/types/pr';

export function groupActivityPulls(pulls: PrView[], selection: RepoSelection) {
  const repos = new Map<string, PrView[]>();
  for (const pr of pulls) {
    const group = repos.get(pr.repository) ?? [];
    group.push(pr);
    repos.set(pr.repository, group);
  }

  return Array.from(repos, ([repository, pulls]) => ({
    repository,
    linked: !matchesRepoSelection(selection, repository),
    bases: Array.from(new Set(pulls.map((pr) => pr.baseRefName))),
    pulls: pulls.toSorted((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
  }));
}

interface ActivityLink {
  target: PrView;
  label: string;
  track?: number;
}

export function activityLinks(
  selected: PrView[],
  dependenciesOnly = false,
  external: PrView[] = [],
) {
  const pulls = [...selected, ...external];
  const outside = new Set(external.map((pr) => pr.key));
  const byKey = new Map(pulls.map((pr) => [pr.key, pr]));
  const links = new Map<string, Map<string, ActivityLink>>();
  const dependencies: { from: string; to: string }[] = [];
  const tickets = new Map<string, PrView[]>();

  function connect(from: string, to: string, label?: string) {
    const source = byKey.get(from);
    const target = byKey.get(to);
    if (!source || !target || target.repository === source.repository) return;
    // A dependency can bring in one outside PR, but never expand through it.
    if (outside.has(from) && outside.has(to)) return;
    if (label && (outside.has(from) || outside.has(to))) return;
    if (links.get(from)?.has(to)) return;
    const forward = links.get(from) ?? new Map<string, ActivityLink>();
    const reverse = links.get(to) ?? new Map<string, ActivityLink>();
    const track = label ? undefined : dependencies.length;
    if (!label) dependencies.push({ from, to });
    forward.set(to, { target, label: label ?? 'Depends on', track });
    reverse.set(from, { target: source, label: label ?? 'Blocks', track });
    links.set(from, forward);
    links.set(to, reverse);
  }

  // A directed dependency takes precedence over a mention or a shared ticket.
  for (const pr of pulls) {
    for (const key of pr.mission?.blockedByKeys ?? []) {
      connect(pr.key, key);
    }
    for (const ref of pr.references ?? []) {
      if (ref.relation === 'depends-on') connect(pr.key, ref.key);
      if (ref.relation === 'blocks') connect(ref.key, pr.key);
    }
  }
  for (const pr of pulls) {
    for (const ref of pr.references ?? []) {
      const peer = byKey.get(ref.key);
      if (ref.relation !== 'linked' || !peer) continue;
      if (pr.labels.some((label) => matchesDependencyLabel(pr, peer, label.name))) {
        connect(pr.key, peer.key);
      } else if (peer.labels.some((label) => matchesDependencyLabel(peer, pr, label.name))) {
        connect(peer.key, pr.key);
      } else if (!dependenciesOnly) {
        connect(pr.key, peer.key, 'Linked to');
      }
    }
  }
  if (dependenciesOnly) return { links, dependencies };

  for (const pr of selected) {
    for (const ticket of extractTicketKeys(pr.title, pr.headRefName)) {
      const peers = tickets.get(ticket) ?? [];
      for (const peer of peers) {
        connect(pr.key, peer.key, 'Shared ' + ticket);
      }
      peers.push(pr);
      tickets.set(ticket, peers);
    }
  }
  return { links, dependencies };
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
