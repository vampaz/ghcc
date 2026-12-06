import { createTokenStore, type TokenStore } from '@/server/auth';
import { createGitHubClient, type GitHubClient } from '@/server/github-client';
import { MetricsStore } from '@/server/metrics-store';
import { createSnapshotService, type SnapshotService } from '@/server/snapshot-service';
import { StateStore } from '@/server/state-store';

export interface ServerRuntime {
  tokenStore: TokenStore;
  githubClient: GitHubClient;
  stateStore: StateStore;
  metricsStore: MetricsStore;
  snapshotService: SnapshotService;
}

let activeRuntime: ServerRuntime | null = null;

export function getRuntime(): ServerRuntime {
  if (!activeRuntime) {
    const tokenStore = createTokenStore();
    const stateStore = new StateStore();
    const metricsStore = new MetricsStore();
    const githubClient = createGitHubClient({ tokenStore });
    const snapshotService = createSnapshotService({
      tokenStore,
      githubClient,
      stateStore,
    });
    activeRuntime = {
      tokenStore,
      githubClient,
      stateStore,
      metricsStore,
      snapshotService,
    };
  }
  return activeRuntime;
}

export function setRuntimeForTesting(runtime: ServerRuntime | null): void {
  activeRuntime = runtime;
}
