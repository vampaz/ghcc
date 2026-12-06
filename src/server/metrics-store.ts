import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { SnapshotResponse } from '@/types/pr';

export interface MetricsPoint {
  fetchedAt: string;
  open: number;
  needsMe: number;
  ready: number;
  waiting: number;
  draft: number;
  ciFailing: number;
  ciPassing: number;
  ciPending: number;
  avgAgeDays: number;
}

export const DEFAULT_METRICS_PATH = resolve(process.cwd(), '.cache/metrics.jsonl');
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_POINTS = 20_000;

export function deriveMetricsPoint(snapshot: SnapshotResponse): MetricsPoint {
  let ciFailing = 0;
  let ciPassing = 0;
  let ciPending = 0;
  let ageTotal = 0;
  for (const pr of snapshot.pullRequests) {
    if (pr.ci.state === 'failing') {
      ciFailing++;
    } else if (pr.ci.state === 'pending') {
      ciPending++;
    } else if (pr.ci.state === 'passing') {
      ciPassing++;
    }
    ageTotal += pr.ageDays;
  }
  const open = snapshot.pullRequests.length;
  return {
    fetchedAt: snapshot.fetchedAt,
    open,
    needsMe: snapshot.counts.needsMe,
    ready: snapshot.counts.ready,
    waiting: snapshot.counts.waiting,
    draft: snapshot.counts.draft,
    ciFailing,
    ciPassing,
    ciPending,
    avgAgeDays: open > 0 ? Math.round((ageTotal / open) * 10) / 10 : 0,
  };
}

export class MetricsStore {
  private readonly filePath: string;
  private points: MetricsPoint[] | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(filePath: string = DEFAULT_METRICS_PATH) {
    this.filePath = filePath;
  }

  async record(snapshot: SnapshotResponse): Promise<void> {
    const point = deriveMetricsPoint(snapshot);
    const task = this.writeChain.then(() => this.persist(point));
    this.writeChain = task.catch(() => undefined);
    await task;
  }

  private async persist(point: MetricsPoint): Promise<void> {
    const points = await this.load();
    if (points.length > 0 && points[points.length - 1]?.fetchedAt === point.fetchedAt) {
      return;
    }
    points.push(point);
    const cutoff = Date.now() - RETENTION_MS;
    const retained = points.filter((entry) => Date.parse(entry.fetchedAt) >= cutoff);
    const shouldCompact = retained.length !== points.length || retained.length > MAX_POINTS;
    if (shouldCompact) {
      this.points = retained.slice(-MAX_POINTS);
      await this.rewrite(this.points);
      return;
    }
    await this.append(point);
  }

  async read(): Promise<MetricsPoint[]> {
    const points = await this.load();
    const cutoff = Date.now() - RETENTION_MS;
    return points.filter((entry) => Date.parse(entry.fetchedAt) >= cutoff);
  }

  private async load(): Promise<MetricsPoint[]> {
    if (this.points) {
      return this.points;
    }
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = raw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .flatMap((line) => {
          try {
            const entry = JSON.parse(line) as MetricsPoint;
            return typeof entry.fetchedAt === 'string' ? [entry] : [];
          } catch {
            return [];
          }
        });
      const deduped: MetricsPoint[] = [];
      for (const entry of parsed) {
        if (deduped[deduped.length - 1]?.fetchedAt !== entry.fetchedAt) {
          deduped.push(entry);
        }
      }
      this.points = deduped;
    } catch {
      this.points = [];
    }
    return this.points;
  }

  private async append(point: MetricsPoint): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await appendFile(this.filePath, `${JSON.stringify(point)}\n`, 'utf8');
  }

  private async rewrite(points: MetricsPoint[]): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await writeFile(tmp, points.map((point) => JSON.stringify(point)).join('\n') + '\n', 'utf8');
    await rename(tmp, this.filePath);
  }
}
