import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetricsStore, deriveMetricsPoint } from '@/server/metrics-store';
import type { SnapshotResponse } from '@/types/pr';

const tempDirs: string[] = [];

async function makeStore(): Promise<{ store: MetricsStore; path: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'ghcc-metrics-'));
  tempDirs.push(dir);
  return { store: new MetricsStore(join(dir, 'metrics.jsonl')), path: join(dir, 'metrics.jsonl') };
}

function makeSnapshot(
  fetchedAt: string,
  overrides: Partial<SnapshotResponse> = {},
): SnapshotResponse {
  return {
    fetchedAt,
    state: 'ready',
    counts: { needsMe: 2, ready: 1, waiting: 3, draft: 1 },
    pullRequests: [
      {
        key: 'acme/app#1',
        ageDays: 2,
        ci: { state: 'failing' },
      },
      {
        key: 'acme/app#2',
        ageDays: 4,
        ci: { state: 'passing' },
      },
      {
        key: 'acme/app#3',
        ageDays: 6,
        ci: { state: 'pending' },
      },
    ],
    warnings: [],
    ...overrides,
  } as unknown as SnapshotResponse;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T00:10:00.000Z') });
});

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('MetricsStore', () => {
  it('derives queue and CI metrics from a snapshot', () => {
    expect(deriveMetricsPoint(makeSnapshot('2026-12-01T00:00:00.000Z'))).toEqual({
      fetchedAt: '2026-12-01T00:00:00.000Z',
      open: 3,
      needsMe: 2,
      ready: 1,
      waiting: 3,
      draft: 1,
      ciFailing: 1,
      ciPassing: 1,
      ciPending: 1,
      avgAgeDays: 4,
    });
  });

  it('appends snapshots, ignores duplicate fetchedAt values, and reads them back', async () => {
    const { store } = await makeStore();
    await store.record(makeSnapshot('2026-12-01T00:00:00.000Z'));
    await store.record(makeSnapshot('2026-12-01T00:00:00.000Z'));
    await store.record(makeSnapshot('2026-12-01T00:05:00.000Z'));

    const points = await store.read();
    expect(points.map((point) => point.fetchedAt)).toEqual([
      '2026-12-01T00:00:00.000Z',
      '2026-12-01T00:05:00.000Z',
    ]);
  });

  it('deduplicates concurrent records for the same snapshot', async () => {
    const { store } = await makeStore();
    const snapshot = makeSnapshot('2026-12-01T00:00:00.000Z');
    await Promise.all([store.record(snapshot), store.record(snapshot), store.record(snapshot)]);
    expect(await store.read()).toHaveLength(1);
  });

  it('prunes points older than seven days when recording', async () => {
    const { store } = await makeStore();
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    await store.record(makeSnapshot(old));
    await store.record(makeSnapshot(new Date().toISOString()));

    const points = await store.read();
    expect(points).toHaveLength(1);
  });
});
