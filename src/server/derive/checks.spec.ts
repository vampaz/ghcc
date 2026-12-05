import { describe, expect, it } from 'vitest';
import {
  CONTEXT_CAP,
  classifyStatusContext,
  compareWorkflowRunRank,
  deriveCiInfo,
  extractCheckOutcomes,
  filterCurrentWorkflowRunContexts,
} from '@/server/derive/checks';
import type { WorkflowRunRankInput } from '@/server/derive/checks';
import {
  fixtureNoCiRollup,
  fixtureTruncatedFailingCi,
} from '@/server/derive/__fixtures__/pull-requests';
import type { RawCheckRunNode, RawStatusCheckContext } from '@/server/derive/types';

describe('derive/checks', () => {
  it.each<{
    label: string;
    node: RawStatusCheckContext;
    expected: 'passing' | 'failing' | 'pending';
  }>([
    {
      label: 'CheckRun IN_PROGRESS -> pending',
      node: {
        __typename: 'CheckRun',
        name: 'build',
        status: 'IN_PROGRESS',
        conclusion: null,
        detailsUrl: null,
        startedAt: null,
        completedAt: null,
      },
      expected: 'pending',
    },
    {
      label: 'CheckRun QUEUED -> pending',
      node: {
        __typename: 'CheckRun',
        name: 'lint',
        status: 'QUEUED',
        conclusion: null,
        detailsUrl: null,
        startedAt: null,
        completedAt: null,
      },
      expected: 'pending',
    },
    ...(['FAILURE', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'CANCELLED'] as const).map(
      (conclusion) => ({
        label: `CheckRun COMPLETED/${conclusion} -> failing`,
        node: {
          __typename: 'CheckRun' as const,
          name: `job-${conclusion}`,
          status: 'COMPLETED',
          conclusion,
          detailsUrl: 'https://example.com/job',
          startedAt: null,
          completedAt: null,
        },
        expected: 'failing' as const,
      }),
    ),
    ...(['SUCCESS', 'NEUTRAL', 'SKIPPED', 'STALE'] as const).map((conclusion) => ({
      label: `CheckRun COMPLETED/${conclusion} -> passing`,
      node: {
        __typename: 'CheckRun' as const,
        name: `job-${conclusion}`,
        status: 'COMPLETED',
        conclusion,
        detailsUrl: 'https://example.com/job',
        startedAt: null,
        completedAt: null,
      },
      expected: 'passing' as const,
    })),
    {
      label: 'StatusContext SUCCESS -> passing',
      node: {
        __typename: 'StatusContext',
        context: 'ci/circle',
        state: 'SUCCESS',
        targetUrl: null,
        description: null,
      },
      expected: 'passing',
    },
    {
      label: 'StatusContext FAILURE -> failing',
      node: {
        __typename: 'StatusContext',
        context: 'ci/circle',
        state: 'FAILURE',
        targetUrl: 'https://circle.example/1',
        description: 'failed',
      },
      expected: 'failing',
    },
    {
      label: 'StatusContext ERROR -> failing',
      node: {
        __typename: 'StatusContext',
        context: 'ci/circle',
        state: 'ERROR',
        targetUrl: null,
        description: null,
      },
      expected: 'failing',
    },
    {
      label: 'StatusContext PENDING -> pending',
      node: {
        __typename: 'StatusContext',
        context: 'ci/circle',
        state: 'PENDING',
        targetUrl: null,
        description: null,
      },
      expected: 'pending',
    },
  ])('maps $label', ({ node, expected }) => {
    expect(classifyStatusContext(node, 'https://github.com/acme/repo/pull/1').outcome).toBe(
      expected,
    );
  });

  it('handles null statusCheckRollup as state=none', () => {
    const rollup = fixtureNoCiRollup.commits.nodes[0]!.commit.statusCheckRollup;
    expect(deriveCiInfo(rollup, fixtureNoCiRollup.url)).toEqual({
      state: 'none',
      passing: 0,
      failing: [],
      pending: 0,
      hiddenCount: 0,
    });
  });

  it('keeps state=failing when rollup is FAILURE beyond the context cap', () => {
    const rollup = fixtureTruncatedFailingCi.commits.nodes[0]!.commit.statusCheckRollup;
    const ci = deriveCiInfo(rollup, fixtureTruncatedFailingCi.url);
    expect(ci.state).toBe('failing');
    expect(ci.passing).toBe(30);
    expect(ci.failing).toEqual([]);
    expect(ci.hiddenCount).toBe(5);
  });

  describe('context cap truncation', () => {
    function makePassingContexts(count: number): RawStatusCheckContext[] {
      return Array.from({ length: count }, (_, idx) => ({
        __typename: 'StatusContext' as const,
        context: `ci/context-${idx + 1}`,
        state: 'SUCCESS',
        targetUrl: null,
        description: null,
      }));
    }

    const url = 'https://github.com/acme/repo/pull/5';

    it('truncates more than CONTEXT_CAP contexts and reports hiddenCount', () => {
      const nodes = makePassingContexts(CONTEXT_CAP + 5);
      const ci = deriveCiInfo(
        { state: 'SUCCESS', contexts: { totalCount: CONTEXT_CAP + 25, nodes } },
        url,
      );

      expect(ci).toEqual({
        state: 'passing',
        passing: CONTEXT_CAP,
        failing: [],
        pending: 0,
        hiddenCount: 25,
      });
    });

    it.each([
      { rollupState: 'FAILURE', expected: 'failing' as const },
      { rollupState: 'ERROR', expected: 'failing' as const },
      { rollupState: 'PENDING', expected: 'pending' as const },
      { rollupState: 'EXPECTED', expected: 'pending' as const },
      { rollupState: 'SUCCESS', expected: 'passing' as const },
    ])(
      'consults rollup.state=$rollupState only when contexts are truncated',
      ({ rollupState, expected }) => {
        const nodes = makePassingContexts(CONTEXT_CAP + 1);
        const truncated = deriveCiInfo(
          { state: rollupState, contexts: { totalCount: nodes.length, nodes } },
          url,
        );
        expect(truncated.state).toBe(expected);
        expect(truncated.hiddenCount).toBe(1);

        const completeNodes = nodes.slice(0, CONTEXT_CAP);
        const complete = deriveCiInfo(
          {
            state: rollupState,
            contexts: { totalCount: completeNodes.length, nodes: completeNodes },
          },
          url,
        );
        expect(complete.state).toBe('passing');
        expect(complete.hiddenCount).toBe(0);
      },
    );
  });

  describe('current workflow run selection', () => {
    function makeWorkflowCheckRun(
      overrides: Partial<RawCheckRunNode> & {
        name: string;
        workflowId: number;
        runId: number;
        runNumber?: number;
        suiteStatus?: string;
        suiteConclusion?: string | null;
        runCreatedAt?: string;
        runUpdatedAt?: string;
      },
    ): RawCheckRunNode {
      return {
        __typename: 'CheckRun',
        name: overrides.name,
        status: overrides.status ?? 'COMPLETED',
        conclusion: overrides.conclusion ?? 'SUCCESS',
        detailsUrl:
          overrides.detailsUrl ?? `https://github.com/acme/repo/actions/runs/${overrides.runId}`,
        startedAt: overrides.startedAt ?? overrides.runCreatedAt ?? '2026-12-02T19:00:00Z',
        completedAt: overrides.completedAt ?? null,
        checkSuite: {
          databaseId: overrides.runId + 1000,
          status: overrides.suiteStatus ?? overrides.status ?? 'COMPLETED',
          conclusion:
            overrides.suiteConclusion !== undefined
              ? overrides.suiteConclusion
              : (overrides.conclusion ?? null),
          workflowRun: {
            databaseId: overrides.runId,
            runNumber: overrides.runNumber ?? 1,
            createdAt: overrides.runCreatedAt ?? '2026-12-02T19:00:00Z',
            updatedAt: overrides.runUpdatedAt ?? overrides.runCreatedAt ?? '2026-12-02T19:00:00Z',
            workflow: {
              databaseId: overrides.workflowId,
            },
          },
        },
      };
    }

    it('ignores older cancelled/failed runs when a newer run of the same workflow is in progress', () => {
      const nodes: RawStatusCheckContext[] = [
        makeWorkflowCheckRun({
          name: 'unit-tests',
          workflowId: 100,
          runId: 1001,
          status: 'COMPLETED',
          conclusion: 'SUCCESS',
        }),
        // Earlier cancelled E2E run
        makeWorkflowCheckRun({
          name: 'prepare-result - Preview',
          workflowId: 200,
          runId: 2001,
          runNumber: 10,
          status: 'COMPLETED',
          conclusion: 'CANCELLED',
          suiteStatus: 'COMPLETED',
          suiteConclusion: 'CANCELLED',
          runCreatedAt: '2026-12-02T19:24:01Z',
          runUpdatedAt: '2026-12-02T19:25:57Z',
        }),
        makeWorkflowCheckRun({
          name: 'playwright-tests - ${{ github.event.deployment_status.environment }}',
          workflowId: 200,
          runId: 2001,
          runNumber: 10,
          status: 'COMPLETED',
          conclusion: 'CANCELLED',
          suiteStatus: 'COMPLETED',
          suiteConclusion: 'CANCELLED',
          runCreatedAt: '2026-12-02T19:24:01Z',
          runUpdatedAt: '2026-12-02T19:25:57Z',
        }),
        // Ongoing E2E run: green so far + pending shards
        makeWorkflowCheckRun({
          name: 'prepare-result - Preview',
          workflowId: 200,
          runId: 2002,
          runNumber: 11,
          status: 'COMPLETED',
          conclusion: 'SUCCESS',
          suiteStatus: 'IN_PROGRESS',
          suiteConclusion: null,
          runCreatedAt: '2026-12-02T19:24:28Z',
          runUpdatedAt: '2026-12-02T19:26:17Z',
        }),
        makeWorkflowCheckRun({
          name: 'playwright-tests - Preview (1/2)',
          workflowId: 200,
          runId: 2002,
          runNumber: 11,
          status: 'IN_PROGRESS',
          conclusion: null,
          suiteStatus: 'IN_PROGRESS',
          suiteConclusion: null,
          runCreatedAt: '2026-12-02T19:24:28Z',
          runUpdatedAt: '2026-12-02T19:26:17Z',
        }),
        {
          __typename: 'StatusContext',
          context: 'E2E',
          state: 'PENDING',
          targetUrl: null,
          description: 'E2E running',
        },
      ];

      // GitHub still reports aggregate rollup state FAILURE because of run 2001
      const ci = deriveCiInfo(
        { state: 'FAILURE', contexts: { totalCount: nodes.length, nodes } },
        'https://github.com/acme/repo/pull/1',
      );

      expect(ci).toEqual({
        state: 'pending',
        passing: 2,
        failing: [],
        pending: 2,
        hiddenCount: 0,
      });

      const outcomes = extractCheckOutcomes(
        { state: 'FAILURE', contexts: { totalCount: nodes.length, nodes } },
        'https://github.com/acme/repo/pull/1',
      );
      expect(outcomes).toEqual([
        { name: 'unit-tests', outcome: 'passing' },
        { name: 'prepare-result - Preview', outcome: 'passing' },
        { name: 'playwright-tests - Preview (1/2)', outcome: 'pending' },
        { name: 'E2E', outcome: 'pending' },
      ]);
    });

    it('prefers a definitive completed run over a duplicate cancelled run of the same workflow', () => {
      const nodes: RawStatusCheckContext[] = [
        // Real run that ran for 59m and succeeded
        makeWorkflowCheckRun({
          name: 'playwright-tests - Preview (1/2)',
          workflowId: 200,
          runId: 3001,
          runNumber: 20,
          status: 'COMPLETED',
          conclusion: 'SUCCESS',
          suiteStatus: 'COMPLETED',
          suiteConclusion: 'SUCCESS',
          runCreatedAt: '2026-12-02T16:44:09Z',
          runUpdatedAt: '2026-12-02T17:43:13Z',
        }),
        // Spurious duplicate run triggered 54s later and immediately cancelled
        makeWorkflowCheckRun({
          name: 'playwright-tests - ${{ github.event.deployment_status.environment }}',
          workflowId: 200,
          runId: 3002,
          runNumber: 21,
          status: 'COMPLETED',
          conclusion: 'CANCELLED',
          suiteStatus: 'COMPLETED',
          suiteConclusion: 'CANCELLED',
          runCreatedAt: '2026-12-02T16:45:03Z',
          runUpdatedAt: '2026-12-02T16:45:18Z',
        }),
      ];

      const ci = deriveCiInfo(
        { state: 'FAILURE', contexts: { totalCount: nodes.length, nodes } },
        'https://github.com/acme/repo/pull/2',
      );

      expect(ci).toEqual({
        state: 'passing',
        passing: 1,
        failing: [],
        pending: 0,
        hiddenCount: 0,
      });
    });

    it('keeps a newer completed failure over an older completed success', () => {
      const nodes: RawStatusCheckContext[] = [
        makeWorkflowCheckRun({
          name: 'e2e',
          workflowId: 200,
          runId: 4001,
          runNumber: 1,
          status: 'COMPLETED',
          conclusion: 'SUCCESS',
          runCreatedAt: '2026-12-02T10:00:00Z',
          runUpdatedAt: '2026-12-02T10:10:00Z',
        }),
        makeWorkflowCheckRun({
          name: 'e2e',
          workflowId: 200,
          runId: 4002,
          runNumber: 2,
          status: 'COMPLETED',
          conclusion: 'FAILURE',
          runCreatedAt: '2026-12-02T10:20:00Z',
          runUpdatedAt: '2026-12-02T10:30:00Z',
        }),
      ];

      const ci = deriveCiInfo(
        { state: 'FAILURE', contexts: { totalCount: nodes.length, nodes } },
        'https://github.com/acme/repo/pull/3',
      );

      expect(ci.state).toBe('failing');
      expect(ci.passing).toBe(0);
      expect(ci.failing).toHaveLength(1);
    });

    it('preserves a cancelled run when it is the only run for that workflow and keeps external checks', () => {
      const nodes: RawStatusCheckContext[] = [
        makeWorkflowCheckRun({
          name: 'deploy-check',
          workflowId: 500,
          runId: 5001,
          status: 'COMPLETED',
          conclusion: 'CANCELLED',
          suiteStatus: 'COMPLETED',
          suiteConclusion: 'CANCELLED',
        }),
        {
          __typename: 'CheckRun',
          name: 'codecov/project',
          status: 'COMPLETED',
          conclusion: 'SUCCESS',
          detailsUrl: 'https://codecov.io/1',
          startedAt: null,
          completedAt: null,
          checkSuite: { workflowRun: null },
        },
      ];

      const kept = filterCurrentWorkflowRunContexts(nodes);
      expect(kept).toHaveLength(2);

      const ci = deriveCiInfo(
        { state: 'FAILURE', contexts: { totalCount: nodes.length, nodes } },
        'https://github.com/acme/repo/pull/4',
      );
      expect(ci.state).toBe('failing');
      expect(ci.passing).toBe(1);
      expect(ci.failing.map((f) => f.name)).toEqual(['deploy-check']);
    });
  });

  describe('compareWorkflowRunRank', () => {
    function makeRank(overrides: Partial<WorkflowRunRankInput> = {}): WorkflowRunRankInput {
      return {
        isActive: false,
        isCancelled: false,
        updatedMs: 1_000,
        createdMs: 1_000,
        runNumber: 1,
        runId: 1,
        ...overrides,
      };
    }

    it('ranks an active run above a completed run even when the completed run is newer', () => {
      const active = makeRank({
        isActive: true,
        updatedMs: 1,
        createdMs: 1,
        runNumber: 1,
        runId: 1,
      });
      const completed = makeRank({
        updatedMs: 9_000,
        createdMs: 9_000,
        runNumber: 50,
        runId: 50,
      });

      expect(compareWorkflowRunRank(active, completed)).toBeGreaterThan(0);
      expect(compareWorkflowRunRank(completed, active)).toBeLessThan(0);
    });

    it('ranks a completed run above a cancelled run even when the cancelled run is newer', () => {
      const completed = makeRank({ updatedMs: 1, createdMs: 1, runNumber: 1, runId: 1 });
      const cancelled = makeRank({
        isCancelled: true,
        updatedMs: 9_000,
        createdMs: 9_000,
        runNumber: 50,
        runId: 50,
      });

      expect(compareWorkflowRunRank(completed, cancelled)).toBeGreaterThan(0);
      expect(compareWorkflowRunRank(cancelled, completed)).toBeLessThan(0);
    });

    it('ranks an active run above a cancelled run', () => {
      const active = makeRank({ isActive: true, updatedMs: 1, createdMs: 1 });
      const cancelled = makeRank({ isCancelled: true, updatedMs: 9_000, createdMs: 9_000 });

      expect(compareWorkflowRunRank(active, cancelled)).toBeGreaterThan(0);
      expect(compareWorkflowRunRank(cancelled, active)).toBeLessThan(0);
    });

    it('treats a run flagged both active and cancelled as active', () => {
      const activeAndCancelled = makeRank({
        isActive: true,
        isCancelled: true,
        updatedMs: 1,
        createdMs: 1,
      });
      const cancelled = makeRank({ isCancelled: true, updatedMs: 9_000, createdMs: 9_000 });

      expect(compareWorkflowRunRank(activeAndCancelled, cancelled)).toBeGreaterThan(0);
    });

    it('breaks a same-tier tie by updated time', () => {
      const newer = makeRank({ updatedMs: 2_000, createdMs: 1_000, runNumber: 1, runId: 1 });
      const older = makeRank({ updatedMs: 1_000, createdMs: 5_000, runNumber: 9, runId: 9 });

      expect(compareWorkflowRunRank(newer, older)).toBeGreaterThan(0);
      expect(compareWorkflowRunRank(older, newer)).toBeLessThan(0);
    });

    it('breaks a same-tier tie by created time when updated times match', () => {
      const newer = makeRank({ updatedMs: 2_000, createdMs: 2_000, runNumber: 1, runId: 1 });
      const older = makeRank({ updatedMs: 2_000, createdMs: 1_000, runNumber: 9, runId: 9 });

      expect(compareWorkflowRunRank(newer, older)).toBeGreaterThan(0);
      expect(compareWorkflowRunRank(older, newer)).toBeLessThan(0);
    });

    it('breaks a same-tier tie by run number when timestamps match', () => {
      const newer = makeRank({ updatedMs: 2_000, createdMs: 2_000, runNumber: 2, runId: 1 });
      const older = makeRank({ updatedMs: 2_000, createdMs: 2_000, runNumber: 1, runId: 9 });

      expect(compareWorkflowRunRank(newer, older)).toBeGreaterThan(0);
      expect(compareWorkflowRunRank(older, newer)).toBeLessThan(0);
    });

    it('breaks a same-tier tie by run id when all other fields match', () => {
      const newer = makeRank({ updatedMs: 2_000, createdMs: 2_000, runNumber: 2, runId: 2 });
      const older = makeRank({ updatedMs: 2_000, createdMs: 2_000, runNumber: 2, runId: 1 });

      expect(compareWorkflowRunRank(newer, older)).toBeGreaterThan(0);
      expect(compareWorkflowRunRank(older, newer)).toBeLessThan(0);
    });

    it('returns 0 for identical rank inputs', () => {
      const rank = makeRank();
      expect(compareWorkflowRunRank(rank, rank)).toBe(0);
      expect(
        compareWorkflowRunRank(makeRank({ isCancelled: true }), makeRank({ isCancelled: true })),
      ).toBe(0);
    });
  });
});
