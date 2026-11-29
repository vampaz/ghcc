import type { RepoShipRadar, ShipRadarPull } from '@/types/pr';

export interface RawShipRadarRelease {
  tagName: string;
  name: string | null;
  publishedAt: string | null;
  createdAt: string | null;
  url: string | null;
}

export interface RawShipRadarTag {
  name: string;
  committedDate: string | null;
}

export interface RawShipRadarPull {
  number: number;
  title: string;
  url: string;
  mergedAt: string | null;
  baseRefName: string;
  author: string;
  labels: Array<{ name: string; color: string }>;
}

export interface RawRepoShipRadar {
  repository: string;
  defaultBranch: string;
  latestRelease: RawShipRadarRelease | null;
  latestTag: RawShipRadarTag | null;
  mergedPulls: RawShipRadarPull[];
}

const RISK_LABEL_RE =
  /migration|migrate|breaking|security|hotfix|schema|rollback|deploy|urgent|critical/i;

const RECENT_MERGED_WINDOW_MS = 14 * 24 * 60 * 60_000;

function pickLatestShip(raw: RawRepoShipRadar): RepoShipRadar['latestShip'] {
  const relDate = raw.latestRelease?.publishedAt ?? raw.latestRelease?.createdAt ?? null;
  const relMs = relDate ? Date.parse(relDate) : Number.NaN;
  const tagDate = raw.latestTag?.committedDate ?? null;
  const tagMs = tagDate ? Date.parse(tagDate) : Number.NaN;

  const hasRel = Boolean(raw.latestRelease && Number.isFinite(relMs));
  const hasTag = Boolean(raw.latestTag && Number.isFinite(tagMs));

  if (hasRel && (!hasTag || relMs >= tagMs)) {
    return {
      kind: 'release',
      name: raw.latestRelease!.tagName || raw.latestRelease!.name || 'release',
      shippedAt: relDate!,
      url: raw.latestRelease!.url ?? null,
    };
  }
  if (hasTag) {
    return {
      kind: 'tag',
      name: raw.latestTag!.name,
      shippedAt: tagDate!,
      url: null,
    };
  }
  return null;
}

export function deriveRepoShipRadar(
  raw: RawRepoShipRadar,
  nowMs: number = Date.now(),
): RepoShipRadar {
  const latestShip = pickLatestShip(raw);
  const cutoffMs = latestShip ? Date.parse(latestShip.shippedAt) : nowMs - RECENT_MERGED_WINDOW_MS;
  const mode: RepoShipRadar['mode'] = latestShip ? 'since-release' : 'recent-merged';

  const unshippedPulls: ShipRadarPull[] = [];

  for (const pr of raw.mergedPulls) {
    if (!pr.mergedAt || pr.baseRefName !== raw.defaultBranch) {
      continue;
    }
    const mergedMs = Date.parse(pr.mergedAt);
    if (!Number.isFinite(mergedMs) || mergedMs <= cutoffMs) {
      continue;
    }
    const riskLabels = pr.labels.map((l) => l.name).filter((name) => RISK_LABEL_RE.test(name));
    unshippedPulls.push({
      number: pr.number,
      title: pr.title,
      url: pr.url,
      author: pr.author,
      mergedAt: pr.mergedAt,
      labels: pr.labels,
      riskLabels,
    });
  }

  unshippedPulls.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));

  return {
    repository: raw.repository,
    defaultBranch: raw.defaultBranch,
    latestShip,
    unshippedPulls,
    unshippedCount: unshippedPulls.length,
    riskCount: unshippedPulls.filter((p) => p.riskLabels.length > 0).length,
    mode,
  };
}

export function sortShipRadarRepos(repos: readonly RepoShipRadar[]): RepoShipRadar[] {
  return [...repos].sort((a, b) => {
    if (b.riskCount !== a.riskCount) {
      return b.riskCount - a.riskCount;
    }
    const aActiveRelease = a.mode === 'since-release' && a.unshippedCount > 0 ? 1 : 0;
    const bActiveRelease = b.mode === 'since-release' && b.unshippedCount > 0 ? 1 : 0;
    if (bActiveRelease !== aActiveRelease) {
      return bActiveRelease - aActiveRelease;
    }
    if (b.unshippedCount !== a.unshippedCount) {
      return b.unshippedCount - a.unshippedCount;
    }
    return a.repository.localeCompare(b.repository);
  });
}
