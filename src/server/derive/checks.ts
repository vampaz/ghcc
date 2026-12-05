import type {
  RawCheckRunNode,
  RawStatusCheckContext,
  RawStatusCheckRollup,
} from '@/server/derive/types';
import type { CiFailingCheck, PrCiInfo } from '@/types/pr';

export const CONTEXT_CAP = 100;

export type NormalizedContextOutcome = 'passing' | 'failing' | 'pending';

const FAILING_CONCLUSIONS = new Set([
  'FAILURE',
  'TIMED_OUT',
  'ACTION_REQUIRED',
  'STARTUP_FAILURE',
  'CANCELLED',
]);

export interface WorkflowRunRankInput {
  isActive: boolean;
  isCancelled: boolean;
  updatedMs: number;
  createdMs: number;
  runNumber: number;
  runId: number;
}

function workflowRunTier(run: Pick<WorkflowRunRankInput, 'isActive' | 'isCancelled'>): number {
  if (run.isActive) {
    return 2;
  }
  return run.isCancelled ? 0 : 1;
}

/**
 * Compares two runs of the same GitHub Actions workflow on the same commit.
 * Returns > 0 when `a` should supersede `b`:
 *   1. Active (in-progress/queued) runs beat completed runs.
 *   2. Definitive completed runs beat cancelled runs.
 *   3. Within the same tier, most recently updated/created/numbered run wins.
 */
export function compareWorkflowRunRank(a: WorkflowRunRankInput, b: WorkflowRunRankInput): number {
  const tierDiff = workflowRunTier(a) - workflowRunTier(b);
  if (tierDiff !== 0) {
    return tierDiff;
  }
  if (a.updatedMs !== b.updatedMs) {
    return a.updatedMs - b.updatedMs;
  }
  if (a.createdMs !== b.createdMs) {
    return a.createdMs - b.createdMs;
  }
  if (a.runNumber !== b.runNumber) {
    return a.runNumber - b.runNumber;
  }
  return a.runId - b.runId;
}

function parseIsoMs(value: unknown): number {
  if (typeof value !== 'string' || !value) {
    return 0;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function parsePositiveInt(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function extractWorkflowRunIdentity(
  node: RawCheckRunNode,
): { workflowKey: string; runKey: string; runId: number } | null {
  const suite = node.checkSuite;
  const workflowRun = suite?.workflowRun;
  if (!workflowRun) {
    return null;
  }

  const workflowDbId = parsePositiveInt(workflowRun.workflow?.databaseId);
  const workflowNodeId =
    typeof workflowRun.workflow?.id === 'string' ? workflowRun.workflow.id.trim() : '';
  const workflowKey =
    workflowDbId > 0 ? `wf:${workflowDbId}` : workflowNodeId ? `wf-id:${workflowNodeId}` : '';
  if (!workflowKey) {
    return null;
  }

  const runDbId = parsePositiveInt(workflowRun.databaseId);
  const suiteDbId = parsePositiveInt(suite?.databaseId);
  if (runDbId > 0) {
    return { workflowKey, runKey: `run:${runDbId}`, runId: runDbId };
  }
  if (suiteDbId > 0) {
    return { workflowKey, runKey: `suite:${suiteDbId}`, runId: suiteDbId };
  }
  return null;
}

interface AggregatedWorkflowRun {
  runKey: string;
  runId: number;
  runNumber: number;
  createdMs: number;
  updatedMs: number;
  fallbackActivityMs: number;
  suiteStatus: string | null;
  suiteConclusion: string | null;
  hasNonCompletedNode: boolean;
  allNodesCancelled: boolean;
}

/**
 * Filters a commit's statusCheckRollup contexts so that each GitHub Actions workflow
 * contributes only the CheckRuns from its current (active or latest non-superseded) run.
 * External CheckRuns (without workflow metadata) and StatusContexts are preserved as-is.
 */
export function filterCurrentWorkflowRunContexts<T extends RawStatusCheckContext>(
  nodes: readonly T[],
): T[] {
  const runsByWorkflow = new Map<string, Map<string, AggregatedWorkflowRun>>();
  const nodeIdentities = new Map<number, { workflowKey: string; runKey: string }>();

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    if (node.__typename !== 'CheckRun') {
      continue;
    }
    const identity = extractWorkflowRunIdentity(node);
    if (!identity) {
      continue;
    }
    nodeIdentities.set(i, { workflowKey: identity.workflowKey, runKey: identity.runKey });

    let runsForWorkflow = runsByWorkflow.get(identity.workflowKey);
    if (!runsForWorkflow) {
      runsForWorkflow = new Map();
      runsByWorkflow.set(identity.workflowKey, runsForWorkflow);
    }

    const suite = node.checkSuite;
    const workflowRun = suite?.workflowRun;
    const nodeStatus = typeof node.status === 'string' ? node.status.toUpperCase() : '';
    const nodeConclusion =
      typeof node.conclusion === 'string' ? node.conclusion.toUpperCase() : null;
    const suiteStatus = typeof suite?.status === 'string' ? suite.status.toUpperCase() : null;
    const suiteConclusion =
      typeof suite?.conclusion === 'string' ? suite.conclusion.toUpperCase() : null;
    const createdMs = parseIsoMs(workflowRun?.createdAt);
    const updatedMs = parseIsoMs(workflowRun?.updatedAt);
    const nodeActivityMs = Math.max(parseIsoMs(node.completedAt), parseIsoMs(node.startedAt));
    const runNumber = parsePositiveInt(workflowRun?.runNumber);
    const isNodeCancelled = nodeStatus === 'COMPLETED' && nodeConclusion === 'CANCELLED';

    const existing = runsForWorkflow.get(identity.runKey);
    if (!existing) {
      runsForWorkflow.set(identity.runKey, {
        runKey: identity.runKey,
        runId: identity.runId,
        runNumber,
        createdMs,
        updatedMs,
        fallbackActivityMs: nodeActivityMs,
        suiteStatus,
        suiteConclusion,
        hasNonCompletedNode: nodeStatus !== 'COMPLETED',
        allNodesCancelled: isNodeCancelled,
      });
    } else {
      existing.runNumber = Math.max(existing.runNumber, runNumber);
      existing.createdMs = Math.max(existing.createdMs, createdMs);
      existing.updatedMs = Math.max(existing.updatedMs, updatedMs);
      existing.fallbackActivityMs = Math.max(existing.fallbackActivityMs, nodeActivityMs);
      if (!existing.suiteStatus && suiteStatus) {
        existing.suiteStatus = suiteStatus;
      }
      if (!existing.suiteConclusion && suiteConclusion) {
        existing.suiteConclusion = suiteConclusion;
      }
      if (nodeStatus !== 'COMPLETED') {
        existing.hasNonCompletedNode = true;
      }
      if (!isNodeCancelled) {
        existing.allNodesCancelled = false;
      }
    }
  }

  if (runsByWorkflow.size === 0) {
    return [...nodes];
  }

  const winningRunByWorkflow = new Map<string, string>();
  for (const [workflowKey, runsMap] of runsByWorkflow.entries()) {
    let bestKey: string | null = null;
    let bestRank: WorkflowRunRankInput | null = null;

    for (const run of runsMap.values()) {
      const isActive =
        (run.suiteStatus !== null && run.suiteStatus !== 'COMPLETED') || run.hasNonCompletedNode;
      const isCancelled =
        !isActive &&
        (run.suiteConclusion === 'CANCELLED' ||
          (run.suiteConclusion === null && run.allNodesCancelled));
      const rank: WorkflowRunRankInput = {
        isActive,
        isCancelled,
        updatedMs:
          run.updatedMs > 0
            ? run.updatedMs
            : run.fallbackActivityMs > 0
              ? run.fallbackActivityMs
              : run.createdMs,
        createdMs: run.createdMs,
        runNumber: run.runNumber,
        runId: run.runId,
      };
      if (!bestRank || compareWorkflowRunRank(rank, bestRank) > 0) {
        bestKey = run.runKey;
        bestRank = rank;
      }
    }

    if (bestKey) {
      winningRunByWorkflow.set(workflowKey, bestKey);
    }
  }

  const filtered: T[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const identity = nodeIdentities.get(i);
    if (!identity || winningRunByWorkflow.get(identity.workflowKey) === identity.runKey) {
      filtered.push(nodes[i]!);
    }
  }
  return filtered;
}

export function classifyStatusContext(
  node: RawStatusCheckContext,
  fallbackUrl: string,
): { outcome: NormalizedContextOutcome; name: string; url: string } {
  if (node.__typename === 'CheckRun') {
    const url = node.detailsUrl ?? fallbackUrl;
    if (node.status !== 'COMPLETED') {
      return { outcome: 'pending', name: node.name, url };
    }
    if (node.conclusion && FAILING_CONCLUSIONS.has(node.conclusion)) {
      return { outcome: 'failing', name: node.name, url };
    }
    return { outcome: 'passing', name: node.name, url };
  }

  const url = node.targetUrl ?? fallbackUrl;
  if (node.state === 'SUCCESS') {
    return { outcome: 'passing', name: node.context, url };
  }
  if (node.state === 'FAILURE' || node.state === 'ERROR') {
    return { outcome: 'failing', name: node.context, url };
  }
  return { outcome: 'pending', name: node.context, url };
}

export interface ExtractedCheckOutcome {
  name: string;
  outcome: NormalizedContextOutcome;
}

const OUTCOME_PRECEDENCE: Record<NormalizedContextOutcome, number> = {
  passing: 0,
  pending: 1,
  failing: 2,
};

export function extractCheckOutcomes(
  rollup: RawStatusCheckRollup | null,
  fallbackUrl: string,
): ExtractedCheckOutcome[] {
  if (!rollup) {
    return [];
  }
  const rawNodes = rollup.contexts.nodes.filter((n): n is RawStatusCheckContext => n !== null);
  const currentNodes = filterCurrentWorkflowRunContexts(rawNodes.slice(0, CONTEXT_CAP));
  const byName = new Map<string, NormalizedContextOutcome>();
  for (const node of currentNodes) {
    const classified = classifyStatusContext(node, fallbackUrl);
    const name = classified.name.trim();
    if (!name) {
      continue;
    }
    const existing = byName.get(name);
    if (!existing || OUTCOME_PRECEDENCE[classified.outcome] > OUTCOME_PRECEDENCE[existing]) {
      byName.set(name, classified.outcome);
    }
  }
  return Array.from(byName.entries()).map(([name, outcome]) => ({ name, outcome }));
}

export function deriveCiInfo(rollup: RawStatusCheckRollup | null, fallbackUrl: string): PrCiInfo {
  if (!rollup) {
    return {
      state: 'none',
      passing: 0,
      failing: [],
      pending: 0,
      hiddenCount: 0,
    };
  }

  const rawNodes = rollup.contexts.nodes.filter((n): n is RawStatusCheckContext => n !== null);
  const fetchedNodes = rawNodes.slice(0, CONTEXT_CAP);
  const totalCount = Math.max(rollup.contexts.totalCount, rawNodes.length);
  const hiddenCount = Math.max(0, totalCount - fetchedNodes.length);

  if (totalCount === 0 && fetchedNodes.length === 0) {
    return {
      state: 'none',
      passing: 0,
      failing: [],
      pending: 0,
      hiddenCount: 0,
    };
  }

  const currentNodes = filterCurrentWorkflowRunContexts(fetchedNodes);

  let passing = 0;
  let pending = 0;
  const failing: CiFailingCheck[] = [];

  for (const node of currentNodes) {
    const classified = classifyStatusContext(node, fallbackUrl);
    if (classified.outcome === 'passing') {
      passing++;
    } else if (classified.outcome === 'failing') {
      failing.push({ name: classified.name, url: classified.url });
    } else {
      pending++;
    }
  }

  // Only consult GitHub's aggregate statusCheckRollup.state when contexts were
  // truncated past the fetch cap; otherwise compute strictly from current-run checks
  // so cancelled or superseded workflow runs cannot falsely force state='failing'.
  const rollupState = rollup.state.toUpperCase();
  const hasTruncated = hiddenCount > 0;
  let state: PrCiInfo['state'];
  if (
    failing.length > 0 ||
    (hasTruncated && (rollupState === 'FAILURE' || rollupState === 'ERROR'))
  ) {
    state = 'failing';
  } else if (
    pending > 0 ||
    (hasTruncated && (rollupState === 'PENDING' || rollupState === 'EXPECTED'))
  ) {
    state = 'pending';
  } else if (passing > 0 || (hasTruncated && rollupState === 'SUCCESS')) {
    state = 'passing';
  } else {
    state = 'none';
  }

  return {
    state,
    passing,
    failing,
    pending,
    hiddenCount,
  };
}
