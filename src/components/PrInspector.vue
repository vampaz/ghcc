<template>
  <aside
    v-if="mode === 'dialog'"
    ref="drawerRef"
    role="dialog"
    aria-modal="false"
    class="inspector-dialog"
    :class="{ open: isOpen }"
    :inert="!isOpen"
    aria-labelledby="inspector-title"
  >
    <div class="drawer-header">
      <div class="drawer-title-group">
        <span v-if="activePr" class="drawer-key mono-num">{{ activePr.key }}</span>
        <h2 id="inspector-title" ref="drawerTitleRef" tabindex="-1" class="drawer-title">
          {{ activePr?.title ?? 'Pull Request Inspector' }}
        </h2>
      </div>

      <div class="drawer-actions">
        <a
          v-if="activePr"
          :href="activePr.url"
          target="_blank"
          rel="noopener noreferrer"
          class="drawer-btn"
        >
          <span>GitHub</span>
          <CarbonIcon name="launch" :size="14" />
        </a>
        <button type="button" class="drawer-btn" @click="$emit('close')">
          <CarbonIcon name="close" :size="14" />
          <span>Close</span>
        </button>
      </div>
    </div>

    <div class="drawer-scroll app-scroll">
      <PrInspectorBody
        :pr="activePr"
        :inspector="activeInspector"
        :now-ms="nowMs"
        :viewer-login="viewerLogin"
        :resolved-theme="resolvedTheme"
        :sync-state="syncState"
        :draft-state="draftState"
        :auto-merge-state="autoMergeState"
        :merge-state="mergeState"
        :repo-labels-state="repoLabelsState"
        :label-state="labelState"
        :rerun-state="rerunState"
        :check-summary-states="checkSummaryStates"
        :triage-state="triageState"
        :review-submit-state="reviewSubmitState"
        :thread-action-states="threadActionStates"
        :repo-reviewers-state="repoReviewersState"
        :pr-reviewers-state="prReviewersState"
        :reviewer-load-by-login="reviewerLoadByLogin"
        :flaky-checks="flakyChecks"
        :mission-siblings="missionSiblings"
        :read-only="readOnly"
        @retry="$emit('retry', $event)"
        @sync="$emit('sync', $event)"
        @rerun-checks="(target, options) => $emit('rerun-checks', target, options)"
        @load-check-summary="
          (target, checkRunId, options) => $emit('load-check-summary', target, checkRunId, options)
        "
        @toggle-pin="$emit('toggle-pin', $event)"
        @snooze="(target, condition) => $emit('snooze', target, condition)"
        @unsnooze="$emit('unsnooze', $event)"
        @submit-review="(target, event, body) => $emit('submit-review', target, event, body)"
        @reply-thread="(target, threadId, body) => $emit('reply-thread', target, threadId, body)"
        @resolve-thread="
          (target, threadId, resolved) => $emit('resolve-thread', target, threadId, resolved)
        "
        @load-reviewers="$emit('load-reviewers', $event)"
        @retry-load-reviewers="$emit('retry-load-reviewers', $event)"
        @update-reviewers="(target, changes) => $emit('update-reviewers', target, changes)"
        @toggle-draft="(target, nextDraft) => $emit('toggle-draft', target, nextDraft)"
        @toggle-auto-merge="
          (target, enabled, method) => $emit('toggle-auto-merge', target, enabled, method)
        "
        @request-merge="(target, method) => $emit('request-merge', target, method)"
        @load-labels="$emit('load-labels', $event)"
        @retry-load-labels="$emit('retry-load-labels', $event)"
        @update-labels="(target, labels) => $emit('update-labels', target, labels)"
        @open-mermaid="$emit('open-mermaid', $event)"
        @select-pr="$emit('select-pr', $event)"
        @select-pr-key="$emit('select-pr-key', $event)"
      />
    </div>
  </aside>

  <section
    v-else-if="inspector.status !== 'closed' && pr"
    ref="inlineRef"
    role="dialog"
    aria-modal="true"
    class="inspector-inline"
    aria-labelledby="inspector-inline-title"
    @keydown="onInlineKeydown"
  >
    <div class="inline-header">
      <div class="inline-header-top">
        <span class="drawer-key mono-num" :title="pr.key">{{ pr.repo }}#{{ pr.number }}</span>
        <div class="drawer-actions">
          <a :href="pr.url" target="_blank" rel="noopener noreferrer" class="drawer-btn">
            <span>GitHub</span>
            <CarbonIcon name="launch" :size="14" />
          </a>
          <button type="button" class="drawer-btn" @click="$emit('close')">
            <CarbonIcon name="close" :size="14" />
            <span>Close</span>
          </button>
        </div>
      </div>
      <h2 id="inspector-inline-title" ref="inlineTitleRef" class="drawer-title" tabindex="-1">
        {{ pr.title }}
      </h2>
    </div>
    <div ref="inlineScrollRef" class="inline-scroll app-scroll">
      <PrInspectorBody
        :pr="pr"
        :inspector="inspector"
        :now-ms="nowMs"
        :viewer-login="viewerLogin"
        :resolved-theme="resolvedTheme"
        :sync-state="syncState"
        :draft-state="draftState"
        :auto-merge-state="autoMergeState"
        :merge-state="mergeState"
        :repo-labels-state="repoLabelsState"
        :label-state="labelState"
        :rerun-state="rerunState"
        :check-summary-states="checkSummaryStates"
        :triage-state="triageState"
        :review-submit-state="reviewSubmitState"
        :thread-action-states="threadActionStates"
        :repo-reviewers-state="repoReviewersState"
        :pr-reviewers-state="prReviewersState"
        :reviewer-load-by-login="reviewerLoadByLogin"
        :flaky-checks="flakyChecks"
        :mission-siblings="missionSiblings"
        :read-only="readOnly"
        @retry="$emit('retry', $event)"
        @sync="$emit('sync', $event)"
        @rerun-checks="(target, options) => $emit('rerun-checks', target, options)"
        @load-check-summary="
          (target, checkRunId, options) => $emit('load-check-summary', target, checkRunId, options)
        "
        @toggle-pin="$emit('toggle-pin', $event)"
        @snooze="(target, condition) => $emit('snooze', target, condition)"
        @unsnooze="$emit('unsnooze', $event)"
        @submit-review="(target, event, body) => $emit('submit-review', target, event, body)"
        @reply-thread="(target, threadId, body) => $emit('reply-thread', target, threadId, body)"
        @resolve-thread="
          (target, threadId, resolved) => $emit('resolve-thread', target, threadId, resolved)
        "
        @load-reviewers="$emit('load-reviewers', $event)"
        @retry-load-reviewers="$emit('retry-load-reviewers', $event)"
        @update-reviewers="(target, changes) => $emit('update-reviewers', target, changes)"
        @toggle-draft="(target, nextDraft) => $emit('toggle-draft', target, nextDraft)"
        @toggle-auto-merge="
          (target, enabled, method) => $emit('toggle-auto-merge', target, enabled, method)
        "
        @request-merge="(target, method) => $emit('request-merge', target, method)"
        @load-labels="$emit('load-labels', $event)"
        @retry-load-labels="$emit('retry-load-labels', $event)"
        @update-labels="(target, labels) => $emit('update-labels', target, labels)"
        @open-mermaid="$emit('open-mermaid', $event)"
        @select-pr="$emit('select-pr', $event)"
        @select-pr-key="$emit('select-pr-key', $event)"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import CarbonIcon from '@/components/CarbonIcon.vue';
import PrInspectorBody from '@/components/PrInspectorBody.vue';
import {
  IDLE_PR_AUTO_MERGE_STATE,
  IDLE_PR_DRAFT_STATE,
  IDLE_PR_LABELS_STATE,
  IDLE_PR_MERGE_STATE,
  IDLE_PR_RERUN_STATE,
  IDLE_PR_REVIEW_SUBMIT_STATE,
  IDLE_PR_REVIEWERS_STATE,
  IDLE_PR_SYNC_STATE,
  IDLE_PR_TRIAGE_STATE,
  IDLE_REPO_LABELS_STATE,
  IDLE_REPO_REVIEWERS_STATE,
  type CheckSummaryState,
  type InspectorState,
  type PrAutoMergeState,
  type PrDraftState,
  type PrLabelsState,
  type PrMergeState,
  type PrRerunState,
  type PrReviewersState,
  type PrReviewSubmitState,
  type PrSyncState,
  type PrTriageState,
  type RepoLabelsState,
  type RepoReviewersState,
  type ThreadActionState,
} from '@/composables/use-dashboard-state';
import type { ResolvedTheme } from '@/composables/use-theme';
import type {
  FlakyCheckSummary,
  MergeMethod,
  PrView,
  ReviewEvent,
  SnoozeCondition,
} from '@/types/pr';

interface Props {
  mode: 'dialog' | 'inline';
  pr: PrView | null;
  inspector: InspectorState;
  nowMs: number;
  viewerLogin?: string;
  resolvedTheme?: ResolvedTheme;
  syncState?: PrSyncState;
  draftState?: PrDraftState;
  autoMergeState?: PrAutoMergeState;
  mergeState?: PrMergeState;
  repoLabelsState?: RepoLabelsState;
  labelState?: PrLabelsState;
  rerunState?: PrRerunState;
  checkSummaryStates?: Record<string, CheckSummaryState>;
  triageState?: PrTriageState;
  reviewSubmitState?: PrReviewSubmitState;
  threadActionStates?: Record<string, ThreadActionState>;
  repoReviewersState?: RepoReviewersState;
  prReviewersState?: PrReviewersState;
  reviewerLoadByLogin?: Record<string, number>;
  flakyChecks?: FlakyCheckSummary[];
  missionSiblings?: PrView[];
  readOnly?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  viewerLogin: '',
  resolvedTheme: 'dark',
  syncState: () => IDLE_PR_SYNC_STATE,
  draftState: () => IDLE_PR_DRAFT_STATE,
  autoMergeState: () => IDLE_PR_AUTO_MERGE_STATE,
  mergeState: () => IDLE_PR_MERGE_STATE,
  repoLabelsState: () => IDLE_REPO_LABELS_STATE,
  labelState: () => IDLE_PR_LABELS_STATE,
  rerunState: () => IDLE_PR_RERUN_STATE,
  checkSummaryStates: () => ({}),
  triageState: () => IDLE_PR_TRIAGE_STATE,
  reviewSubmitState: () => IDLE_PR_REVIEW_SUBMIT_STATE,
  threadActionStates: () => ({}),
  repoReviewersState: () => IDLE_REPO_REVIEWERS_STATE,
  prReviewersState: () => IDLE_PR_REVIEWERS_STATE,
  reviewerLoadByLogin: () => ({}),
  flakyChecks: () => [],
  missionSiblings: () => [],
  readOnly: false,
});

defineEmits<{
  close: [];
  retry: [pr: PrView];
  sync: [pr: PrView];
  'rerun-checks': [pr: PrView, options?: { jobId?: number; runId?: number }];
  'load-check-summary': [
    pr: PrView,
    checkRunId: number,
    options?: { isActionsJob?: boolean; force?: boolean },
  ];
  'toggle-draft': [pr: PrView, nextDraft: boolean];
  'toggle-auto-merge': [pr: PrView, enabled: boolean, method: MergeMethod];
  'request-merge': [pr: PrView, method: MergeMethod];
  'load-labels': [pr: PrView];
  'retry-load-labels': [pr: PrView];
  'update-labels': [pr: PrView, labels: string[]];
  'toggle-pin': [pr: PrView];
  snooze: [pr: PrView, condition: SnoozeCondition];
  unsnooze: [pr: PrView];
  'submit-review': [pr: PrView, event: ReviewEvent, body?: string];
  'reply-thread': [pr: PrView, threadId: string, body: string];
  'resolve-thread': [pr: PrView, threadId: string, resolved: boolean];
  'load-reviewers': [pr: PrView];
  'retry-load-reviewers': [pr: PrView];
  'update-reviewers': [
    pr: PrView,
    changes: {
      addUsers?: string[];
      removeUsers?: string[];
      addTeams?: string[];
      removeTeams?: string[];
    },
  ];
  'open-mermaid': [source: string];
  'select-pr': [pr: PrView];
  'select-pr-key': [prKey: string];
}>();

const lastOpenPr = ref<PrView | null>(props.pr);
const lastOpenInspector = ref<InspectorState>(props.inspector);
const drawerRef = ref<HTMLElement | null>(null);
const drawerTitleRef = ref<HTMLHeadingElement | null>(null);
const inlineRef = ref<HTMLElement | null>(null);
const inlineTitleRef = ref<HTMLHeadingElement | null>(null);
const inlineScrollRef = ref<HTMLDivElement | null>(null);
let returnFocusEl: HTMLElement | null = null;
let inlineReturnFocusEl: HTMLElement | null = null;
let inlineRestoreOverflow: string | null = null;
let inlineRestorePaddingRight: string | null = null;

watch(
  () => [props.pr, props.inspector] as const,
  ([nextPr, nextInspector]) => {
    if (nextInspector.status !== 'closed') {
      lastOpenInspector.value = nextInspector;
      if (nextPr) {
        lastOpenPr.value = nextPr;
      }
    }
  },
  { immediate: true },
);

const inlineFocusKey = computed<string | null>(() => {
  if (props.mode !== 'inline' || props.inspector.status === 'closed' || !props.pr) {
    return null;
  }
  return props.inspector.key;
});

function focusInlineSheet(): void {
  if (!inlineFocusKey.value || typeof window === 'undefined') {
    return;
  }
  const active = document.activeElement;
  if (
    !inlineReturnFocusEl &&
    active instanceof HTMLElement &&
    active !== document.body &&
    !inlineRef.value?.contains(active)
  ) {
    inlineReturnFocusEl = active;
  }
  inlineTitleRef.value?.focus({ preventScroll: true });
  if (inlineScrollRef.value) {
    inlineScrollRef.value.scrollTop = 0;
  }
}

function unlockInlineScroll(): void {
  if (typeof document === 'undefined' || inlineRestoreOverflow === null) {
    return;
  }
  document.body.style.overflow = inlineRestoreOverflow;
  document.body.style.paddingRight = inlineRestorePaddingRight ?? '';
  inlineRestoreOverflow = null;
  inlineRestorePaddingRight = null;
}

function syncInlineScrollLock(): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (props.mode === 'inline' && props.inspector.status !== 'closed') {
    if (inlineRestoreOverflow === null) {
      inlineRestoreOverflow = document.body.style.overflow;
      inlineRestorePaddingRight = document.body.style.paddingRight;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = 'hidden';
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }
    }
    return;
  }
  unlockInlineScroll();
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function onInlineKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Tab' || !inlineRef.value) {
    return;
  }
  try {
    if (document.querySelector('[popover]:popover-open')) {
      return;
    }
  } catch {
    // Popover selector unsupported
  }
  const nodes = Array.from(
    inlineRef.value.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((el) => el.offsetParent !== null);
  if (nodes.length === 0) {
    event.preventDefault();
    return;
  }
  const first = nodes[0]!;
  const last = nodes[nodes.length - 1]!;
  const active = document.activeElement;
  const inside = active instanceof HTMLElement && inlineRef.value.contains(active);
  if (event.shiftKey && (active === first || !inside)) {
    event.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!event.shiftKey && (active === last || !inside)) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

function restoreInlineFocus(): void {
  if (props.mode !== 'inline' || typeof document === 'undefined') {
    return;
  }
  const active = document.activeElement;
  const shouldRestore =
    !active || active === document.body || Boolean(inlineRef.value?.contains(active));
  if (!shouldRestore) {
    return;
  }
  const opener = inlineReturnFocusEl;
  inlineReturnFocusEl = null;
  if (opener?.isConnected) {
    opener.focus({ preventScroll: true });
    return;
  }
  const lastKey = lastOpenPr.value?.key;
  const cardTrigger = lastKey
    ? document.querySelector<HTMLButtonElement>(`[data-pr-key="${CSS.escape(lastKey)}"]`)
    : null;
  if (cardTrigger && cardTrigger.isConnected) {
    cardTrigger.focus({ preventScroll: true });
    return;
  }
  document
    .querySelector<HTMLButtonElement>('.mobile-section-btn.active')
    ?.focus({ preventScroll: true });
}

onMounted(() => {
  focusInlineSheet();
});

watch(() => [props.mode, props.inspector.status] as const, syncInlineScrollLock, {
  immediate: true,
});

onBeforeUnmount(() => {
  restoreInlineFocus();
  unlockInlineScroll();
});

watch(
  () => props.inspector.status,
  (_next, prev) => {
    if (
      props.mode === 'inline' &&
      prev &&
      prev !== 'closed' &&
      props.inspector.status === 'closed'
    ) {
      restoreInlineFocus();
    }
  },
  { flush: 'post' },
);

watch(
  inlineFocusKey,
  (nextKey) => {
    if (nextKey) {
      focusInlineSheet();
    }
  },
  { flush: 'post' },
);

const isOpen = computed<boolean>(() => props.inspector.status !== 'closed');
const activePr = computed<PrView | null>(() => props.pr ?? lastOpenPr.value);
const activeInspector = computed<InspectorState>(() =>
  props.inspector.status !== 'closed' ? props.inspector : lastOpenInspector.value,
);

watch(
  () => [props.mode, isOpen.value] as const,
  ([mode, openNow], prev) => {
    if (mode !== 'dialog' || typeof document === 'undefined') {
      return;
    }
    const wasOpen = prev ? prev[1] : false;
    const wasDialog = prev ? prev[0] === 'dialog' : false;
    if (openNow && (!wasOpen || !wasDialog)) {
      const currentActive = document.activeElement;
      returnFocusEl =
        currentActive instanceof HTMLElement &&
        currentActive !== document.body &&
        !drawerRef.value?.contains(currentActive)
          ? currentActive
          : inlineReturnFocusEl;
      drawerTitleRef.value?.focus({ preventScroll: true });
    } else if (!openNow && wasOpen) {
      const active = document.activeElement;
      const shouldRestore =
        !active || active === document.body || Boolean(drawerRef.value?.contains(active));
      if (shouldRestore) {
        const lastKey = lastOpenPr.value?.key;
        const cardTrigger = lastKey
          ? document.querySelector<HTMLButtonElement>(`[data-pr-key="${CSS.escape(lastKey)}"]`)
          : null;
        if (
          lastKey &&
          returnFocusEl?.isConnected &&
          returnFocusEl.dataset.activityKey === lastKey
        ) {
          returnFocusEl.focus({ preventScroll: true });
        } else if (cardTrigger && cardTrigger.isConnected) {
          cardTrigger.focus({ preventScroll: true });
        } else if (returnFocusEl && returnFocusEl.isConnected) {
          returnFocusEl.focus({ preventScroll: true });
        }
      }
      inlineReturnFocusEl = null;
      returnFocusEl = null;
    }
  },
  { flush: 'post' },
);
</script>

<style scoped>
.inspector-dialog {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  inline-size: min(40rem, 48vw);
  max-inline-size: 100%;
  block-size: 100%;
  min-block-size: 0;
  border-inline-start: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: -8px 0 28px rgb(0 0 0 / 0.24);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
    translate 160ms cubic-bezier(0.22, 1, 0.36, 1),
    visibility 0s linear 160ms;
}

@media (prefers-reduced-motion: no-preference) {
  .inspector-dialog {
    translate: 100% 0;
  }
}

.inspector-dialog.open {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition:
    opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
    translate 160ms cubic-bezier(0.22, 1, 0.36, 1),
    visibility 0s linear 0s;
}

@media (prefers-reduced-motion: no-preference) {
  .inspector-dialog.open {
    translate: 0 0;
  }
}

@media (min-width: 1360px) {
  .inspector-dialog {
    position: relative;
    inset: auto;
    z-index: auto;
    flex: 0 0 auto;
    inline-size: clamp(28rem, 34vw, 48rem);
    border-inline-start: 1px solid var(--border-subtle);
    box-shadow: none;
    translate: none;
    transition: none;
  }

  .inspector-dialog:not(.open) {
    display: none;
  }

  .inspector-dialog.open {
    display: flex;
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transition:
      opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
      translate 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  @media (prefers-reduced-motion: no-preference) {
    .inspector-dialog.open {
      animation: inspector-dock-in 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
  }
}

@media (min-width: 1600px) {
  .inspector-dialog {
    inline-size: clamp(30rem, 36vw, 56rem);
  }

  @media (prefers-reduced-motion: no-preference) {
    .inspector-dialog.open {
      animation: inspector-fade-in 120ms cubic-bezier(0.22, 1, 0.36, 1);
    }
  }
}

@keyframes inspector-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes inspector-dock-in {
  from {
    opacity: 0;
    translate: 1.25rem 0;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .inspector-dialog,
  .inspector-dialog.open {
    transition-duration: 80ms, 80ms, 0s;
  }

  .inspector-dialog {
    transition-delay: 0s, 0s, 80ms;
  }
}

@media (max-width: 1120px) {
  .inspector-dialog {
    inline-size: min(36rem, 100%);
  }
}

.drawer-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid var(--border-subtle);
}

.drawer-title-group {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.drawer-key {
  font-size: 0.78rem;
  color: var(--ink-secondary);
}

.drawer-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.drawer-actions {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.drawer-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  min-height: var(--target-size, 2rem);
  padding: 0.25rem 0.65rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface-muted);
  color: var(--ink-primary);
  font-size: 0.8rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.drawer-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 1rem 1.25rem 1.5rem;
}

.inspector-inline {
  position: fixed;
  inset: 0;
  z-index: 45;
  display: flex;
  flex-direction: column;
  inline-size: 100%;
  block-size: 100dvh;
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  padding-top: env(safe-area-inset-top, 0px);
  padding-left: env(safe-area-inset-left, 0px);
  padding-right: env(safe-area-inset-right, 0px);
}

.inline-header {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.6rem 0.875rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
}

.inline-header-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-inline-size: 0;
}

.inline-header .drawer-key {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.inline-header .drawer-title {
  font-size: 0.96rem;
}

.inline-scroll {
  flex: 1 1 auto;
  min-block-size: 0;
  overflow-y: auto;
  padding: 0.875rem 0.875rem max(1.5rem, env(safe-area-inset-bottom, 0px));
}
</style>
