<template>
  <li
    class="pr-card"
    :class="{
      selected: isSelected,
      checked: isChecked,
      'selection-mode': selectionMode,
      pinned: isPinned,
      snoozed: isSnoozed,
      'stale-warm': pr.idleDays > 3 && pr.idleDays <= 7,
      'stale-hot': pr.idleDays > 7,
    }"
    :data-accent="edgeTone"
  >
    <div class="pr-card-body" @click="onCardBodyClick">
      <div class="pr-card-main">
        <label class="pr-select-wrap" @click.stop>
          <input
            type="checkbox"
            class="pr-select-checkbox"
            :checked="isChecked"
            :aria-label="`Select ${pr.key} for bulk action`"
            @click="onCheckClick"
          />
        </label>

        <button
          type="button"
          class="pr-card-trigger"
          :data-pr-key="pr.key"
          @click="$emit('select', pr)"
        >
          <span class="pr-top-row">
            <span class="pr-key mono-num">{{ pr.key }}</span>
            <span class="pr-tags">
              <span
                v-for="tag in visibleCardTags"
                :key="tag.key"
                class="tag"
                :class="{ 'mono-num': tag.mono }"
                :data-tone="tag.tone"
                :title="tag.title"
              >
                {{ tag.label }}
              </span>
              <span
                v-if="hiddenTagCount > 0"
                class="tag tag-overflow mono-num"
                data-tone="muted"
                :title="hiddenTagsTitle"
                :aria-label="`${hiddenTagCount} more tags: ${hiddenTagsTitle}`"
              >
                +{{ hiddenTagCount }}
              </span>
            </span>
          </span>

          <span class="pr-title">{{ pr.title }}</span>

          <span class="pr-summary">{{ pr.blockerSummary }}</span>

          <span v-if="pr.labels.length > 0" class="pr-labels-row">
            <span
              v-for="label in pr.labels"
              :key="label.name"
              class="pr-label-pill"
              :style="{ '--label-color': `#${label.color}` }"
              :title="label.description ?? label.name"
            >
              <span class="pr-label-dot" aria-hidden="true"></span>
              <span>{{ label.name }}</span>
            </span>
          </span>

          <span class="pr-metrics-row">
            <span class="ci-mini" :title="ciTooltip">
              <span v-if="pr.ci.state !== 'none'" class="ci-mini-track" aria-hidden="true">
                <span class="ci-pass" :style="{ width: `${ciWidths.pass}%` }"></span>
                <span class="ci-pend" :style="{ width: `${ciWidths.pend}%` }"></span>
                <span class="ci-fail" :style="{ width: `${ciWidths.fail}%` }"></span>
              </span>
              <span class="ci-summary-text mono-num" :data-state="pr.ci.state">
                {{ ciSummaryLabel }}
              </span>
            </span>

            <span class="diff-stats mono-num">
              <span class="diff-add">+{{ pr.size.additions }}</span>
              <span class="diff-del">−{{ pr.size.deletions }}</span>
              <span class="diff-bar" aria-hidden="true">
                <span class="diff-bar-add" :style="{ width: `${diffWidths.add}%` }"></span>
                <span class="diff-bar-del" :style="{ width: `${diffWidths.del}%` }"></span>
              </span>
              <span class="diff-files">{{ pr.size.files }}f</span>
              <span class="idle-age">{{
                formatIdleCompact(pr.idleDays, pr.lastCommittedAt, nowMs)
              }}</span>
            </span>
          </span>
        </button>
      </div>

      <div class="pr-card-actions">
        <MergeControl
          v-if="showInlineMerge"
          compact
          :pr="pr"
          :merge-state="mergeState"
          :read-only="readOnly"
          @request-merge="(target, method) => $emit('request-merge', target, method)"
        />

        <button
          v-if="pr.isDraft"
          type="button"
          class="mark-ready-btn"
          :aria-disabled="draftState.status === 'updating' || readOnly ? 'true' : undefined"
          :aria-label="`Ready — ${pr.key}`"
          title="Mark pull request ready for review"
          @click="onQuickMarkReady"
        >
          <progress
            v-if="draftState.status === 'updating'"
            class="loading-spinner"
            aria-label="Marking ready for review"
          ></progress>
          <CarbonIcon v-else name="checkmark" :size="13" />
          <span>{{ draftState.status === 'updating' ? 'Updating' : 'Mark ready' }}</span>
        </button>

        <button
          v-if="showRerunButton"
          type="button"
          class="rerun-btn"
          :class="{
            queued: isRerunQueued,
            rerunning: rerunState.status === 'rerunning',
          }"
          :aria-disabled="isRerunBusy || readOnly ? 'true' : undefined"
          :aria-label="rerunAriaLabel"
          title="Re-run failed CI for this pull request"
          @click="onRerunClick"
        >
          <progress
            v-if="rerunState.status === 'rerunning'"
            class="loading-spinner"
            aria-label="Re-running failed checks"
          ></progress>
          <CarbonIcon v-else :name="isRerunQueued ? 'checkmark' : 'renew'" :size="13" />
          <span>{{ rerunButtonText }}</span>
        </button>

        <button
          v-if="showSyncButton"
          type="button"
          class="sync-btn"
          :class="{
            synced: syncState.status === 'synced',
            syncing: syncState.status === 'syncing',
          }"
          :aria-disabled="isSyncBusy || readOnly ? 'true' : undefined"
          :aria-label="syncAriaLabel"
          :title="`Merge ${pr.baseRefName} into ${pr.headRefName}`"
          @click="onSyncClick"
        >
          <progress
            v-if="syncState.status === 'syncing'"
            class="loading-spinner"
            aria-label="Syncing branch"
          ></progress>
          <CarbonIcon
            v-else
            :name="syncState.status === 'synced' ? 'checkmark' : 'renew'"
            :size="13"
          />
          <span>{{ syncButtonText }}</span>
        </button>

        <span class="pr-actions-spacer" aria-hidden="true"></span>

        <div class="card-more-wrap">
          <button
            :id="moreTriggerId"
            ref="moreTriggerRef"
            type="button"
            class="card-more-btn"
            :class="{ active: moreOpen }"
            aria-haspopup="menu"
            :aria-expanded="moreOpen ? 'true' : 'false'"
            :aria-controls="morePopoverId"
            :aria-label="`More actions — ${pr.key}`"
            title="More actions (pin, snooze, labels, draft, merge)"
            @pointerdown="onMorePointerDown"
            @click="onMoreClick"
            @keydown="onMoreTriggerKeydown"
          >
            <span aria-hidden="true">···</span>
          </button>

          <div
            :id="morePopoverId"
            ref="morePopoverRef"
            popover="auto"
            class="card-actions-popover"
            :class="{ 'fallback-open': moreFallbackOpen }"
            @toggle="onMorePopoverToggle"
            @keydown="onMoreMenuKeydown"
          >
            <div
              ref="moreMenuRef"
              role="menu"
              :aria-labelledby="moreTriggerId"
              class="card-more-menu"
            >
              <button
                type="button"
                class="card-more-item"
                :class="{ active: isPinned }"
                role="menuitem"
                :aria-disabled="triageState.status === 'saving' ? 'true' : undefined"
                :aria-label="`${isPinned ? 'Unpin' : 'Pin'} — ${pr.key}`"
                @click="onOverflowPin"
              >
                <CarbonIcon :name="isPinned ? 'pin-filled' : 'pin'" :size="13" />
                <span>{{ isPinned ? 'Unpin from top' : 'Pin to top' }}</span>
                <span class="menu-hint" aria-hidden="true">p</span>
              </button>

              <button
                type="button"
                class="card-more-item"
                :class="{ active: isSnoozed }"
                role="menuitem"
                aria-haspopup="menu"
                :aria-disabled="triageState.status === 'saving' ? 'true' : undefined"
                :aria-label="isSnoozed ? `Manage snooze — ${pr.key}` : `Snooze — ${pr.key}`"
                :data-snooze-trigger="pr.key"
                @click="onOverflowOpenSnooze"
              >
                <CarbonIcon name="time" :size="13" />
                <span>{{ isSnoozed ? 'Manage snooze' : 'Snooze' }}</span>
                <span class="menu-hint" aria-hidden="true">z</span>
              </button>

              <button
                type="button"
                class="card-more-item"
                role="menuitem"
                aria-haspopup="menu"
                :aria-disabled="labelState.status === 'saving' || readOnly ? 'true' : undefined"
                :aria-label="`Labels — ${pr.key}`"
                @click="onOverflowOpenLabels"
              >
                <CarbonIcon name="tag" :size="13" />
                <span>Labels</span>
                <span class="menu-hint" aria-hidden="true">›</span>
              </button>

              <button
                type="button"
                class="card-more-item"
                role="menuitem"
                :aria-label="`Copy agent prompt — ${pr.key}`"
                @click="onOverflowCopyAgentPrompt"
              >
                <CarbonIcon name="terminal" :size="13" />
                <span>Copy agent prompt</span>
              </button>

              <hr class="card-more-sep" />

              <button
                type="button"
                class="card-more-item"
                role="menuitem"
                :aria-disabled="draftState.status === 'updating' || readOnly ? 'true' : undefined"
                :aria-label="`${pr.isDraft ? 'Ready' : 'Draft'} — ${pr.key}`"
                @click="onOverflowDraft"
              >
                <CarbonIcon :name="pr.isDraft ? 'checkmark' : 'subtract'" :size="13" />
                <span>{{ pr.isDraft ? 'Mark ready for review' : 'Convert to draft' }}</span>
              </button>

              <button
                v-if="!pr.isDraft && !showInlineMerge"
                type="button"
                class="card-more-item"
                role="menuitem"
                :aria-disabled="
                  pr.merge.state === 'conflicting' || mergeState.status === 'merging' || readOnly
                    ? 'true'
                    : undefined
                "
                :aria-label="`Squash — ${pr.key}`"
                :title="
                  pr.merge.state === 'conflicting'
                    ? 'Resolve merge conflicts before merging'
                    : `Squash and merge into ${pr.baseRefName}`
                "
                @click="onOverflowMerge"
              >
                <CarbonIcon name="branch" :size="13" />
                <span>Squash and merge…</span>
              </button>
            </div>
          </div>

          <SnoozePicker
            ref="snoozePickerRef"
            headless
            :pr="pr"
            :now-ms="nowMs"
            :triage-state="triageState"
            :fallback-anchor="moreTriggerRef"
            @snooze="onOverflowSnooze"
            @unsnooze="onOverflowUnsnooze"
          />

          <LabelPicker
            ref="labelPickerRef"
            headless
            :pr="pr"
            :repo-labels-state="repoLabelsState"
            :label-state="labelState"
            :read-only="readOnly"
            :fallback-anchor="moreTriggerRef"
            @load-labels="$emit('load-labels', $event)"
            @retry-load="$emit('retry-load-labels', $event)"
            @update-labels="(target, labels) => $emit('update-labels', target, labels)"
          />
        </div>

        <a
          :href="pr.url"
          target="_blank"
          rel="noopener noreferrer"
          class="external-link"
          :aria-label="`Open ${pr.key} on GitHub`"
          title="Open on GitHub (o)"
        >
          <CarbonIcon name="launch" :size="15" />
        </a>
      </div>
    </div>

    <ErrorGroup v-if="cardErrors.length > 0" class="sync-error" :errors="cardErrors" />

    <slot name="inline-inspector" />
  </li>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useId } from 'vue';
import CarbonIcon from '@/components/CarbonIcon.vue';
import ErrorGroup from '@/components/ErrorGroup.vue';
import LabelPicker from '@/components/LabelPicker.vue';
import MergeControl from '@/components/MergeControl.vue';
import SnoozePicker from '@/components/SnoozePicker.vue';
import {
  IDLE_PR_DRAFT_STATE,
  IDLE_PR_LABELS_STATE,
  IDLE_PR_MERGE_STATE,
  IDLE_PR_RERUN_STATE,
  IDLE_PR_SYNC_STATE,
  IDLE_PR_TRIAGE_STATE,
  IDLE_REPO_LABELS_STATE,
  type PrDraftState,
  type PrLabelsState,
  type PrMergeState,
  type PrRerunState,
  type PrSyncState,
  type PrTriageState,
  type RepoLabelsState,
} from '@/composables/use-dashboard-state';
import type { MergeMethod, PrView, SnoozeCondition } from '@/types/pr';
import { formatIdleCompact } from '@/utils/format';
import { isPrReadyToMerge } from '@/utils/ready-to-merge';
import { formatSnoozeBadge, isPrPinned, isPrSnoozed } from '@/utils/triage';

interface Props {
  pr: PrView;
  isSelected: boolean;
  isChecked?: boolean;
  selectionMode?: boolean;
  nowMs: number;
  syncState?: PrSyncState;
  draftState?: PrDraftState;
  mergeState?: PrMergeState;
  repoLabelsState?: RepoLabelsState;
  labelState?: PrLabelsState;
  rerunState?: PrRerunState;
  triageState?: PrTriageState;
  sharedCiChecks?: string[];
  recentChange?: { label: string; tone: 'ok' | 'amber' | 'red' | 'blue' | 'muted' } | null;
  readOnly?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isChecked: false,
  selectionMode: false,
  syncState: () => IDLE_PR_SYNC_STATE,
  draftState: () => IDLE_PR_DRAFT_STATE,
  mergeState: () => IDLE_PR_MERGE_STATE,
  repoLabelsState: () => IDLE_REPO_LABELS_STATE,
  labelState: () => IDLE_PR_LABELS_STATE,
  rerunState: () => IDLE_PR_RERUN_STATE,
  triageState: () => IDLE_PR_TRIAGE_STATE,
  sharedCiChecks: () => [],
  recentChange: null,
  readOnly: false,
});

const emit = defineEmits<{
  select: [pr: PrView];
  'toggle-check': [pr: PrView, shiftKey: boolean];
  sync: [pr: PrView];
  'rerun-checks': [pr: PrView];
  'toggle-draft': [pr: PrView, nextDraft: boolean];
  'request-merge': [pr: PrView, method: MergeMethod];
  'load-labels': [pr: PrView];
  'retry-load-labels': [pr: PrView];
  'update-labels': [pr: PrView, labels: string[]];
  'toggle-pin': [pr: PrView];
  snooze: [pr: PrView, condition: SnoozeCondition];
  unsnooze: [pr: PrView];
  'copy-agent-prompt': [pr: PrView];
}>();

function onCheckClick(event: MouseEvent): void {
  emit('toggle-check', props.pr, event.shiftKey);
}

function onCardBodyClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (
    !target ||
    target.closest(
      'button, a, input, label, select, textarea, [role="menu"], [role="menuitem"], [popover], .pr-select-wrap, .draft-toggle, .merge-split',
    )
  ) {
    return;
  }
  const selection = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
  if (selection && selection.length > 0) {
    return;
  }
  emit('select', props.pr);
}

const isPinned = computed<boolean>(() => isPrPinned(props.pr));
const isSnoozed = computed<boolean>(() => isPrSnoozed(props.pr));
const snoozeBadgeText = computed<string>(() =>
  formatSnoozeBadge(props.pr.triage?.snoozeCondition, props.nowMs),
);

const missionTooltip = computed<string>(() => {
  const m = props.pr.mission;
  if (!m) {
    return '';
  }
  const parts: string[] = [`Mission ${m.label} (${m.peerCount + 1} related PRs)`];
  if (m.mergeOrder && m.mergeTotal) {
    parts.push(`suggested merge step ${m.mergeOrder} of ${m.mergeTotal}`);
  }
  if (m.stackParentKey) {
    parts.push(`stacked on ${m.stackParentKey}`);
  }
  if (m.blockedByKeys && m.blockedByKeys.length > 0) {
    parts.push(`depends on ${m.blockedByKeys.join(', ')}`);
  }
  return parts.join(' · ');
});

const overlapTooltip = computed<string>(() => {
  const overlaps = props.pr.overlaps ?? [];
  if (overlaps.length === 0) {
    return '';
  }
  const summary = overlaps
    .slice(0, 3)
    .map((o) => `#${o.number} (${o.sharedCount} ${o.sharedCount === 1 ? 'file' : 'files'})`)
    .join(', ');
  return `Touches shared files with open PR(s): ${summary}`;
});

const moreUid = useId();
const moreTriggerId = `card-more-trigger-${moreUid}`;
const morePopoverId = `card-more-popover-${moreUid}`;
const moreTriggerRef = ref<HTMLButtonElement | null>(null);
const morePopoverRef = ref<HTMLDivElement | null>(null);
const moreMenuRef = ref<HTMLDivElement | null>(null);
const snoozePickerRef = ref<InstanceType<typeof SnoozePicker> | null>(null);
const labelPickerRef = ref<InstanceType<typeof LabelPicker> | null>(null);
const moreOpen = ref<boolean>(false);
const moreFallbackOpen = ref<boolean>(false);
let moreWasOpenOnPointerDown = false;
let enterMoreOnOpen = false;

const showInlineMerge = computed<boolean>(
  () => !props.pr.isDraft && (isPrReadyToMerge(props.pr) || props.mergeState.status !== 'idle'),
);

function supportsNativePopover(el: HTMLElement | null): el is HTMLElement & {
  showPopover: (options?: { source?: HTMLElement }) => void;
  hidePopover: () => void;
} {
  return Boolean(
    el && typeof el.showPopover === 'function' && typeof el.hidePopover === 'function',
  );
}

function supportsAnchorPositioning(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('position-area', 'block-end')
  );
}

function positionMorePopover(): void {
  if (supportsAnchorPositioning()) {
    return;
  }
  const popover = morePopoverRef.value;
  const trigger = moreTriggerRef.value;
  if (!popover || !trigger || typeof window === 'undefined') {
    return;
  }
  const rect = trigger.getBoundingClientRect();
  const width = popover.offsetWidth || 224;
  const height = popover.offsetHeight || 220;
  const margin = 8;

  let left = rect.right - width;
  if (left < margin) {
    left = Math.max(margin, rect.left);
  }
  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - width - margin);
  }

  let top = rect.bottom + 4;
  if (top + height > window.innerHeight - margin && rect.top - height - 4 >= margin) {
    top = rect.top - height - 4;
  } else if (top + height > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - height - margin);
  }

  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
}

function getMoreMenuItems(): HTMLButtonElement[] {
  const menu = moreMenuRef.value;
  if (!menu) {
    return [];
  }
  return Array.from(menu.querySelectorAll<HTMLButtonElement>(':scope > button')).filter(
    (btn) => !btn.disabled && btn.getAttribute('aria-disabled') !== 'true',
  );
}

function onMoreClickOutside(event: MouseEvent): void {
  const target = event.target as Node | null;
  if (
    target &&
    (morePopoverRef.value?.contains(target) || moreTriggerRef.value?.contains(target))
  ) {
    return;
  }
  closeMoreMenu(false);
}

function onMoreWindowResize(): void {
  if (moreOpen.value) {
    positionMorePopover();
  }
}

function detachMoreListeners(): void {
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', onMoreClickOutside, { capture: true });
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', onMoreWindowResize);
  }
}

function closeMoreMenu(restoreFocus = false): void {
  const popover = morePopoverRef.value;
  if (supportsNativePopover(popover)) {
    try {
      popover.hidePopover();
    } catch {
      // Already closed
    }
  }
  moreFallbackOpen.value = false;
  moreOpen.value = false;
  detachMoreListeners();
  if (restoreFocus) {
    moreTriggerRef.value?.focus();
  }
}

function openMoreMenu(focusFirst = false): void {
  enterMoreOnOpen = focusFirst;
  const popover = morePopoverRef.value;
  const trigger = moreTriggerRef.value;
  if (supportsNativePopover(popover)) {
    try {
      popover.showPopover(trigger ? { source: trigger } : undefined);
      moreOpen.value = true;
      moreFallbackOpen.value = false;
    } catch {
      moreFallbackOpen.value = true;
      moreOpen.value = true;
      if (typeof document !== 'undefined') {
        document.addEventListener('click', onMoreClickOutside, { capture: true });
      }
    }
  } else {
    moreFallbackOpen.value = true;
    moreOpen.value = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('click', onMoreClickOutside, { capture: true });
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', onMoreWindowResize);
  }
  void nextTick(() => {
    positionMorePopover();
    if (focusFirst) {
      getMoreMenuItems()[0]?.focus();
      enterMoreOnOpen = false;
    }
  });
}

function onMorePointerDown(): void {
  moreWasOpenOnPointerDown = moreOpen.value;
}

function onMoreClick(): void {
  if (moreWasOpenOnPointerDown) {
    moreWasOpenOnPointerDown = false;
    closeMoreMenu(false);
    return;
  }
  if (moreOpen.value) {
    closeMoreMenu(false);
  } else {
    openMoreMenu(false);
  }
}

function onMoreTriggerKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (moreOpen.value) {
      getMoreMenuItems()[0]?.focus();
    } else {
      openMoreMenu(true);
    }
  }
}

function onMorePopoverToggle(event: Event): void {
  const toggleEvent = event as ToggleEvent;
  if (toggleEvent.newState === 'open') {
    moreOpen.value = true;
    void nextTick(() => {
      positionMorePopover();
      if (enterMoreOnOpen) {
        getMoreMenuItems()[0]?.focus();
        enterMoreOnOpen = false;
      }
    });
  } else {
    moreOpen.value = false;
    moreFallbackOpen.value = false;
    enterMoreOnOpen = false;
    detachMoreListeners();
  }
}

function onMoreMenuKeydown(event: KeyboardEvent): void {
  if (
    event.target instanceof HTMLElement &&
    event.target.closest('.snooze-picker-popover, .label-picker-popover')
  ) {
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeMoreMenu(true);
    return;
  }
  if (event.key === 'Tab') {
    closeMoreMenu(false);
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    return;
  }
  const items = getMoreMenuItems();
  if (items.length === 0) {
    return;
  }
  event.preventDefault();
  const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
  let nextIdx = 0;
  if (event.key === 'Home') {
    nextIdx = 0;
  } else if (event.key === 'End') {
    nextIdx = items.length - 1;
  } else if (event.key === 'ArrowUp') {
    nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
  } else {
    nextIdx = currentIdx < 0 || currentIdx >= items.length - 1 ? 0 : currentIdx + 1;
  }
  items[nextIdx]?.focus();
}

function onOverflowPin(): void {
  if (props.triageState.status === 'saving') {
    return;
  }
  closeMoreMenu(false);
  emit('toggle-pin', props.pr);
}

function onOverflowOpenSnooze(): void {
  if (props.triageState.status === 'saving') {
    return;
  }
  closeMoreMenu(false);
  snoozePickerRef.value?.openMenu();
}

function onOverflowCopyAgentPrompt(): void {
  closeMoreMenu(false);
  emit('copy-agent-prompt', props.pr);
}

function onOverflowOpenLabels(): void {
  if (props.labelState.status === 'saving' || props.readOnly) {
    return;
  }
  closeMoreMenu(false);
  labelPickerRef.value?.openMenu();
}

function onOverflowSnooze(target: PrView, condition: SnoozeCondition): void {
  closeMoreMenu(false);
  emit('snooze', target, condition);
}

function onOverflowUnsnooze(target: PrView): void {
  closeMoreMenu(false);
  emit('unsnooze', target);
}

function onOverflowDraft(): void {
  if (props.draftState.status === 'updating' || props.readOnly) {
    return;
  }
  closeMoreMenu(false);
  emit('toggle-draft', props.pr, !props.pr.isDraft);
}

function onQuickMarkReady(): void {
  if (props.draftState.status === 'updating' || !props.pr.isDraft || props.readOnly) {
    return;
  }
  emit('toggle-draft', props.pr, false);
}

function onOverflowMerge(): void {
  if (
    props.pr.merge.state === 'conflicting' ||
    props.mergeState.status === 'merging' ||
    props.readOnly
  ) {
    return;
  }
  closeMoreMenu(false);
  emit('request-merge', props.pr, 'squash');
}

onUnmounted(() => {
  detachMoreListeners();
});

const showRerunButton = computed<boolean>(
  () => props.pr.ci.state === 'failing' || props.rerunState.status !== 'idle',
);

const isRerunQueued = computed<boolean>(
  () => props.rerunState.status === 'queued' && props.rerunState.jobId === null,
);

const isRerunBusy = computed<boolean>(
  () => props.rerunState.status === 'rerunning' || isRerunQueued.value,
);

const rerunButtonText = computed<string>(() => {
  if (props.rerunState.status === 'rerunning') {
    return 'Re-running';
  }
  if (isRerunQueued.value) {
    return 'Queued';
  }
  return 'Re-run CI';
});

const rerunAriaLabel = computed<string>(() => {
  return `${rerunButtonText.value} failed checks for ${props.pr.key}`;
});

function onRerunClick(): void {
  if (isRerunBusy.value || props.readOnly) {
    return;
  }
  emit('rerun-checks', props.pr);
}

const showSyncButton = computed<boolean>(
  () => props.pr.merge.state === 'behind' || props.syncState.status !== 'idle',
);

const isSyncBusy = computed<boolean>(
  () => props.syncState.status === 'syncing' || props.syncState.status === 'synced',
);

const syncButtonText = computed<string>(() => {
  if (props.syncState.status === 'syncing') {
    return 'Syncing';
  }
  if (props.syncState.status === 'synced') {
    return 'Synced';
  }
  return 'Sync';
});

const syncAriaLabel = computed<string>(() => {
  return `${syncButtonText.value} ${props.pr.key} with ${props.pr.baseRefName}`;
});

function onSyncClick(): void {
  if (isSyncBusy.value || props.readOnly) {
    return;
  }
  emit('sync', props.pr);
}

const edgeTone = computed<'red' | 'amber' | 'emerald' | 'muted'>(() => {
  if (props.pr.isDraft && props.pr.bucket === 'draft') {
    return 'muted';
  }
  if (props.pr.ci.state === 'failing' || props.pr.merge.state === 'conflicting') {
    return 'red';
  }
  if (props.pr.bucket === 'ready') {
    return 'emerald';
  }
  if (props.pr.bucket === 'needs-me') {
    return 'amber';
  }
  return 'muted';
});

const reviewBadge = computed<string | null>(() => {
  if (!props.pr.sources.includes('review-requested')) {
    return null;
  }
  return props.pr.review.requestKind === 'team' ? 'team review' : 'review';
});

type CardTagTone =
  | 'ok'
  | 'amber'
  | 'red'
  | 'blue'
  | 'muted'
  | 'stale'
  | 'violet'
  | 'teal'
  | 'orange';

interface CardTag {
  key: string;
  label: string;
  tone: CardTagTone;
  title?: string;
  mono?: boolean;
}

const MAX_VISIBLE_TAGS = 4;

const cardTags = computed<CardTag[]>(() => {
  const pr = props.pr;
  const tags: CardTag[] = [];
  if (props.sharedCiChecks.length > 0) {
    tags.push({
      key: 'shared-ci',
      label: 'shared CI',
      tone: 'red',
      title: `Shared CI outage affecting multiple PRs: ${props.sharedCiChecks.join(', ')}`,
    });
  }
  if ((pr.unresolvedThreadCount ?? 0) > 0) {
    const count = pr.unresolvedThreadCount ?? 0;
    tags.push({
      key: 'unresolved',
      label: `${count} unresolved`,
      tone: 'violet',
      mono: true,
      title: `${count} unresolved review ${count === 1 ? 'thread' : 'threads'}`,
    });
  }
  if ((pr.overlaps?.length ?? 0) > 0) {
    const count = pr.overlaps?.length ?? 0;
    tags.push({
      key: 'overlaps',
      label: `${count} ${count === 1 ? 'overlap' : 'overlaps'}`,
      tone: 'orange',
      mono: true,
      title: overlapTooltip.value,
    });
  }
  if ((pr.ci.flakyChecks?.length ?? 0) > 0) {
    tags.push({
      key: 'flaky-ci',
      label: 'flaky CI',
      tone: 'amber',
      title: `Known flaky CI check(s) in this repo: ${pr.ci.flakyChecks?.join(', ')}`,
    });
  }
  if (reviewBadge.value) {
    tags.push({ key: 'review', label: reviewBadge.value, tone: 'teal' });
  } else if (pr.bucket === 'ready') {
    tags.push({ key: 'status', label: 'ready', tone: 'ok' });
  } else if (pr.mergeQueue) {
    tags.push({ key: 'status', label: `merge queue #${pr.mergeQueue.position}`, tone: 'blue' });
  } else if (pr.autoMerge) {
    tags.push({ key: 'status', label: 'auto-merge', tone: 'blue' });
  } else if (pr.isDraft) {
    tags.push({ key: 'status', label: 'draft', tone: 'muted' });
  }
  if (isPinned.value) {
    tags.push({ key: 'pinned', label: 'pinned', tone: 'blue' });
  }
  if (isSnoozed.value) {
    tags.push({ key: 'snoozed', label: snoozeBadgeText.value, tone: 'muted' });
  }
  if (pr.mission) {
    const mergeOrder =
      pr.mission.mergeOrder && pr.mission.mergeTotal
        ? ` · ${pr.mission.mergeOrder}/${pr.mission.mergeTotal}`
        : '';
    tags.push({
      key: 'mission',
      label: `${pr.mission.label}${mergeOrder}`,
      tone: 'blue',
      mono: true,
      title: missionTooltip.value,
    });
  }
  if (props.recentChange) {
    tags.push({
      key: 'recent',
      label: props.recentChange.label,
      tone: props.recentChange.tone,
      title: `Changed in latest poll: ${props.recentChange.label}`,
    });
  }
  if (pr.idleDays > 3) {
    tags.push({
      key: 'stale',
      label: 'stale',
      tone: 'stale',
      title: `No commits for ${pr.idleDays} days`,
    });
  }
  if (!pr.sources.includes('authored')) {
    tags.push({ key: 'author', label: `@${pr.author}`, tone: 'muted' });
  }
  if (pr.merge.state === 'unknown') {
    tags.push({
      key: 'merge-unknown',
      label: 'merge checking',
      tone: 'muted',
      mono: true,
      title: 'GitHub computes mergeability lazily; ghcc will re-probe within rate caps.',
    });
  }
  return tags;
});

const visibleCardTags = computed<CardTag[]>(() => cardTags.value.slice(0, MAX_VISIBLE_TAGS));
const hiddenTagCount = computed<number>(() =>
  Math.max(0, cardTags.value.length - MAX_VISIBLE_TAGS),
);
const hiddenTagsTitle = computed<string>(() =>
  cardTags.value
    .slice(MAX_VISIBLE_TAGS)
    .map((tag) => tag.label)
    .join(' · '),
);

const cardErrors = computed<Array<{ label: string; message: string }>>(() => {
  const entries: Array<{ label: string; state: { status: string; error?: string } }> = [
    { label: 'Merge', state: props.mergeState },
    { label: 'Draft', state: props.draftState },
    { label: 'Sync', state: props.syncState },
    { label: 'Re-run', state: props.rerunState },
    { label: 'Labels', state: props.labelState },
    { label: 'Triage', state: props.triageState },
  ];
  return entries
    .filter((entry) => entry.state.status === 'error' && Boolean(entry.state.error))
    .map((entry) => ({ label: entry.label, message: entry.state.error ?? '' }));
});

const ciWidths = computed(() => {
  const { passing, failing, pending, state } = props.pr.ci;
  const total = passing + failing.length + pending;
  if (total === 0) {
    if (state === 'failing') {
      return { pass: 0, pend: 0, fail: 100 };
    }
    if (state === 'pending') {
      return { pass: 0, pend: 100, fail: 0 };
    }
    return { pass: 0, pend: 0, fail: 0 };
  }
  const pass = Math.round((passing / total) * 100);
  const fail = Math.round((failing.length / total) * 100);
  const pend = Math.max(0, 100 - pass - fail);
  return { pass, pend, fail };
});

const ciSummaryLabel = computed<string>(() => {
  const { passing, failing, pending, hiddenCount, state } = props.pr.ci;
  if (state === 'none') {
    return 'No CI';
  }
  const shown = passing + failing.length + pending;
  const total = shown + hiddenCount;
  if (failing.length > 0) {
    return total > 0 ? `${failing.length} fail / ${total}` : `${failing.length} fail`;
  }
  if (pending > 0) {
    return total > 0 ? `${pending} pend / ${total}` : `${pending} pend`;
  }
  if (hiddenCount > 0) {
    return `${passing}+ / ${total} pass`;
  }
  return total > 0 ? `${passing}/${total} pass` : 'CI passing';
});

const ciTooltip = computed<string>(() => {
  const { passing, failing, pending, hiddenCount, state } = props.pr.ci;
  if (state === 'none') {
    return 'No CI checks';
  }
  const shown = passing + failing.length + pending;
  const total = shown + hiddenCount;
  const base = `${passing} passing, ${failing.length} failing, ${pending} pending`;
  return hiddenCount > 0 ? `${base} (showing ${shown} of ${total} checks)` : base;
});

const diffWidths = computed(() => {
  const total = props.pr.size.additions + props.pr.size.deletions;
  if (total === 0) {
    return { add: 50, del: 50 };
  }
  const add = Math.round((props.pr.size.additions / total) * 100);
  return { add, del: 100 - add };
});
</script>

<style scoped>
.pr-card {
  position: relative;
  container-type: inline-size;
  border-radius: 0.5rem;
  border: 1px solid var(--border-subtle);
  border-left-width: 3px;
  background-color: var(--bg-surface);
  transition:
    border-color 120ms ease,
    background-color 120ms ease;
}

.pr-card[data-accent='red'] {
  border-left-color: var(--accent-red);
}

.pr-card[data-accent='amber'] {
  border-left-color: var(--accent-amber);
}

.pr-card[data-accent='emerald'] {
  border-left-color: var(--accent-emerald);
}

.pr-card[data-accent='muted'] {
  border-left-color: var(--border-strong);
}

.pr-card:hover {
  background-color: var(--bg-surface-hover);
}

.pr-card.stale-hot[data-accent='muted'] {
  border-left-color: color-mix(in srgb, var(--accent-amber) 55%, var(--border-strong));
}

.pr-card.selected {
  border-color: var(--accent-blue);
  box-shadow: 0 0 0 1px var(--accent-blue);
}

@supports selector(:has(*)) {
  .pr-card:has(.pr-card-trigger:focus-visible) {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .pr-card-trigger:focus-visible {
    outline: none;
  }
}

.pr-card.checked {
  background-color: color-mix(in srgb, var(--accent-blue-bg) 42%, var(--bg-surface));
  border-color: color-mix(in srgb, var(--accent-blue) 55%, var(--border-subtle));
}

.pr-select-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  align-self: flex-start;
  padding: 0.78rem 0 0 0.75rem;
  flex: 0 0 auto;
  cursor: pointer;
}

.pr-select-checkbox {
  inline-size: 0.95rem;
  block-size: 0.95rem;
  margin: 0;
  accent-color: var(--accent-blue);
  cursor: pointer;
  opacity: 0.32;
  transition: opacity 120ms ease;
}

.pr-card:hover .pr-select-checkbox,
.pr-card:focus-within .pr-select-checkbox,
.pr-card.selection-mode .pr-select-checkbox,
.pr-card.checked .pr-select-checkbox {
  opacity: 1;
}

.pr-card.pinned {
  border-color: color-mix(in srgb, var(--accent-blue) 45%, var(--border-subtle));
}

.pr-card.snoozed {
  opacity: 0.78;
}

.mark-ready-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.32rem;
  min-block-size: var(--target-size, 2rem);
  padding: 0.25rem 0.6rem;
  border-radius: 0.375rem;
  border: 1px solid var(--accent-emerald);
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.mark-ready-btn:hover:not([aria-disabled='true']) {
  background-color: var(--accent-emerald);
  color: var(--text-on-accent);
}

.mark-ready-btn[aria-disabled='true'] {
  opacity: 0.7;
  cursor: default;
}

.card-more-wrap {
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
}

.card-more-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-block-size: var(--target-size, 2rem);
  min-inline-size: var(--target-size, 2rem);
  padding: 0.2rem 0.45rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-secondary);
  font-size: 0.9rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1;
  cursor: pointer;
}

.card-more-btn:hover,
.card-more-btn.active {
  border-color: var(--border-strong);
  background-color: var(--bg-surface-hover);
  color: var(--ink-primary);
}

.card-actions-popover {
  margin: 0;
  padding: 0.3rem;
  inline-size: min(14.5rem, calc(100vw - 1rem));
  border-radius: 0.5rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.32);
  z-index: 60;
}

@supports (position-area: block-end) {
  .card-actions-popover {
    position-area: block-end span-inline-start;
    position-try-fallbacks:
      flip-block,
      flip-inline,
      flip-block flip-inline;
    inset: auto;
    margin-block: 0.25rem;
  }
}

@supports not (position-area: block-end) {
  .card-actions-popover {
    position: fixed;
    inset: auto;
  }
}

.card-actions-popover:not(:popover-open):not(.fallback-open) {
  display: none;
}

.card-actions-popover.fallback-open {
  display: block;
}

.card-more-menu {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.card-more-item {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  inline-size: 100%;
  min-block-size: var(--target-size, 2rem);
  padding: 0.35rem 0.55rem;
  border: 0;
  border-radius: 0.35rem;
  background: transparent;
  color: var(--ink-primary);
  font-size: 0.78rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.card-more-item:hover:not([aria-disabled='true']),
.card-more-item:focus-visible {
  background-color: var(--bg-surface-hover);
}

.card-more-item.active {
  color: var(--accent-blue);
  font-weight: 600;
}

.card-more-item[aria-disabled='true'] {
  opacity: 0.5;
  cursor: default;
}

.menu-hint {
  margin-inline-start: auto;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: var(--ink-muted);
}

.card-more-sep {
  margin: 0.2rem 0.25rem;
  border: 0;
  border-top: 1px solid var(--border-subtle);
}

.pr-card-body {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  cursor: pointer;
}

.pr-card-main {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: 0.15rem;
  min-width: 0;
}

.pr-card-trigger {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.35rem;
  padding: 0.7rem 0.875rem 0.65rem 0.55rem;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  border-radius: 0.375rem;
}

.pr-top-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem 0.5rem;
}

.pr-key {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-secondary);
  overflow-wrap: anywhere;
}

.pr-tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.tag {
  padding: 0.08rem 0.42rem;
  border-radius: 0.3rem;
  font-size: 0.7rem;
  font-weight: 600;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-secondary);
}

.tag[data-tone='stale'] {
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
  border-color: color-mix(in srgb, var(--accent-amber) 45%, transparent);
}

.tag[data-tone='amber'] {
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
  border-color: var(--accent-amber);
}

.tag[data-tone='ok'] {
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
  border-color: var(--accent-emerald);
}

.tag[data-tone='blue'] {
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  border-color: var(--accent-blue);
}

.tag[data-tone='red'] {
  background-color: var(--accent-red-bg);
  color: var(--accent-red);
  border-color: color-mix(in srgb, var(--accent-red) 55%, transparent);
}

.tag[data-tone='violet'] {
  background-color: light-dark(#f5f3ff, #221b33);
  color: light-dark(#6d28d9, #c4b5fd);
  border-color: color-mix(in srgb, light-dark(#6d28d9, #c4b5fd) 55%, transparent);
}

.tag[data-tone='teal'] {
  background-color: light-dark(#f0fdfa, #0b2422);
  color: light-dark(#0f766e, #5eead4);
  border-color: color-mix(in srgb, light-dark(#0f766e, #5eead4) 55%, transparent);
}

.tag[data-tone='orange'] {
  background-color: light-dark(#fff7ed, #2a1a0b);
  color: light-dark(#c2410c, #fdba74);
  border-color: color-mix(in srgb, light-dark(#c2410c, #fdba74) 55%, transparent);
}

.tag-overflow {
  cursor: default;
}

.pr-title {
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--ink-primary);
  overflow-wrap: anywhere;
}

.pr-summary {
  font-size: 0.8125rem;
  color: var(--ink-secondary);
  overflow-wrap: anywhere;
}

.pr-labels-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
}

.pr-metrics-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.75rem;
  margin-top: 0.15rem;
}

.ci-mini {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.ci-mini-track {
  display: flex;
  width: 4.5rem;
  height: 0.375rem;
  border-radius: 999px;
  overflow: hidden;
  background-color: var(--bg-surface-muted);
}

.ci-pass {
  background-color: var(--accent-emerald);
}

.ci-pend {
  background-color: var(--accent-blue);
}

.ci-fail {
  background-color: var(--accent-red);
}

.ci-summary-text {
  font-size: 0.72rem;
  color: var(--ink-secondary);
  white-space: nowrap;
}

.ci-summary-text[data-state='failing'] {
  color: var(--accent-red);
  font-weight: 600;
}

.ci-summary-text[data-state='pending'] {
  color: var(--accent-blue);
}

.ci-summary-text[data-state='none'] {
  color: var(--ink-muted);
}

.diff-stats {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.75rem;
}

.diff-add {
  color: var(--accent-emerald);
}

.diff-del {
  color: var(--accent-red);
}

.diff-bar {
  display: inline-flex;
  width: 2.25rem;
  height: 0.32rem;
  border-radius: 999px;
  overflow: hidden;
  background-color: var(--bg-surface-muted);
}

.diff-bar-add {
  background-color: var(--accent-emerald);
}

.diff-bar-del {
  background-color: var(--accent-red);
}

.diff-files,
.idle-age {
  color: var(--ink-muted);
}

.pr-card-actions {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 0.4rem;
  padding: 0.45rem 0.75rem 0.55rem;
  border-top: 1px solid color-mix(in srgb, var(--border-subtle) 65%, transparent);
}

.pr-actions-spacer {
  flex: 1 1 auto;
  min-inline-size: 0;
}

.rerun-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-block-size: var(--target-size, 2rem);
  min-inline-size: var(--target-size, 2rem);
  padding: 0.25rem 0.6rem;
  border-radius: 0.375rem;
  border: 1px solid var(--accent-amber);
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.rerun-btn:hover:not([aria-disabled='true']) {
  background-color: var(--accent-amber);
  color: light-dark(#ffffff, #0b1017);
}

.rerun-btn.queued {
  border-color: var(--accent-emerald);
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
}

.rerun-btn[aria-disabled='true'] {
  cursor: default;
  opacity: 0.85;
}

.sync-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-block-size: var(--target-size, 2rem);
  min-inline-size: var(--target-size, 2rem);
  padding: 0.25rem 0.6rem;
  border-radius: 0.375rem;
  border: 1px solid var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.sync-btn:hover:not([aria-disabled='true']) {
  background-color: var(--accent-blue);
  color: var(--text-on-accent);
}

.sync-btn.synced {
  border-color: var(--accent-emerald);
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
}

.sync-btn[aria-disabled='true'] {
  cursor: default;
  opacity: 0.85;
}

.sync-error {
  margin: 0 0.875rem 0.65rem;
  padding: 0.4rem 0.6rem;
  border-radius: 0.35rem;
  background-color: var(--accent-red-bg);
  color: var(--accent-red);
  font-size: 0.78rem;
  overflow-wrap: anywhere;
}

.external-link {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-block-size: var(--target-size, 2rem);
  min-inline-size: var(--target-size, 2rem);
  border-radius: 0.375rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-secondary);
  font-size: 0.85rem;
  text-decoration: none;
}

.external-link:hover {
  color: var(--ink-primary);
  border-color: var(--border-strong);
}

@media (max-width: 639px) {
  .pr-key {
    font-size: 0.8rem;
  }

  .pr-summary {
    font-size: 0.875rem;
  }

  .ci-summary-text {
    font-size: 0.75rem;
  }

  .tag {
    font-size: 0.72rem;
  }
}

@media (pointer: coarse) {
  .pr-select-wrap {
    min-inline-size: var(--target-size, 2.75rem);
    min-block-size: var(--target-size, 2.75rem);
    justify-content: center;
    padding: 0.35rem 0.25rem;
  }

  .pr-select-checkbox {
    inline-size: 1.1rem;
    block-size: 1.1rem;
    opacity: 0.65;
  }

  .menu-hint {
    display: none;
  }
}
</style>
