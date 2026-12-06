<template>
  <aside
    v-if="selectedPulls.length > 0 || bulkState.status !== 'idle'"
    class="bulk-action-bar"
    aria-label="Bulk pull request actions"
  >
    <div class="bulk-bar-inner">
      <div v-if="bulkState.status === 'running'" class="bulk-progress-row" role="status">
        <progress class="loading-spinner" aria-label="Running bulk action"></progress>
        <span class="bulk-status-text mono-num">
          {{ bulkState.actionLabel }}: {{ bulkState.completed }} / {{ bulkState.total }}
        </span>
        <button type="button" class="bulk-btn bulk-cancel-btn" @click="$emit('cancel-bulk')">
          Cancel
        </button>
      </div>

      <div v-else-if="bulkState.status === 'done'" class="bulk-done-row" role="status">
        <div class="bulk-done-summary">
          <span class="bulk-status-text">
            {{ bulkState.actionLabel }}:
            <strong class="mono-num">{{ bulkState.succeeded.length }}</strong> succeeded<template
              v-if="bulkState.failed.length > 0"
            >
              , <strong class="bulk-fail-count mono-num">{{ bulkState.failed.length }}</strong>
              failed
            </template>
            <template v-if="bulkState.cancelled"> (cancelled)</template>
          </span>
          <button
            v-if="bulkState.failed.length > 0"
            type="button"
            class="bulk-btn"
            :disabled="readOnly"
            @click="$emit('retry-failed')"
          >
            Retry failed
          </button>
          <button
            v-if="bulkState.failed.length > 0"
            type="button"
            class="bulk-link-btn"
            :aria-expanded="failuresOpen ? 'true' : 'false'"
            aria-controls="bulk-failures-list"
            @click="failuresOpen = !failuresOpen"
          >
            {{
              failuresOpen
                ? 'Hide failures'
                : `Show ${bulkState.failed.length} failure${bulkState.failed.length === 1 ? '' : 's'}`
            }}
          </button>
          <button type="button" class="bulk-btn" @click="$emit('dismiss-bulk')">Dismiss</button>
        </div>
        <ul
          v-if="failuresOpen && bulkState.failed.length > 0"
          id="bulk-failures-list"
          class="bulk-failure-list"
        >
          <li v-for="failure in bulkState.failed" :key="failure.key" class="bulk-failure-item">
            <span class="bulk-failure-key mono-num">{{ failure.key }}</span>
            <span class="bulk-failure-error">{{ failure.error }}</span>
          </li>
        </ul>
      </div>

      <div v-else-if="preflight" class="bulk-preflight-row" role="status">
        <span class="bulk-status-text">
          {{ preflight.actionLabel }}
          <strong class="mono-num">{{ preflight.eligiblePulls.length }}</strong>
          of <strong class="mono-num">{{ preflight.totalCount }}</strong> selected —
          {{ preflight.skippedNote }}
        </span>
        <button
          type="button"
          class="bulk-btn bulk-btn-blue"
          :disabled="readOnly"
          @click="$emit('confirm-preflight')"
        >
          Start
        </button>
        <button type="button" class="bulk-btn" @click="$emit('cancel-preflight')">Cancel</button>
      </div>

      <template v-else>
        <div class="bulk-selection-meta">
          <span class="bulk-count mono-num">{{ selectedPulls.length }} selected</span>
          <button
            v-if="selectedPulls.length < visibleCount"
            type="button"
            class="bulk-link-btn"
            @click="$emit('select-all-visible')"
          >
            Select all {{ visibleCount }}
          </button>
          <button type="button" class="bulk-link-btn" @click="$emit('clear-selection')">
            Clear
          </button>
        </div>

        <div class="bulk-actions-group">
          <button
            v-if="behindCount > 0"
            type="button"
            class="bulk-btn bulk-btn-blue"
            :disabled="readOnly"
            @click="$emit('bulk-sync')"
          >
            <CarbonIcon name="renew" :size="13" />
            <span>Sync behind ({{ behindCount }})</span>
          </button>

          <button
            v-if="failingCount > 0"
            type="button"
            class="bulk-btn bulk-btn-amber"
            :disabled="readOnly"
            @click="$emit('bulk-rerun')"
          >
            <CarbonIcon name="renew" :size="13" />
            <span>Re-run CI ({{ failingCount }})</span>
          </button>

          <button type="button" class="bulk-btn" @click="$emit('bulk-pin')">
            <CarbonIcon name="pin" :size="13" />
            <span>Pin</span>
          </button>

          <button type="button" class="bulk-btn" @click="$emit('bulk-snooze')">
            <CarbonIcon name="time" :size="13" />
            <span>Snooze</span>
          </button>

          <button
            v-if="readyForDraftCount > 0"
            type="button"
            class="bulk-btn"
            :disabled="readOnly"
            @click="$emit('bulk-draft', true)"
          >
            Mark Draft ({{ readyForDraftCount }})
          </button>

          <button
            v-if="draftCount > 0"
            type="button"
            class="bulk-btn"
            :disabled="readOnly"
            @click="$emit('bulk-draft', false)"
          >
            Mark Ready ({{ draftCount }})
          </button>
        </div>
      </template>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import CarbonIcon from '@/components/CarbonIcon.vue';
import type { PrView } from '@/types/pr';
import {
  IDLE_BULK_ACTION_STATE,
  type BulkActionState,
  type BulkPreflightState,
} from '@/utils/bulk-runner';

interface Props {
  selectedPulls: PrView[];
  visibleCount: number;
  bulkState?: BulkActionState;
  preflight?: BulkPreflightState | null;
  readOnly?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  bulkState: () => IDLE_BULK_ACTION_STATE,
  preflight: null,
  readOnly: false,
});

defineEmits<{
  'select-all-visible': [];
  'clear-selection': [];
  'bulk-sync': [];
  'bulk-rerun': [];
  'bulk-pin': [];
  'bulk-snooze': [];
  'bulk-draft': [targetDraft: boolean];
  'cancel-bulk': [];
  'dismiss-bulk': [];
  'confirm-preflight': [];
  'cancel-preflight': [];
  'retry-failed': [];
}>();

const failuresOpen = ref(false);

watch(
  () => props.bulkState.status,
  () => {
    failuresOpen.value = false;
  },
);

const behindCount = computed<number>(
  () => props.selectedPulls.filter((pr) => pr.merge.state === 'behind').length,
);
const failingCount = computed<number>(
  () => props.selectedPulls.filter((pr) => pr.ci.state === 'failing').length,
);
const draftCount = computed<number>(() => props.selectedPulls.filter((pr) => pr.isDraft).length);
const readyForDraftCount = computed<number>(() => props.selectedPulls.length - draftCount.value);
</script>

<style scoped>
.bulk-action-bar {
  flex: 0 0 auto;
  border-top: 1px solid var(--accent-blue);
  background-color: color-mix(in srgb, var(--accent-blue-bg) 55%, var(--bg-surface));
  padding: 0.5rem max(1.25rem, env(safe-area-inset-right, 0px))
    max(0.5rem, env(safe-area-inset-bottom, 0px)) max(1.25rem, env(safe-area-inset-left, 0px));
}

.bulk-bar-inner {
  inline-size: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.85rem;
}

.bulk-selection-meta,
.bulk-actions-group,
.bulk-progress-row,
.bulk-preflight-row,
.bulk-done-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.bulk-done-row {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.45rem;
}

.bulk-failure-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.bulk-failure-item {
  display: flex;
  gap: 0.4rem;
  font-size: 0.75rem;
  color: var(--accent-red);
  overflow-wrap: anywhere;
}

.bulk-failure-key {
  font-weight: 700;
}

.bulk-count {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--accent-blue);
}

.bulk-link-btn {
  padding: 0.1rem 0.35rem;
  border: 0;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.76rem;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}

.bulk-link-btn:hover {
  color: var(--ink-primary);
}

.bulk-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-block-size: var(--target-size, 1.85rem);
  padding: 0.2rem 0.6rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.bulk-btn:disabled {
  cursor: default;
  opacity: 0.5;
}

.bulk-btn:hover:not(:disabled) {
  background-color: var(--bg-surface-hover);
}

.bulk-btn-blue {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.bulk-btn-amber {
  border-color: var(--accent-amber);
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
}

.bulk-cancel-btn {
  border-color: var(--accent-red);
  color: var(--accent-red);
}

.bulk-status-text {
  font-size: 0.8rem;
  color: var(--ink-primary);
}

.bulk-fail-count {
  color: var(--accent-red);
}

@media (pointer: coarse) {
  .bulk-link-btn {
    min-block-size: var(--target-size, 2.75rem);
    padding-block: 0.4rem;
    padding-inline: 0.45rem;
  }
}

@media (max-width: 1023px) {
  .bulk-action-bar {
    position: fixed;
    inset-inline: 0;
    inset-block-end: 0;
    z-index: 70;
    max-block-size: min(50dvh, 24rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    box-shadow: 0 -10px 30px rgb(0 0 0 / 0.28);
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
  }
}
</style>
