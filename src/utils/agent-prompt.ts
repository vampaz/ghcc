import type { PrView } from '@/types/pr';

export function buildAgentPrompt(pr: PrView): string {
  const lines: string[] = [
    `Investigate pull request ${pr.key}: ${pr.title}`,
    '',
    `Repository: ${pr.repository}`,
    `Branches: ${pr.headRefName} -> ${pr.baseRefName}`,
    `URL: ${pr.url}`,
    `Status: ${pr.blockerSummary}`,
    `Merge state: ${pr.merge.state}`,
    `CI state: ${pr.ci.state}`,
  ];

  if (pr.ci.failing.length > 0) {
    lines.push(`Failing checks: ${pr.ci.failing.map((check) => check.name).join(', ')}`);
  }
  if ((pr.unresolvedThreadCount ?? 0) > 0) {
    lines.push(`Unresolved review threads: ${pr.unresolvedThreadCount}`);
  }
  if (pr.mission) {
    lines.push(`Mission: ${pr.mission.label} (${pr.mission.peerCount + 1} related PRs)`);
  }
  if (pr.overlaps && pr.overlaps.length > 0) {
    lines.push(
      `File overlaps: ${pr.overlaps
        .map((overlap) => `#${overlap.number} shares ${overlap.sharedCount} file(s)`)
        .join('; ')}`,
    );
  }

  lines.push(
    '',
    'Task: investigate the failing checks and merge blockers. Find the root cause, propose a minimal fix, and list the commands you ran. Do not push, comment, or change GitHub state without explicit confirmation.',
  );
  return lines.join('\n');
}
