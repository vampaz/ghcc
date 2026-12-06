<template>
  <dialog
    ref="dialogRef"
    class="zen-dialog"
    aria-labelledby="zen-title"
    @cancel.prevent="$emit('close')"
    @close="onDialogClose"
    @keydown="onKeydown"
  >
    <div class="zen-shell">
      <header class="zen-header">
        <div>
          <h2 id="zen-title" class="zen-title">Zen triage</h2>
          <p class="zen-progress mono-num">
            {{ total === 0 ? 'Inbox Zero' : `${index + 1} / ${total}` }}
          </p>
        </div>
        <button type="button" class="zen-btn" @click="$emit('close')">Exit (Esc)</button>
      </header>

      <div v-if="!pr" class="zen-empty">
        <p class="zen-empty-title">Inbox Zero.</p>
        <p>Nothing needs you right now. Nice work.</p>
        <button type="button" class="zen-btn zen-primary" @click="$emit('close')">
          Return to dashboard
        </button>
      </div>

      <template v-else>
        <section class="zen-pr">
          <div class="zen-pr-top">
            <span class="zen-key mono-num">{{ pr.key }}</span>
            <span class="zen-age mono-num">{{ pr.ageDays }}d old · {{ pr.idleDays }}d idle</span>
          </div>
          <h3 class="zen-pr-title">{{ pr.title }}</h3>
          <p class="zen-summary">{{ pr.blockerSummary }}</p>
          <div class="zen-tags">
            <span v-for="tag in tags" :key="tag" class="zen-tag">{{ tag }}</span>
          </div>
          <a :href="pr.url" target="_blank" rel="noopener noreferrer" class="zen-link">
            Open on GitHub
          </a>
        </section>

        <p v-if="readOnly" class="zen-readonly" role="status">
          Read-only mode is on. Approve, merge, re-run, and snooze are disabled.
        </p>

        <div v-if="snoozeOpen" class="zen-snooze" role="group" aria-label="Snooze duration">
          <button type="button" class="zen-btn" :disabled="readOnly" @click="snooze(1)">
            1 hour
          </button>
          <button type="button" class="zen-btn" :disabled="readOnly" @click="snooze(4)">
            4 hours
          </button>
          <button type="button" class="zen-btn" :disabled="readOnly" @click="snooze(24)">
            Tomorrow
          </button>
          <button type="button" class="zen-btn" @click="snoozeOpen = false">Cancel</button>
        </div>

        <div class="zen-actions">
          <button
            type="button"
            class="zen-btn"
            :aria-disabled="readOnly ? 'true' : undefined"
            :title="readOnly ? 'Read-only mode is on' : 'Approve (a, twice)'"
            @click="onApprove"
          >
            {{ approveArmed ? 'Confirm approve' : 'Approve' }}
          </button>
          <button
            type="button"
            class="zen-btn zen-primary"
            :aria-disabled="readOnly ? 'true' : undefined"
            :title="readOnly ? 'Read-only mode is on' : 'Merge (m)'"
            @click="onMerge"
          >
            Merge
          </button>
          <button
            type="button"
            class="zen-btn"
            :aria-disabled="readOnly ? 'true' : undefined"
            :title="readOnly ? 'Read-only mode is on' : 'Re-run CI (r)'"
            @click="onRerun"
          >
            Re-run CI
          </button>
          <button
            type="button"
            class="zen-btn"
            :aria-disabled="readOnly ? 'true' : undefined"
            :title="readOnly ? 'Read-only mode is on' : 'Snooze (z)'"
            @click="onSnooze"
          >
            Snooze
          </button>
          <button type="button" class="zen-btn zen-next" @click="$emit('next')">
            Next (Space)
          </button>
        </div>

        <footer class="zen-footer">
          <span><kbd>Space</kbd>/<kbd>j</kbd> next</span>
          <span><kbd>k</kbd> previous</span>
          <span><kbd>a</kbd> approve</span>
          <span><kbd>m</kbd> merge</span>
          <span><kbd>r</kbd> re-run</span>
          <span><kbd>z</kbd> snooze</span>
          <span><kbd>Esc</kbd> exit</span>
        </footer>
      </template>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import type { PrView, SnoozeCondition } from '@/types/pr';
import { formatSnoozeBadge } from '@/utils/triage';

interface Props {
  open: boolean;
  pr: PrView | null;
  index: number;
  total: number;
  readOnly?: boolean;
}

const props = withDefaults(defineProps<Props>(), { readOnly: false });

const emit = defineEmits<{
  close: [];
  next: [];
  prev: [];
  approve: [pr: PrView];
  merge: [pr: PrView];
  rerun: [pr: PrView];
  snooze: [pr: PrView, condition: SnoozeCondition];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const approveArmed = ref(false);
const snoozeOpen = ref(false);

const tags = computed<string[]>(() => {
  const pr = props.pr;
  if (!pr) {
    return [];
  }
  const list: string[] = [];
  if (pr.ci.state === 'failing') {
    list.push(`CI ${pr.ci.failing.length} failing`);
  }
  if (pr.merge.state === 'conflicting') {
    list.push('conflict');
  }
  if ((pr.unresolvedThreadCount ?? 0) > 0) {
    list.push(`${pr.unresolvedThreadCount} unresolved`);
  }
  if (pr.isDraft) {
    list.push('draft');
  }
  if (pr.mission) {
    list.push(pr.mission.label);
  }
  if (pr.triage?.snoozeCondition) {
    list.push(formatSnoozeBadge(pr.triage.snoozeCondition, Date.now()));
  }
  return list;
});

watch(
  () => [props.pr?.key, props.open] as const,
  () => {
    approveArmed.value = false;
    snoozeOpen.value = false;
  },
);

watch(
  () => props.open,
  (isOpen) => {
    const dialog = dialogRef.value;
    if (!dialog) {
      return;
    }
    if (isOpen && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      void nextTick(() => dialog.querySelector<HTMLButtonElement>('button')?.focus());
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  },
  { immediate: true },
);

function onDialogClose(): void {
  if (props.open) {
    emit('close');
  }
}

function onApprove(): void {
  if (props.readOnly || !props.pr) {
    return;
  }
  if (!approveArmed.value) {
    approveArmed.value = true;
    return;
  }
  emit('approve', props.pr);
  approveArmed.value = false;
}

function onMerge(): void {
  if (props.readOnly || !props.pr) {
    return;
  }
  emit('merge', props.pr);
}

function onRerun(): void {
  if (props.readOnly || !props.pr) {
    return;
  }
  emit('rerun', props.pr);
}

function onSnooze(): void {
  if (props.readOnly || !props.pr) {
    return;
  }
  snoozeOpen.value = !snoozeOpen.value;
}

function snooze(hours: number): void {
  if (props.readOnly || !props.pr) {
    return;
  }
  emit('snooze', props.pr, {
    kind: 'until-time',
    untilIso: new Date(Date.now() + hours * 60 * 60 * 1000).toISOString(),
  });
  snoozeOpen.value = false;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
    return;
  }
  if (event.target instanceof HTMLElement && event.target.closest('a')) {
    return;
  }
  if (
    (event.key === ' ' || event.key === 'Enter') &&
    event.target instanceof HTMLElement &&
    event.target.closest('button, input, select, textarea')
  ) {
    return;
  }
  switch (event.key) {
    case ' ':
    case 'j':
    case 'ArrowRight':
      event.preventDefault();
      emit('next');
      break;
    case 'k':
    case 'ArrowLeft':
      event.preventDefault();
      emit('prev');
      break;
    case 'a':
      event.preventDefault();
      onApprove();
      break;
    case 'm':
      event.preventDefault();
      onMerge();
      break;
    case 'r':
      event.preventDefault();
      onRerun();
      break;
    case 'z':
      event.preventDefault();
      onSnooze();
      break;
    case '1':
    case '2':
    case '3':
      if (snoozeOpen.value) {
        event.preventDefault();
        snooze(event.key === '1' ? 1 : event.key === '2' ? 4 : 24);
      }
      break;
  }
}

onUnmounted(() => {
  if (dialogRef.value?.open) {
    dialogRef.value.close();
  }
});
</script>

<style scoped>
.zen-dialog {
  inline-size: min(46rem, calc(100vw - 1.25rem));
  margin-block-start: min(7vh, 3.5rem);
  margin-inline: auto;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: 0.7rem;
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: 0 26px 64px rgb(0 0 0 / 0.5);
}

.zen-dialog::backdrop {
  background-color: rgb(6 10 16 / 0.72);
}

.zen-shell {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.1rem 1.2rem 1.3rem;
}

.zen-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.zen-title {
  margin: 0;
  font-size: 1.1rem;
}

.zen-progress {
  margin: 0.15rem 0 0;
  color: var(--ink-muted);
  font-size: 0.8rem;
}

.zen-pr {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.9rem 1rem;
  border: 1px solid var(--border-subtle);
  border-radius: 0.5rem;
  background-color: var(--bg-surface-muted);
}

.zen-pr-top {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  color: var(--ink-muted);
  font-size: 0.72rem;
}

.zen-key {
  font-weight: 700;
}

.zen-pr-title {
  margin: 0;
  font-size: 1.15rem;
}

.zen-summary {
  margin: 0;
  color: var(--ink-secondary);
  font-size: 0.85rem;
}

.zen-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.zen-tag {
  padding: 0.08rem 0.4rem;
  border: 1px solid var(--border-strong);
  border-radius: 0.3rem;
  color: var(--ink-secondary);
  font-size: 0.7rem;
  font-weight: 600;
}

.zen-link {
  align-self: flex-start;
  color: var(--accent-blue);
  font-size: 0.78rem;
}

.zen-readonly {
  margin: 0;
  padding: 0.45rem 0.6rem;
  border-radius: 0.35rem;
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
  font-size: 0.78rem;
}

.zen-actions,
.zen-snooze {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.zen-btn {
  min-block-size: var(--target-size, 2rem);
  padding: 0.25rem 0.7rem;
  border: 1px solid var(--border-strong);
  border-radius: 0.35rem;
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.zen-btn:disabled,
.zen-btn[aria-disabled='true'] {
  opacity: 0.55;
  cursor: default;
}

.zen-primary {
  border-color: var(--accent-emerald);
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
}

.zen-next {
  margin-inline-start: auto;
  border-color: var(--accent-blue);
  color: var(--accent-blue);
}

.zen-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  color: var(--ink-muted);
  font-size: 0.7rem;
}

.zen-footer kbd {
  padding: 0.05rem 0.25rem;
  border: 1px solid var(--border-subtle);
  border-radius: 0.2rem;
  background-color: var(--bg-surface-muted);
  font-family: var(--font-mono);
}

.zen-empty {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 1rem;
  border: 1px solid var(--border-subtle);
  border-radius: 0.5rem;
  background-color: var(--bg-surface-muted);
}

.zen-empty-title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
</style>
