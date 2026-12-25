import { computed, onMounted, onUnmounted, ref } from 'vue';
import type {
  CheckSummaryResponse,
  MergeMethod,
  MergePullResponse,
  PrDetailResponse,
  PrLabel,
  PrView,
  PresetsResponse,
  RepoLabelsResponse,
  RepoReviewerOption,
  RepoReviewersResponse,
  RerunFailedChecksResponse,
  ReviewEvent,
  SavedFilterPreset,
  ShipRadarResponse,
  SnapshotResponse,
  SnoozeCondition,
  SubmitReviewResponse,
  ThreadReplyResponse,
  ThreadResolveResponse,
  ToggleDraftResponse,
  TriageAction,
  UpdateBranchResponse,
  UpdateLabelsResponse,
  UpdateReviewersResponse,
  UpdateTriageResponse,
} from '@/types/pr';
import { sortPullsPinnedFirst } from '@/utils/triage';

export type ClientUiState = 'initializing' | 'live' | 'refreshing' | 'offline';

export type OfflineNoticeKind = 'unreachable' | 'rate-limited' | 'server-error';

export interface OfflineNotice {
  kind: OfflineNoticeKind;
  message: string;
}

export type InspectorState =
  | { status: 'closed'; key: null; detail: null; error: null }
  | { status: 'loading'; key: string; detail: PrDetailResponse | null; error: null }
  | { status: 'open'; key: string; detail: PrDetailResponse; error: null }
  | { status: 'error'; key: string; detail: null; error: string };

export type PrSyncState =
  | { status: 'idle' }
  | { status: 'syncing'; headRefOid: string }
  | { status: 'synced'; headRefOid: string; message: string }
  | { status: 'error'; headRefOid: string; error: string };

export type PrSyncEvent =
  | { type: 'SYNC_REQUEST'; headRefOid: string }
  | { type: 'SYNC_ACCEPTED'; headRefOid: string; message: string }
  | { type: 'SYNC_FAILED'; headRefOid: string; error: string }
  | { type: 'RESET' };

export const IDLE_PR_SYNC_STATE: PrSyncState = { status: 'idle' };

export type PrDraftState =
  | { status: 'idle' }
  | { status: 'updating'; targetDraft: boolean }
  | { status: 'error'; targetDraft: boolean; error: string };

export type PrDraftEvent =
  | { type: 'TOGGLE_REQUEST'; targetDraft: boolean }
  | { type: 'TOGGLE_SUCCEEDED' }
  | { type: 'TOGGLE_FAILED'; targetDraft: boolean; error: string }
  | { type: 'RESET' };

export const IDLE_PR_DRAFT_STATE: PrDraftState = { status: 'idle' };

export type PrAutoMergeState =
  | { status: 'idle' }
  | { status: 'updating'; targetEnabled: boolean }
  | { status: 'error'; error: string };

export const IDLE_PR_AUTO_MERGE_STATE: PrAutoMergeState = { status: 'idle' };

export type ShipRadarState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: ShipRadarResponse; fetchedAtMs: number }
  | { status: 'error'; error: string };

export const IDLE_SHIP_RADAR_STATE: ShipRadarState = { status: 'idle' };
const SHIP_RADAR_CLIENT_TTL_MS = 2 * 60_000;

export type PrMergeState =
  | { status: 'idle' }
  | { status: 'merging'; mergeMethod: MergeMethod }
  | { status: 'merged'; mergeMethod: MergeMethod; sha: string; message: string }
  | { status: 'error'; mergeMethod: MergeMethod; error: string };

export type PrMergeEvent =
  | { type: 'MERGE_REQUEST'; mergeMethod: MergeMethod }
  | { type: 'MERGE_SUCCEEDED'; mergeMethod: MergeMethod; sha: string; message: string }
  | { type: 'MERGE_FAILED'; mergeMethod: MergeMethod; error: string }
  | { type: 'RESET' };

export const IDLE_PR_MERGE_STATE: PrMergeState = { status: 'idle' };

export type RepoLabelsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; labels: PrLabel[]; fetchedAtMs: number }
  | { status: 'error'; error: string };

export const IDLE_REPO_LABELS_STATE: RepoLabelsState = { status: 'idle' };

export type PrLabelsState =
  | { status: 'idle' }
  | { status: 'saving'; pendingLabels: string[] }
  | { status: 'error'; error: string };

export type PrLabelsEvent =
  | { type: 'SAVE_REQUEST'; pendingLabels: string[] }
  | { type: 'SAVE_SUCCEEDED' }
  | { type: 'SAVE_FAILED'; error: string }
  | { type: 'RESET' };

export const IDLE_PR_LABELS_STATE: PrLabelsState = { status: 'idle' };

export type PrRerunState =
  | { status: 'idle' }
  | { status: 'rerunning'; headRefOid: string; jobId: number | null }
  | { status: 'queued'; headRefOid: string; jobId: number | null; message: string }
  | { status: 'error'; headRefOid: string; jobId: number | null; error: string };

export type PrRerunEvent =
  | { type: 'RERUN_REQUEST'; headRefOid: string; jobId: number | null }
  | { type: 'RERUN_ACCEPTED'; headRefOid: string; jobId: number | null; message: string }
  | { type: 'RERUN_FAILED'; headRefOid: string; jobId: number | null; error: string }
  | { type: 'RESET' };

export const IDLE_PR_RERUN_STATE: PrRerunState = { status: 'idle' };

export type CheckSummaryState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; summary: CheckSummaryResponse }
  | { status: 'error'; error: string };

export const IDLE_CHECK_SUMMARY_STATE: CheckSummaryState = { status: 'idle' };

export function checkSummaryKey(prKey: string, checkRunId: number): string {
  return `${prKey}:${checkRunId}`;
}

export type PrTriageState =
  | { status: 'idle' }
  | { status: 'saving'; action: TriageAction }
  | { status: 'error'; error: string };

export type PrTriageEvent =
  | { type: 'TRIAGE_REQUEST'; action: TriageAction }
  | { type: 'TRIAGE_SUCCEEDED' }
  | { type: 'TRIAGE_FAILED'; error: string }
  | { type: 'RESET' };

export const IDLE_PR_TRIAGE_STATE: PrTriageState = { status: 'idle' };

export type PrReviewSubmitState =
  | { status: 'idle' }
  | { status: 'submitting'; event: ReviewEvent }
  | { status: 'submitted'; event: ReviewEvent; message: string }
  | { status: 'error'; event: ReviewEvent; error: string };

export type PrReviewSubmitEvent =
  | { type: 'SUBMIT_REQUEST'; event: ReviewEvent }
  | { type: 'SUBMIT_SUCCEEDED'; event: ReviewEvent; message: string }
  | { type: 'SUBMIT_FAILED'; event: ReviewEvent; error: string }
  | { type: 'RESET' };

export const IDLE_PR_REVIEW_SUBMIT_STATE: PrReviewSubmitState = { status: 'idle' };

export function transitionPrReviewSubmitState(
  current: PrReviewSubmitState,
  event: PrReviewSubmitEvent,
): PrReviewSubmitState {
  if (event.type === 'RESET') {
    return IDLE_PR_REVIEW_SUBMIT_STATE;
  }
  switch (current.status) {
    case 'idle':
    case 'error':
    case 'submitted':
      if (event.type === 'SUBMIT_REQUEST') {
        return { status: 'submitting', event: event.event };
      }
      return current;
    case 'submitting':
      if (event.type === 'SUBMIT_SUCCEEDED') {
        return { status: 'submitted', event: event.event, message: event.message };
      }
      if (event.type === 'SUBMIT_FAILED') {
        return { status: 'error', event: event.event, error: event.error };
      }
      return current;
  }
}

export type ThreadActionState =
  | { status: 'idle' }
  | { status: 'replying' }
  | { status: 'resolving' }
  | { status: 'error'; error: string };

export const IDLE_THREAD_ACTION_STATE: ThreadActionState = { status: 'idle' };

export type RepoReviewersState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; reviewers: RepoReviewerOption[]; fetchedAtMs: number }
  | { status: 'error'; error: string };

export const IDLE_REPO_REVIEWERS_STATE: RepoReviewersState = { status: 'idle' };

export type PrReviewersState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'error'; error: string };

export const IDLE_PR_REVIEWERS_STATE: PrReviewersState = { status: 'idle' };

export function transitionPrTriageState(
  current: PrTriageState,
  event: PrTriageEvent,
): PrTriageState {
  if (event.type === 'RESET') {
    return IDLE_PR_TRIAGE_STATE;
  }
  switch (current.status) {
    case 'idle':
    case 'error':
      if (event.type === 'TRIAGE_REQUEST') {
        return { status: 'saving', action: event.action };
      }
      return current;
    case 'saving':
      if (event.type === 'TRIAGE_SUCCEEDED') {
        return IDLE_PR_TRIAGE_STATE;
      }
      if (event.type === 'TRIAGE_FAILED') {
        return { status: 'error', error: event.error };
      }
      return current;
  }
}

export function transitionPrRerunState(current: PrRerunState, event: PrRerunEvent): PrRerunState {
  if (event.type === 'RESET') {
    return IDLE_PR_RERUN_STATE;
  }
  switch (current.status) {
    case 'idle':
    case 'error':
    case 'queued':
      if (event.type === 'RERUN_REQUEST') {
        return { status: 'rerunning', headRefOid: event.headRefOid, jobId: event.jobId };
      }
      return current;
    case 'rerunning':
      if (event.type === 'RERUN_ACCEPTED') {
        return {
          status: 'queued',
          headRefOid: event.headRefOid,
          jobId: event.jobId,
          message: event.message,
        };
      }
      if (event.type === 'RERUN_FAILED') {
        return {
          status: 'error',
          headRefOid: event.headRefOid,
          jobId: event.jobId,
          error: event.error,
        };
      }
      return current;
  }
}

export function transitionPrLabelsState(
  current: PrLabelsState,
  event: PrLabelsEvent,
): PrLabelsState {
  if (event.type === 'RESET') {
    return IDLE_PR_LABELS_STATE;
  }
  switch (current.status) {
    case 'idle':
    case 'error':
      if (event.type === 'SAVE_REQUEST') {
        return { status: 'saving', pendingLabels: event.pendingLabels };
      }
      return current;
    case 'saving':
      if (event.type === 'SAVE_SUCCEEDED') {
        return IDLE_PR_LABELS_STATE;
      }
      if (event.type === 'SAVE_FAILED') {
        return { status: 'error', error: event.error };
      }
      return current;
  }
}

const REPO_LABELS_TTL_MS = 5 * 60 * 1000;

export function transitionPrMergeState(current: PrMergeState, event: PrMergeEvent): PrMergeState {
  if (event.type === 'RESET') {
    return IDLE_PR_MERGE_STATE;
  }
  switch (current.status) {
    case 'idle':
    case 'error':
      if (event.type === 'MERGE_REQUEST') {
        return { status: 'merging', mergeMethod: event.mergeMethod };
      }
      return current;
    case 'merging':
      if (event.type === 'MERGE_SUCCEEDED') {
        return {
          status: 'merged',
          mergeMethod: event.mergeMethod,
          sha: event.sha,
          message: event.message,
        };
      }
      if (event.type === 'MERGE_FAILED') {
        return { status: 'error', mergeMethod: event.mergeMethod, error: event.error };
      }
      return current;
    case 'merged':
      return current;
  }
}

export function transitionPrDraftState(current: PrDraftState, event: PrDraftEvent): PrDraftState {
  if (event.type === 'RESET') {
    return IDLE_PR_DRAFT_STATE;
  }
  switch (current.status) {
    case 'idle':
    case 'error':
      if (event.type === 'TOGGLE_REQUEST') {
        return { status: 'updating', targetDraft: event.targetDraft };
      }
      return current;
    case 'updating':
      if (event.type === 'TOGGLE_SUCCEEDED') {
        return IDLE_PR_DRAFT_STATE;
      }
      if (event.type === 'TOGGLE_FAILED') {
        return { status: 'error', targetDraft: event.targetDraft, error: event.error };
      }
      return current;
  }
}

export function transitionPrSyncState(current: PrSyncState, event: PrSyncEvent): PrSyncState {
  if (event.type === 'RESET') {
    return IDLE_PR_SYNC_STATE;
  }
  switch (current.status) {
    case 'idle':
    case 'error':
      if (event.type === 'SYNC_REQUEST') {
        return { status: 'syncing', headRefOid: event.headRefOid };
      }
      return current;
    case 'syncing':
      if (event.type === 'SYNC_ACCEPTED') {
        return { status: 'synced', headRefOid: event.headRefOid, message: event.message };
      }
      if (event.type === 'SYNC_FAILED') {
        return { status: 'error', headRefOid: event.headRefOid, error: event.error };
      }
      return current;
    case 'synced':
      return current;
  }
}

export const DEFAULT_POLL_INTERVAL_MS = 60_000;
export const MIN_POLL_INTERVAL_MS = 60_000;
export const DETAIL_CACHE_TTL_MS = 30_000;
export const TAB_FOCUS_REFRESH_MIN_AGE_MS = 60_000;
export const RECENTLY_UPDATED_DURATION_MS = 2_000;
export const DEFAULT_SYNC_REFRESH_DELAY_MS = 2_000;

interface CachedPrDetail {
  fetchedAtMs: number;
  fingerprint: string;
  detail: PrDetailResponse;
}

function getPrDetailFingerprint(pr: PrView): string {
  return [
    pr.headRefOid,
    pr.updatedAt,
    pr.isDraft ? '1' : '0',
    pr.ci.state,
    pr.ci.passing,
    pr.ci.failing.length,
    pr.ci.pending,
    pr.review.decision,
    pr.review.approvals.length,
    pr.review.changesRequested.length,
    pr.review.pending.length,
  ].join('|');
}

export function useDashboardState(
  options: {
    initialPollIntervalMs?: number;
    syncRefreshDelayMs?: number;
    fetchFn?: typeof fetch;
  } = {},
) {
  const fetchFn = options.fetchFn ?? fetch;
  const syncRefreshDelayMs = options.syncRefreshDelayMs ?? DEFAULT_SYNC_REFRESH_DELAY_MS;
  const pollIntervalMs = ref<number>(
    Math.max(MIN_POLL_INTERVAL_MS, options.initialPollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS),
  );

  const clientState = ref<ClientUiState>('initializing');
  const snapshot = ref<SnapshotResponse | null>(null);
  const etag = ref<string | null>(null);
  const nowMs = ref<number>(Date.now());
  const nextRefreshAtMs = ref<number | null>(null);
  const recentlyUpdated = ref<boolean>(false);
  const offlineNotice = ref<OfflineNotice | null>(null);
  const refreshCooldownNotice = ref<string | null>(null);
  const announcement = ref<string>('');
  const syncStates = ref<Record<string, PrSyncState>>({});
  const draftStates = ref<Record<string, PrDraftState>>({});
  const autoMergeStates = ref<Record<string, PrAutoMergeState>>({});
  const mergeStates = ref<Record<string, PrMergeState>>({});
  const repoLabelsStates = ref<Record<string, RepoLabelsState>>({});
  const labelStates = ref<Record<string, PrLabelsState>>({});
  const rerunStates = ref<Record<string, PrRerunState>>({});
  const checkSummaryStates = ref<Record<string, CheckSummaryState>>({});
  const triageStates = ref<Record<string, PrTriageState>>({});
  const reviewSubmitStates = ref<Record<string, PrReviewSubmitState>>({});
  const threadActionStates = ref<Record<string, ThreadActionState>>({});
  const repoReviewersStates = ref<Record<string, RepoReviewersState>>({});
  const prReviewersStates = ref<Record<string, PrReviewersState>>({});
  const savedPresets = ref<SavedFilterPreset[]>([]);
  const presetsSaving = ref<boolean>(false);
  const presetsError = ref<string | null>(null);
  const shipRadarState = ref<ShipRadarState>(IDLE_SHIP_RADAR_STATE);

  const inspector = ref<InspectorState>({
    status: 'closed',
    key: null,
    detail: null,
    error: null,
  });
  const detailCache = new Map<string, CachedPrDetail>();
  let inspectorRequestId = 0;

  const isStale = computed<boolean>(() => {
    if (!snapshot.value?.fetchedAt) {
      return false;
    }
    const fetchedMs = Date.parse(snapshot.value.fetchedAt);
    if (!Number.isFinite(fetchedMs)) {
      return false;
    }
    return nowMs.value - fetchedMs > 2.5 * pollIntervalMs.value;
  });

  function getSyncState(prKey: string): PrSyncState {
    return syncStates.value[prKey] ?? IDLE_PR_SYNC_STATE;
  }

  function setSyncState(prKey: string, next: PrSyncState): void {
    if (next.status === 'idle') {
      if (!(prKey in syncStates.value)) {
        return;
      }
      const copy = { ...syncStates.value };
      delete copy[prKey];
      syncStates.value = copy;
      return;
    }
    syncStates.value = {
      ...syncStates.value,
      [prKey]: next,
    };
  }

  function getDraftState(prKey: string): PrDraftState {
    return draftStates.value[prKey] ?? IDLE_PR_DRAFT_STATE;
  }

  function setDraftState(prKey: string, next: PrDraftState): void {
    if (next.status === 'idle') {
      if (!(prKey in draftStates.value)) {
        return;
      }
      const copy = { ...draftStates.value };
      delete copy[prKey];
      draftStates.value = copy;
      return;
    }
    draftStates.value = {
      ...draftStates.value,
      [prKey]: next,
    };
  }

  function reconcileDraftStates(data: SnapshotResponse): void {
    const entries = Object.entries(draftStates.value);
    if (entries.length === 0) {
      return;
    }
    const prByKey = new Map(data.pullRequests.map((pr) => [pr.key, pr]));
    let changed = false;
    const nextMap: Record<string, PrDraftState> = { ...draftStates.value };

    for (const [key, state] of entries) {
      if (state.status === 'idle') {
        delete nextMap[key];
        changed = true;
        continue;
      }
      const updated = prByKey.get(key);
      if (!updated || (state.status === 'error' && updated.isDraft === state.targetDraft)) {
        delete nextMap[key];
        changed = true;
      }
    }

    if (changed) {
      draftStates.value = nextMap;
    }
  }

  function getMergeState(prKey: string): PrMergeState {
    return mergeStates.value[prKey] ?? IDLE_PR_MERGE_STATE;
  }

  function setMergeState(prKey: string, next: PrMergeState): void {
    if (next.status === 'idle') {
      if (!(prKey in mergeStates.value)) {
        return;
      }
      const copy = { ...mergeStates.value };
      delete copy[prKey];
      mergeStates.value = copy;
      return;
    }
    mergeStates.value = {
      ...mergeStates.value,
      [prKey]: next,
    };
  }

  function reconcileMergeStates(data: SnapshotResponse): void {
    const entries = Object.entries(mergeStates.value);
    if (entries.length === 0) {
      return;
    }
    const prKeys = new Set(data.pullRequests.map((pr) => pr.key));
    let changed = false;
    const nextMap: Record<string, PrMergeState> = { ...mergeStates.value };

    for (const [key, state] of entries) {
      if (state.status === 'idle' || !prKeys.has(key)) {
        delete nextMap[key];
        changed = true;
      }
    }

    if (changed) {
      mergeStates.value = nextMap;
    }
  }

  function getLabelState(prKey: string): PrLabelsState {
    return labelStates.value[prKey] ?? IDLE_PR_LABELS_STATE;
  }

  function getRerunState(prKey: string): PrRerunState {
    return rerunStates.value[prKey] ?? IDLE_PR_RERUN_STATE;
  }

  function setRerunState(prKey: string, next: PrRerunState): void {
    if (next.status === 'idle') {
      if (!(prKey in rerunStates.value)) {
        return;
      }
      const copy = { ...rerunStates.value };
      delete copy[prKey];
      rerunStates.value = copy;
      return;
    }
    rerunStates.value = {
      ...rerunStates.value,
      [prKey]: next,
    };
  }

  function reconcileRerunStates(data: SnapshotResponse): void {
    const entries = Object.entries(rerunStates.value);
    if (entries.length === 0) {
      return;
    }
    const prByKey = new Map(data.pullRequests.map((pr) => [pr.key, pr]));
    let changed = false;
    const nextMap: Record<string, PrRerunState> = { ...rerunStates.value };

    for (const [key, state] of entries) {
      if (state.status === 'idle') {
        delete nextMap[key];
        changed = true;
        continue;
      }
      const updated = prByKey.get(key);
      const shouldReset =
        !updated ||
        (state.status !== 'rerunning' &&
          (updated.ci.state !== 'failing' || updated.headRefOid !== state.headRefOid));

      if (shouldReset) {
        delete nextMap[key];
        changed = true;
      }
    }

    if (changed) {
      rerunStates.value = nextMap;
    }
  }

  function setLabelState(prKey: string, next: PrLabelsState): void {
    if (next.status === 'idle') {
      if (!(prKey in labelStates.value)) {
        return;
      }
      const copy = { ...labelStates.value };
      delete copy[prKey];
      labelStates.value = copy;
      return;
    }
    labelStates.value = {
      ...labelStates.value,
      [prKey]: next,
    };
  }

  async function loadRepoLabels(owner: string, repo: string, force = false): Promise<void> {
    const repoKey = `${owner}/${repo}`;
    const existing = repoLabelsStates.value[repoKey] ?? IDLE_REPO_LABELS_STATE;
    if (existing.status === 'loading') {
      return;
    }
    if (
      !force &&
      existing.status === 'ready' &&
      Date.now() - existing.fetchedAtMs < REPO_LABELS_TTL_MS
    ) {
      return;
    }

    repoLabelsStates.value = {
      ...repoLabelsStates.value,
      [repoKey]: { status: 'loading' },
    };

    try {
      const response = await fetchFn(
        `/api/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/labels`,
        { headers: { Accept: 'application/json' } },
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to load labels (HTTP ${response.status})`);
      }
      const data = (await response.json()) as RepoLabelsResponse;
      repoLabelsStates.value = {
        ...repoLabelsStates.value,
        [repoKey]: { status: 'ready', labels: data.labels, fetchedAtMs: Date.now() },
      };
    } catch (error) {
      repoLabelsStates.value = {
        ...repoLabelsStates.value,
        [repoKey]: {
          status: 'error',
          error: error instanceof Error ? error.message : 'Failed to load repository labels',
        },
      };
    }
  }

  async function updatePullLabels(pr: PrView, nextLabels: string[]): Promise<boolean> {
    const current = getLabelState(pr.key);
    if (current.status === 'saving') {
      return false;
    }

    setLabelState(
      pr.key,
      transitionPrLabelsState(current, { type: 'SAVE_REQUEST', pendingLabels: nextLabels }),
    );

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/labels`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ labels: nextLabels }),
        },
      );

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to update labels (HTTP ${response.status})`);
      }

      const data = (await response.json()) as UpdateLabelsResponse;
      detailCache.delete(pr.key);
      setLabelState(
        pr.key,
        transitionPrLabelsState(getLabelState(pr.key), { type: 'SAVE_SUCCEEDED' }),
      );

      if (snapshot.value) {
        snapshot.value = {
          ...snapshot.value,
          pullRequests: snapshot.value.pullRequests.map((item) =>
            item.key === pr.key ? { ...item, labels: data.labels } : item,
          ),
        };
      }

      announcement.value = `Updated labels on ${pr.key}.`;
      if (fetchInFlight) {
        pendingRefreshAfterSync = true;
      } else {
        void fetchSnapshot(false);
      }
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update labels';
      setLabelState(
        pr.key,
        transitionPrLabelsState(getLabelState(pr.key), { type: 'SAVE_FAILED', error: message }),
      );
      announcement.value = `Failed to update labels on ${pr.key}: ${message}`;
      return false;
    }
  }

  function reconcileSyncStates(data: SnapshotResponse): void {
    const entries = Object.entries(syncStates.value);
    if (entries.length === 0) {
      return;
    }
    const prByKey = new Map(data.pullRequests.map((pr) => [pr.key, pr]));
    let changed = false;
    const nextMap: Record<string, PrSyncState> = { ...syncStates.value };

    for (const [key, state] of entries) {
      if (state.status === 'idle') {
        delete nextMap[key];
        changed = true;
        continue;
      }
      const updated = prByKey.get(key);
      const shouldReset =
        !updated ||
        (state.status !== 'syncing' &&
          (updated.merge.state !== 'behind' || updated.headRefOid !== state.headRefOid));

      if (shouldReset) {
        delete nextMap[key];
        changed = true;
      }
    }

    if (changed) {
      syncStates.value = nextMap;
    }
  }

  function reconcileOpenInspector(data: SnapshotResponse, force: boolean): void {
    if (inspector.value.status === 'closed' || !inspector.value.key) {
      return;
    }
    const updated = data.pullRequests.find((pr) => pr.key === inspector.value.key);
    if (!updated) {
      closeInspector();
      return;
    }
    const cached = detailCache.get(updated.key);
    const fingerprint = getPrDetailFingerprint(updated);
    const isStale =
      force ||
      !cached ||
      cached.fingerprint !== fingerprint ||
      Date.now() - cached.fetchedAtMs >= DETAIL_CACHE_TTL_MS;
    if (isStale) {
      void openInspector(updated, { force: true, preserveExisting: true });
    }
  }

  let lastAnnouncedSnapshotKey: string | null = null;

  function snapshotAnnouncementKey(data: SnapshotResponse): string {
    const counts = `${data.counts.needsMe}:${data.counts.ready}:${data.counts.waiting}`;
    const pulls = data.pullRequests
      .map(
        (pr) =>
          `${pr.key}:${pr.bucket}:${pr.ci.state}:${pr.review.decision ?? ''}:${pr.merge.state}:${pr.unresolvedThreadCount ?? 0}:${pr.isDraft ? 1 : 0}`,
      )
      .join('|');
    return `${counts}#${pulls}`;
  }

  function announceSnapshot(data: SnapshotResponse): void {
    const key = snapshotAnnouncementKey(data);
    if (key === lastAnnouncedSnapshotKey) {
      return;
    }
    const isFirstLoad = lastAnnouncedSnapshotKey === null;
    lastAnnouncedSnapshotKey = key;
    if (data.pullRequests.length === 0) {
      announcement.value = 'No open pull requests.';
      return;
    }
    announcement.value = `${isFirstLoad ? 'Loaded' : 'Updated'} pull requests: ${data.counts.needsMe} need you, ${data.counts.ready} ready to merge, ${data.counts.waiting} waiting.`;
  }

  let fetchInFlight = false;
  let pendingRefreshAfterSync = false;
  let unmounted = false;
  let recentlyUpdatedTimer: number | null = null;

  function markRecentlyUpdated(): void {
    if (typeof window === 'undefined') {
      return;
    }
    recentlyUpdated.value = true;
    if (recentlyUpdatedTimer !== null) {
      window.clearTimeout(recentlyUpdatedTimer);
    }
    recentlyUpdatedTimer = window.setTimeout(() => {
      recentlyUpdatedTimer = null;
      recentlyUpdated.value = false;
    }, RECENTLY_UPDATED_DURATION_MS);
  }

  function setOfflineNotice(kind: OfflineNoticeKind, message: string): void {
    offlineNotice.value = {
      kind,
      message: snapshot.value !== null ? `${message} Showing last known snapshot.` : message,
    };
  }

  async function fetchSnapshot(
    force = false,
    options: { waitForServer?: boolean } = {},
  ): Promise<void> {
    if (fetchInFlight) {
      return;
    }
    fetchInFlight = true;
    clearPollTimer();
    nextRefreshAtMs.value = null;
    if (snapshot.value !== null) {
      clientState.value = 'refreshing';
    }
    refreshCooldownNotice.value = null;

    let serverStillRefreshing = false;

    try {
      let response: Response;
      if (force) {
        response = await fetchFn('/api/refresh', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
        });
        if (response.status === 429) {
          const errBody = (await response.json().catch(() => ({}))) as {
            retryAfterSeconds?: number;
            error?: string;
          };
          refreshCooldownNotice.value =
            errBody.error ??
            `Refresh cooldown active. Try again in ${errBody.retryAfterSeconds ?? 10}s.`;
          offlineNotice.value = null;
          clientState.value = 'live';
          return;
        }
      } else {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (!snapshot.value || snapshot.value.partial) {
          headers['x-ghcc-progressive'] = '1';
        }
        if (etag.value) {
          headers['If-None-Match'] = etag.value;
        }
        const endpoint = options.waitForServer ? '/api/snapshot?wait=1' : '/api/snapshot';
        response = await fetchFn(endpoint, { method: 'GET', headers });
      }

      if (response.status === 304) {
        offlineNotice.value = null;
        clientState.value = 'live';
        nowMs.value = Date.now();
        return;
      }

      if (!response.ok) {
        if (response.status === 429) {
          setOfflineNotice(
            'rate-limited',
            'GitHub rate limit reached — polling retries automatically until the limit resets.',
          );
        } else if (response.status >= 500) {
          setOfflineNotice('server-error', `ghcc server error (HTTP ${response.status}).`);
        } else {
          setOfflineNotice('server-error', `Dashboard server returned HTTP ${response.status}.`);
        }
        clientState.value = 'offline';
        return;
      }

      const previousFetchedAt = snapshot.value?.fetchedAt ?? null;
      const data = (await response.json()) as SnapshotResponse;
      const nextEtag = response.headers.get('etag');
      if (nextEtag) {
        etag.value = nextEtag;
      }
      if (force) {
        detailCache.clear();
        checkSummaryStates.value = {};
      }
      serverStillRefreshing =
        !force &&
        response.headers.get('x-ghcc-refreshing') === '1' &&
        (!options.waitForServer || data.partial === true);

      snapshot.value = data;
      offlineNotice.value = null;
      clientState.value = serverStillRefreshing ? 'refreshing' : 'live';
      nowMs.value = Date.now();
      if (
        !serverStillRefreshing &&
        previousFetchedAt !== null &&
        data.fetchedAt !== previousFetchedAt
      ) {
        markRecentlyUpdated();
      }
      if (data.partial) return;
      reconcileSyncStates(data);
      reconcileDraftStates(data);
      reconcileMergeStates(data);
      reconcileRerunStates(data);
      reconcileOpenInspector(data, force);
      announceSnapshot(data);
    } catch {
      setOfflineNotice('unreachable', 'Local ghcc server is unreachable.');
      clientState.value = 'offline';
    } finally {
      fetchInFlight = false;
      if (!unmounted) {
        if (pendingRefreshAfterSync) {
          pendingRefreshAfterSync = false;
          void fetchSnapshot(false);
        } else if (serverStillRefreshing) {
          void fetchSnapshot(false, { waitForServer: true });
        } else {
          scheduleNextPoll();
        }
      }
    }
  }

  let syncRefreshTimer: number | null = null;

  function schedulePostSyncRefresh(): void {
    if (typeof window === 'undefined') {
      return;
    }
    if (syncRefreshTimer !== null) {
      window.clearTimeout(syncRefreshTimer);
    }
    syncRefreshTimer = window.setTimeout(() => {
      syncRefreshTimer = null;
      if (fetchInFlight) {
        pendingRefreshAfterSync = true;
      } else {
        void fetchSnapshot(false);
      }
    }, syncRefreshDelayMs);
  }

  async function syncPullRequest(pr: PrView): Promise<void> {
    const current = getSyncState(pr.key);
    if (current.status === 'syncing' || current.status === 'synced') {
      return;
    }

    setSyncState(
      pr.key,
      transitionPrSyncState(current, { type: 'SYNC_REQUEST', headRefOid: pr.headRefOid }),
    );

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/update-branch`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(pr.headRefOid ? { expectedHeadSha: pr.headRefOid } : {}),
        },
      );

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to synchronize branch (HTTP ${response.status})`);
      }

      const data = (await response.json()) as UpdateBranchResponse;
      detailCache.delete(pr.key);
      setSyncState(
        pr.key,
        transitionPrSyncState(getSyncState(pr.key), {
          type: 'SYNC_ACCEPTED',
          headRefOid: pr.headRefOid,
          message: data.message,
        }),
      );
      announcement.value = `Synchronized ${pr.key} with ${pr.baseRefName}.`;
      schedulePostSyncRefresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to synchronize branch';
      setSyncState(
        pr.key,
        transitionPrSyncState(getSyncState(pr.key), {
          type: 'SYNC_FAILED',
          headRefOid: pr.headRefOid,
          error: message,
        }),
      );
      announcement.value = `Failed to synchronize ${pr.key}: ${message}`;
    }
  }

  async function rerunPullChecks(
    pr: PrView,
    options: { jobId?: number; runId?: number } = {},
  ): Promise<boolean> {
    const current = getRerunState(pr.key);
    const jobId = options.jobId ?? null;
    if (current.status === 'rerunning') {
      return false;
    }
    if (
      current.status === 'queued' &&
      current.headRefOid === pr.headRefOid &&
      current.jobId === jobId
    ) {
      return false;
    }

    setRerunState(
      pr.key,
      transitionPrRerunState(current, {
        type: 'RERUN_REQUEST',
        headRefOid: pr.headRefOid,
        jobId,
      }),
    );

    try {
      const payload: { expectedHeadSha?: string; jobId?: number; runId?: number } = {};
      if (options.jobId !== undefined) {
        payload.jobId = options.jobId;
      } else if (options.runId !== undefined) {
        payload.runId = options.runId;
      } else if (pr.headRefOid) {
        payload.expectedHeadSha = pr.headRefOid;
      }

      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/rerun-failed`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to re-run checks (HTTP ${response.status})`);
      }

      const data = (await response.json()) as RerunFailedChecksResponse;
      detailCache.delete(pr.key);
      setRerunState(
        pr.key,
        transitionPrRerunState(getRerunState(pr.key), {
          type: 'RERUN_ACCEPTED',
          headRefOid: pr.headRefOid,
          jobId,
          message: data.message,
        }),
      );
      announcement.value = `${data.message} (${pr.key})`;
      schedulePostSyncRefresh();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to re-run failed checks';
      setRerunState(
        pr.key,
        transitionPrRerunState(getRerunState(pr.key), {
          type: 'RERUN_FAILED',
          headRefOid: pr.headRefOid,
          jobId,
          error: message,
        }),
      );
      announcement.value = `Failed to re-run checks on ${pr.key}: ${message}`;
      return false;
    }
  }

  async function loadCheckSummary(
    pr: PrView,
    checkRunId: number,
    options: { isActionsJob?: boolean; force?: boolean } = {},
  ): Promise<void> {
    const key = checkSummaryKey(pr.key, checkRunId);
    const existing = checkSummaryStates.value[key] ?? IDLE_CHECK_SUMMARY_STATE;
    if (existing.status === 'loading') {
      return;
    }
    if (!options.force && existing.status === 'ready') {
      return;
    }

    checkSummaryStates.value = {
      ...checkSummaryStates.value,
      [key]: { status: 'loading' },
    };

    try {
      const qs = options.isActionsJob ? '?actions=1' : '';
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/checks/${checkRunId}/summary${qs}`,
        { headers: { Accept: 'application/json' } },
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to load check summary (HTTP ${response.status})`);
      }
      const summary = (await response.json()) as CheckSummaryResponse;
      checkSummaryStates.value = {
        ...checkSummaryStates.value,
        [key]: { status: 'ready', summary },
      };
    } catch (error) {
      checkSummaryStates.value = {
        ...checkSummaryStates.value,
        [key]: {
          status: 'error',
          error: error instanceof Error ? error.message : 'Failed to load check summary',
        },
      };
    }
  }

  function getTriageState(prKey: string): PrTriageState {
    return triageStates.value[prKey] ?? IDLE_PR_TRIAGE_STATE;
  }

  function setTriageState(prKey: string, next: PrTriageState): void {
    if (next.status === 'idle') {
      if (!(prKey in triageStates.value)) {
        return;
      }
      const copy = { ...triageStates.value };
      delete copy[prKey];
      triageStates.value = copy;
      return;
    }
    triageStates.value = {
      ...triageStates.value,
      [prKey]: next,
    };
  }

  async function updatePullTriage(
    pr: PrView,
    action: TriageAction,
    condition?: SnoozeCondition,
  ): Promise<boolean> {
    const current = getTriageState(pr.key);
    if (current.status === 'saving') {
      return false;
    }

    setTriageState(pr.key, transitionPrTriageState(current, { type: 'TRIAGE_REQUEST', action }));

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/triage`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(
            action === 'snooze' && condition ? { action, condition } : { action },
          ),
        },
      );

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to update triage state (HTTP ${response.status})`);
      }

      const data = (await response.json()) as UpdateTriageResponse;
      setTriageState(
        pr.key,
        transitionPrTriageState(getTriageState(pr.key), { type: 'TRIAGE_SUCCEEDED' }),
      );

      if (snapshot.value) {
        const updatedPulls = snapshot.value.pullRequests.map((item) =>
          item.key === pr.key ? { ...item, triage: data.triage } : item,
        );
        snapshot.value = {
          ...snapshot.value,
          pullRequests: sortPullsPinnedFirst(updatedPulls),
        };
      }

      const actionLabel =
        action === 'pin'
          ? `Pinned ${pr.key}.`
          : action === 'unpin'
            ? `Unpinned ${pr.key}.`
            : action === 'snooze'
              ? `Snoozed ${pr.key}.`
              : `Unsnoozed ${pr.key}.`;
      announcement.value = actionLabel;
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update triage state';
      setTriageState(
        pr.key,
        transitionPrTriageState(getTriageState(pr.key), {
          type: 'TRIAGE_FAILED',
          error: message,
        }),
      );
      announcement.value = `Failed to update triage state for ${pr.key}: ${message}`;
      return false;
    }
  }

  function getReviewSubmitState(prKey: string): PrReviewSubmitState {
    return reviewSubmitStates.value[prKey] ?? IDLE_PR_REVIEW_SUBMIT_STATE;
  }

  function setReviewSubmitState(prKey: string, next: PrReviewSubmitState): void {
    if (next.status === 'idle') {
      if (!(prKey in reviewSubmitStates.value)) {
        return;
      }
      const copy = { ...reviewSubmitStates.value };
      delete copy[prKey];
      reviewSubmitStates.value = copy;
      return;
    }
    reviewSubmitStates.value = {
      ...reviewSubmitStates.value,
      [prKey]: next,
    };
  }

  async function submitPullReview(pr: PrView, event: ReviewEvent, body?: string): Promise<boolean> {
    const current = getReviewSubmitState(pr.key);
    if (current.status === 'submitting') {
      return false;
    }
    setReviewSubmitState(
      pr.key,
      transitionPrReviewSubmitState(current, { type: 'SUBMIT_REQUEST', event }),
    );

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/review`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ event, ...(body?.trim() ? { body: body.trim() } : {}) }),
        },
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to submit review (HTTP ${response.status})`);
      }
      const data = (await response.json()) as SubmitReviewResponse;
      const label =
        data.event === 'APPROVE'
          ? 'Approved pull request.'
          : data.event === 'REQUEST_CHANGES'
            ? 'Requested changes.'
            : 'Posted review comment.';
      detailCache.delete(pr.key);
      setReviewSubmitState(
        pr.key,
        transitionPrReviewSubmitState(getReviewSubmitState(pr.key), {
          type: 'SUBMIT_SUCCEEDED',
          event: data.event,
          message: label,
        }),
      );
      announcement.value = `${label} (${pr.key})`;
      if (inspector.value.status !== 'closed' && inspector.value.key === pr.key) {
        void openInspector(pr, { force: true, preserveExisting: true });
      }
      if (fetchInFlight) {
        pendingRefreshAfterSync = true;
      } else {
        void fetchSnapshot(false);
      }
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to submit review';
      setReviewSubmitState(
        pr.key,
        transitionPrReviewSubmitState(getReviewSubmitState(pr.key), {
          type: 'SUBMIT_FAILED',
          event,
          error: message,
        }),
      );
      announcement.value = `Failed to submit review on ${pr.key}: ${message}`;
      return false;
    }
  }

  function setThreadActionState(threadId: string, next: ThreadActionState): void {
    if (next.status === 'idle') {
      if (!(threadId in threadActionStates.value)) {
        return;
      }
      const copy = { ...threadActionStates.value };
      delete copy[threadId];
      threadActionStates.value = copy;
      return;
    }
    threadActionStates.value = {
      ...threadActionStates.value,
      [threadId]: next,
    };
  }

  async function replyToPullThread(pr: PrView, threadId: string, body: string): Promise<boolean> {
    const existing = threadActionStates.value[threadId] ?? IDLE_THREAD_ACTION_STATE;
    if (existing.status === 'replying' || existing.status === 'resolving') {
      return false;
    }
    setThreadActionState(threadId, { status: 'replying' });

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/threads/${encodeURIComponent(threadId)}/reply`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ body: body.trim() }),
        },
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to reply to thread (HTTP ${response.status})`);
      }
      const data = (await response.json()) as ThreadReplyResponse;
      detailCache.delete(pr.key);
      setThreadActionState(threadId, IDLE_THREAD_ACTION_STATE);

      if (inspector.value.status === 'open' && inspector.value.key === pr.key) {
        const nextThreads = (inspector.value.detail.reviewThreads ?? []).map((t) =>
          t.id === threadId ? { ...t, comments: [...t.comments, data.comment] } : t,
        );
        inspector.value = {
          ...inspector.value,
          detail: { ...inspector.value.detail, reviewThreads: nextThreads },
        };
      }
      announcement.value = `Replied to review thread on ${pr.key}.`;
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to reply to thread';
      setThreadActionState(threadId, { status: 'error', error: message });
      announcement.value = `Failed to reply on ${pr.key}: ${message}`;
      return false;
    }
  }

  async function togglePullThreadResolved(
    pr: PrView,
    threadId: string,
    resolved: boolean,
  ): Promise<boolean> {
    const existing = threadActionStates.value[threadId] ?? IDLE_THREAD_ACTION_STATE;
    if (existing.status === 'replying' || existing.status === 'resolving') {
      return false;
    }
    setThreadActionState(threadId, { status: 'resolving' });

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/threads/${encodeURIComponent(threadId)}/resolve`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ resolved }),
        },
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to update thread (HTTP ${response.status})`);
      }
      const data = (await response.json()) as ThreadResolveResponse;
      detailCache.delete(pr.key);
      setThreadActionState(threadId, IDLE_THREAD_ACTION_STATE);

      if (inspector.value.status === 'open' && inspector.value.key === pr.key) {
        const nextThreads = (inspector.value.detail.reviewThreads ?? []).map((t) =>
          t.id === threadId ? { ...t, isResolved: data.isResolved } : t,
        );
        const unresolvedCount = nextThreads.filter((t) => !t.isResolved).length;
        inspector.value = {
          ...inspector.value,
          detail: { ...inspector.value.detail, reviewThreads: nextThreads },
        };
        if (snapshot.value) {
          snapshot.value = {
            ...snapshot.value,
            pullRequests: snapshot.value.pullRequests.map((item) =>
              item.key === pr.key ? { ...item, unresolvedThreadCount: unresolvedCount } : item,
            ),
          };
        }
      }
      announcement.value = data.isResolved
        ? `Resolved review thread on ${pr.key}.`
        : `Reopened review thread on ${pr.key}.`;
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update thread';
      setThreadActionState(threadId, { status: 'error', error: message });
      announcement.value = `Failed to update thread on ${pr.key}: ${message}`;
      return false;
    }
  }

  async function loadRepoReviewers(owner: string, repo: string, force = false): Promise<void> {
    const repoKey = `${owner}/${repo}`;
    const existing = repoReviewersStates.value[repoKey] ?? IDLE_REPO_REVIEWERS_STATE;
    if (existing.status === 'loading') {
      return;
    }
    if (
      !force &&
      existing.status === 'ready' &&
      Date.now() - existing.fetchedAtMs < REPO_LABELS_TTL_MS
    ) {
      return;
    }

    repoReviewersStates.value = {
      ...repoReviewersStates.value,
      [repoKey]: { status: 'loading' },
    };

    try {
      const response = await fetchFn(
        `/api/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/reviewers`,
        { headers: { Accept: 'application/json' } },
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to load reviewers (HTTP ${response.status})`);
      }
      const data = (await response.json()) as RepoReviewersResponse;
      repoReviewersStates.value = {
        ...repoReviewersStates.value,
        [repoKey]: { status: 'ready', reviewers: data.reviewers, fetchedAtMs: Date.now() },
      };
    } catch (error) {
      repoReviewersStates.value = {
        ...repoReviewersStates.value,
        [repoKey]: {
          status: 'error',
          error: error instanceof Error ? error.message : 'Failed to load repository reviewers',
        },
      };
    }
  }

  async function updatePullReviewers(
    pr: PrView,
    changes: {
      addUsers?: string[];
      removeUsers?: string[];
      addTeams?: string[];
      removeTeams?: string[];
    },
  ): Promise<boolean> {
    const existing = prReviewersStates.value[pr.key] ?? IDLE_PR_REVIEWERS_STATE;
    if (existing.status === 'saving') {
      return false;
    }
    prReviewersStates.value = {
      ...prReviewersStates.value,
      [pr.key]: { status: 'saving' },
    };

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/reviewers`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(changes),
        },
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to update reviewers (HTTP ${response.status})`);
      }
      (await response.json()) as UpdateReviewersResponse;
      detailCache.delete(pr.key);
      const copy = { ...prReviewersStates.value };
      delete copy[pr.key];
      prReviewersStates.value = copy;

      if (inspector.value.status !== 'closed' && inspector.value.key === pr.key) {
        void openInspector(pr, { force: true, preserveExisting: true });
      }
      announcement.value = `Updated reviewers on ${pr.key}.`;
      if (fetchInFlight) {
        pendingRefreshAfterSync = true;
      } else {
        void fetchSnapshot(false);
      }
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update reviewers';
      prReviewersStates.value = {
        ...prReviewersStates.value,
        [pr.key]: { status: 'error', error: message },
      };
      announcement.value = `Failed to update reviewers on ${pr.key}: ${message}`;
      return false;
    }
  }

  async function loadPresets(): Promise<void> {
    try {
      const response = await fetchFn('/api/presets', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return;
      }
      const data = (await response.json()) as PresetsResponse;
      if (Array.isArray(data?.presets)) {
        savedPresets.value = data.presets;
      }
    } catch {
      // Presets are optional local convenience state; ignore transient load failure.
    }
  }

  async function saveFilterPreset(
    name: string,
    filters: SavedFilterPreset['filters'],
  ): Promise<boolean> {
    if (presetsSaving.value) {
      return false;
    }
    presetsSaving.value = true;
    presetsError.value = null;
    try {
      const response = await fetchFn('/api/presets', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, filters }),
      });
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to save preset (HTTP ${response.status})`);
      }
      const data = (await response.json()) as { presets: SavedFilterPreset[] };
      if (Array.isArray(data?.presets)) {
        savedPresets.value = data.presets;
      }
      announcement.value = `Saved filter preset "${name}".`;
      return true;
    } catch (error) {
      presetsError.value = error instanceof Error ? error.message : 'Failed to save preset';
      return false;
    } finally {
      presetsSaving.value = false;
    }
  }

  async function deleteFilterPreset(id: string): Promise<boolean> {
    presetsError.value = null;
    try {
      const response = await fetchFn('/api/presets', {
        method: 'DELETE',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to delete preset (HTTP ${response.status})`);
      }
      const data = (await response.json()) as { presets: SavedFilterPreset[] };
      if (Array.isArray(data?.presets)) {
        savedPresets.value = data.presets;
      }
      announcement.value = 'Deleted filter preset.';
      return true;
    } catch (error) {
      presetsError.value = error instanceof Error ? error.message : 'Failed to delete preset';
      return false;
    }
  }

  async function togglePullDraft(pr: PrView, nextDraft?: boolean): Promise<boolean> {
    const targetDraft = nextDraft ?? !pr.isDraft;
    const current = getDraftState(pr.key);
    if (current.status === 'updating' || targetDraft === pr.isDraft) {
      return false;
    }

    setDraftState(pr.key, transitionPrDraftState(current, { type: 'TOGGLE_REQUEST', targetDraft }));

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/draft`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ draft: targetDraft }),
        },
      );

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to update draft state (HTTP ${response.status})`);
      }

      const data = (await response.json()) as ToggleDraftResponse;
      detailCache.delete(pr.key);
      setDraftState(
        pr.key,
        transitionPrDraftState(getDraftState(pr.key), { type: 'TOGGLE_SUCCEEDED' }),
      );

      if (snapshot.value) {
        snapshot.value = {
          ...snapshot.value,
          pullRequests: snapshot.value.pullRequests.map((item) =>
            item.key === pr.key ? { ...item, isDraft: data.isDraft } : item,
          ),
        };
      }

      announcement.value = data.isDraft
        ? `Converted ${pr.key} to draft.`
        : `Marked ${pr.key} ready for review.`;

      if (inspector.value.status !== 'closed' && inspector.value.key === pr.key) {
        void openInspector(
          { ...pr, isDraft: data.isDraft },
          { force: true, preserveExisting: true },
        );
      }

      if (fetchInFlight) {
        pendingRefreshAfterSync = true;
      } else {
        void fetchSnapshot(false);
      }

      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update draft state';
      setDraftState(
        pr.key,
        transitionPrDraftState(getDraftState(pr.key), {
          type: 'TOGGLE_FAILED',
          targetDraft,
          error: message,
        }),
      );
      announcement.value = `Failed to update draft state for ${pr.key}: ${message}`;
      return false;
    }
  }

  async function mergePullRequest(
    pr: PrView,
    mergeMethod: MergeMethod = 'squash',
  ): Promise<boolean> {
    const current = getMergeState(pr.key);
    if (current.status === 'merging' || current.status === 'merged') {
      return false;
    }

    setMergeState(pr.key, transitionPrMergeState(current, { type: 'MERGE_REQUEST', mergeMethod }));

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/merge`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            mergeMethod,
            ...(pr.headRefOid ? { expectedHeadSha: pr.headRefOid } : {}),
          }),
        },
      );

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Failed to merge pull request (HTTP ${response.status})`);
      }

      const data = (await response.json()) as MergePullResponse;
      detailCache.delete(pr.key);
      shipRadarState.value = IDLE_SHIP_RADAR_STATE;
      setMergeState(
        pr.key,
        transitionPrMergeState(getMergeState(pr.key), {
          type: 'MERGE_SUCCEEDED',
          mergeMethod: data.mergeMethod,
          sha: data.sha,
          message: data.message,
        }),
      );

      if (snapshot.value) {
        const remaining = snapshot.value.pullRequests.filter((item) => item.key !== pr.key);
        const counts = {
          needsMe: remaining.filter((item) => item.bucket === 'needs-me').length,
          ready: remaining.filter((item) => item.bucket === 'ready').length,
          waiting: remaining.filter((item) => item.bucket === 'waiting').length,
          draft: remaining.filter((item) => item.bucket === 'draft').length,
        };
        snapshot.value = {
          ...snapshot.value,
          counts,
          pullRequests: remaining,
        };
      }

      if (inspector.value.status !== 'closed' && inspector.value.key === pr.key) {
        closeInspector();
      }

      const methodLabel = data.mergeMethod === 'merge' ? 'merge commit' : 'squash and merge';
      announcement.value = `Merged ${pr.key} (${methodLabel}).`;

      if (fetchInFlight) {
        pendingRefreshAfterSync = true;
      } else {
        void fetchSnapshot(false);
      }

      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to merge pull request';
      setMergeState(
        pr.key,
        transitionPrMergeState(getMergeState(pr.key), {
          type: 'MERGE_FAILED',
          mergeMethod,
          error: message,
        }),
      );
      announcement.value = `Failed to merge ${pr.key}: ${message}`;
      return false;
    }
  }

  async function openInspector(
    pr: PrView,
    options: { force?: boolean; preserveExisting?: boolean } = {},
  ): Promise<void> {
    const fingerprint = getPrDetailFingerprint(pr);
    const cached = detailCache.get(pr.key);
    const isCacheFresh =
      !options.force &&
      cached !== undefined &&
      cached.fingerprint === fingerprint &&
      Date.now() - cached.fetchedAtMs < DETAIL_CACHE_TTL_MS;

    if (isCacheFresh) {
      inspectorRequestId++;
      inspector.value = { status: 'open', key: pr.key, detail: cached.detail, error: null };
      return;
    }

    const requestId = ++inspectorRequestId;
    const keepExistingDetail =
      Boolean(options.preserveExisting) &&
      inspector.value.status === 'open' &&
      inspector.value.key === pr.key;

    if (!keepExistingDetail) {
      inspector.value = { status: 'loading', key: pr.key, detail: null, error: null };
    }

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}`,
        { headers: { Accept: 'application/json' } },
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errBody.error ?? `Failed to load pull request detail (HTTP ${response.status})`,
        );
      }
      const detail = (await response.json()) as PrDetailResponse;
      detailCache.set(pr.key, { fetchedAtMs: Date.now(), fingerprint, detail });
      // Guard against stale async completion if user switched PR or closed inspector.
      if (
        inspectorRequestId === requestId &&
        inspector.value.status !== 'closed' &&
        inspector.value.key === pr.key
      ) {
        inspector.value = { status: 'open', key: pr.key, detail, error: null };
      }
    } catch (error) {
      if (
        inspectorRequestId === requestId &&
        !keepExistingDetail &&
        inspector.value.status === 'loading' &&
        inspector.value.key === pr.key
      ) {
        inspector.value = {
          status: 'error',
          key: pr.key,
          detail: null,
          error: error instanceof Error ? error.message : 'Failed to load PR details',
        };
      }
    }
  }

  function closeInspector(): void {
    inspectorRequestId++;
    inspector.value = { status: 'closed', key: null, detail: null, error: null };
  }

  function setPollIntervalMs(ms: number): void {
    pollIntervalMs.value = Math.max(MIN_POLL_INTERVAL_MS, ms);
    if (fetchInFlight || isDocumentHidden()) {
      return;
    }
    const fetchedMs = snapshot.value?.fetchedAt ? Date.parse(snapshot.value.fetchedAt) : NaN;
    if (Number.isFinite(fetchedMs) && Date.now() - fetchedMs >= pollIntervalMs.value) {
      void fetchSnapshot(false);
      return;
    }
    scheduleNextPoll();
  }

  let pollTimer: number | null = null;
  let clockTimer: number | null = null;

  function isDocumentHidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  function clearPollTimer(): void {
    if (typeof window !== 'undefined' && pollTimer !== null) {
      window.clearTimeout(pollTimer);
    }
    pollTimer = null;
  }

  function scheduleNextPoll(): void {
    clearPollTimer();
    if (typeof window === 'undefined' || isDocumentHidden() || fetchInFlight) {
      nextRefreshAtMs.value = null;
      return;
    }
    const currentMs = Date.now();
    const fetchedMs = snapshot.value?.fetchedAt ? Date.parse(snapshot.value.fetchedAt) : NaN;
    const serverState = snapshot.value?.state;
    const canAlignToFetchedAt =
      Number.isFinite(fetchedMs) &&
      serverState !== 'rate-limited' &&
      serverState !== 'auth-error' &&
      serverState !== 'fatal' &&
      fetchedMs + pollIntervalMs.value > currentMs;

    const targetMs = canAlignToFetchedAt
      ? fetchedMs + pollIntervalMs.value
      : currentMs + pollIntervalMs.value;
    const delayMs = Math.max(1_000, targetMs - currentMs);
    nextRefreshAtMs.value = currentMs + delayMs;
    pollTimer = window.setTimeout(() => {
      pollTimer = null;
      if (!isDocumentHidden()) {
        void fetchSnapshot(false);
      }
    }, delayMs);
  }

  function onVisibilityChange(): void {
    if (isDocumentHidden()) {
      clearPollTimer();
      nextRefreshAtMs.value = null;
      return;
    }
    const currentMs = Date.now();
    nowMs.value = currentMs;
    const fetchedMs = snapshot.value?.fetchedAt ? Date.parse(snapshot.value.fetchedAt) : NaN;
    const minAgeMs = Math.min(pollIntervalMs.value, TAB_FOCUS_REFRESH_MIN_AGE_MS);
    if (!Number.isFinite(fetchedMs) || currentMs - fetchedMs >= minAgeMs) {
      void fetchSnapshot(false);
    } else {
      scheduleNextPoll();
    }
  }

  function onOnline(): void {
    if (!isDocumentHidden()) {
      void fetchSnapshot(false);
    }
  }

  function onOffline(): void {
    clearPollTimer();
    nextRefreshAtMs.value = null;
    clientState.value = 'offline';
    setOfflineNotice('unreachable', 'Browser is offline — waiting for network connection.');
  }

  async function togglePullAutoMerge(
    pr: PrView,
    enabled: boolean,
    mergeMethod: MergeMethod = 'squash',
  ): Promise<boolean> {
    const current = autoMergeStates.value[pr.key] ?? IDLE_PR_AUTO_MERGE_STATE;
    if (current.status === 'updating') {
      return false;
    }
    autoMergeStates.value = {
      ...autoMergeStates.value,
      [pr.key]: { status: 'updating', targetEnabled: enabled },
    };
    announcement.value = enabled
      ? `Arming auto-merge for ${pr.key}...`
      : `Disarming auto-merge for ${pr.key}...`;

    try {
      const response = await fetchFn(
        `/api/pull/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/${pr.number}/auto-merge`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            enabled,
            mergeMethod,
            ...(enabled && /^[0-9a-f]{40}$/i.test(pr.headRefOid)
              ? { expectedHeadSha: pr.headRefOid }
              : {}),
          }),
        },
      );
      const data = (await response.json().catch(() => null)) as {
        autoMerge?: boolean;
        autoMergeMethod?: string | null;
        error?: string;
      } | null;

      if (!response.ok) {
        const msg = data?.error ?? `Auto-merge update failed (HTTP ${response.status})`;
        autoMergeStates.value = {
          ...autoMergeStates.value,
          [pr.key]: { status: 'error', error: msg },
        };
        announcement.value = `Auto-merge failed for ${pr.key}: ${msg}`;
        return false;
      }

      const nextEnabled = data?.autoMerge ?? enabled;
      const nextMethod = data?.autoMergeMethod ?? (nextEnabled ? mergeMethod.toUpperCase() : null);

      if (snapshot.value) {
        snapshot.value = {
          ...snapshot.value,
          pullRequests: snapshot.value.pullRequests.map((item) =>
            item.key === pr.key
              ? { ...item, autoMerge: nextEnabled, autoMergeMethod: nextMethod }
              : item,
          ),
        };
      }

      autoMergeStates.value = {
        ...autoMergeStates.value,
        [pr.key]: IDLE_PR_AUTO_MERGE_STATE,
      };
      announcement.value = nextEnabled
        ? `Armed auto-merge on ${pr.key}.`
        : `Disarmed auto-merge on ${pr.key}.`;
      detailCache.delete(pr.key);
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Auto-merge request failed';
      autoMergeStates.value = {
        ...autoMergeStates.value,
        [pr.key]: { status: 'error', error: msg },
      };
      announcement.value = `Auto-merge failed for ${pr.key}: ${msg}`;
      return false;
    }
  }

  async function loadShipRadar(force = false): Promise<void> {
    if (shipRadarState.value.status === 'loading') {
      return;
    }
    if (
      !force &&
      shipRadarState.value.status === 'ready' &&
      Date.now() - shipRadarState.value.fetchedAtMs < SHIP_RADAR_CLIENT_TTL_MS
    ) {
      return;
    }
    shipRadarState.value = { status: 'loading' };
    try {
      const response = await fetchFn(force ? '/api/ship-radar?force=1' : '/api/ship-radar');
      const data = (await response.json().catch(() => null)) as
        | (ShipRadarResponse & { error?: string })
        | null;
      if (!response.ok || !data || !Array.isArray(data.repositories)) {
        shipRadarState.value = {
          status: 'error',
          error: data?.error ?? `Failed to load ship radar (HTTP ${response.status})`,
        };
        return;
      }
      shipRadarState.value = { status: 'ready', data, fetchedAtMs: Date.now() };
    } catch (error) {
      shipRadarState.value = {
        status: 'error',
        error: error instanceof Error ? error.message : 'Failed to load ship radar',
      };
    }
  }

  onMounted(() => {
    void fetchSnapshot(false);
    void loadPresets();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
    }
    clockTimer = window.setInterval(() => {
      if (!isDocumentHidden()) {
        nowMs.value = Date.now();
      }
    }, 1_000);
  });

  onUnmounted(() => {
    unmounted = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    }
    clearPollTimer();
    if (typeof window !== 'undefined') {
      if (clockTimer !== null) {
        window.clearInterval(clockTimer);
      }
      if (syncRefreshTimer !== null) {
        window.clearTimeout(syncRefreshTimer);
      }
      if (recentlyUpdatedTimer !== null) {
        window.clearTimeout(recentlyUpdatedTimer);
      }
    }
  });

  return {
    clientState,
    snapshot,
    nowMs,
    nextRefreshAtMs,
    recentlyUpdated,
    pollIntervalMs,
    isStale,
    offlineNotice,
    refreshCooldownNotice,
    announcement,
    inspector,
    syncStates,
    draftStates,
    autoMergeStates,
    mergeStates,
    repoLabelsStates,
    labelStates,
    rerunStates,
    checkSummaryStates,
    triageStates,
    reviewSubmitStates,
    threadActionStates,
    repoReviewersStates,
    prReviewersStates,
    savedPresets,
    presetsSaving,
    presetsError,
    shipRadarState,
    fetchSnapshot,
    loadShipRadar,
    syncPullRequest,
    rerunPullChecks,
    loadCheckSummary,
    updatePullTriage,
    submitPullReview,
    replyToPullThread,
    togglePullThreadResolved,
    loadRepoReviewers,
    updatePullReviewers,
    saveFilterPreset,
    deleteFilterPreset,
    togglePullDraft,
    togglePullAutoMerge,
    mergePullRequest,
    loadRepoLabels,
    updatePullLabels,
    openInspector,
    closeInspector,
    setPollIntervalMs,
  };
}
