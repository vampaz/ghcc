<template>
  <section
    v-if="events.length > 0"
    class="recent-changes-strip"
    aria-label="Recent pull request changes"
  >
    <div class="changes-head">
      <button
        type="button"
        class="changes-toggle"
        :aria-expanded="expanded ? 'true' : 'false'"
        @click="expanded = !expanded"
      >
        <span class="changes-dot" aria-hidden="true"></span>
        <span class="changes-label">
          What just changed
          <span class="changes-count mono-num">({{ events.length }})</span>
        </span>
        <span v-if="!expanded && events[0]" class="changes-preview">
          · {{ events[0].summary }}
        </span>
      </button>

      <button type="button" class="changes-clear-btn" @click="$emit('clear')">Clear</button>
    </div>

    <ul v-if="expanded" role="list" class="changes-list">
      <li v-for="evt in events" :key="evt.id" class="change-row">
        <button
          type="button"
          class="change-btn"
          :disabled="evt.kind === 'closed'"
          @click="$emit('select-pr-key', evt.prKey)"
        >
          <span class="change-pill" :data-tone="evt.tone">{{ labelForKind(evt.kind) }}</span>
          <span class="change-summary">{{ evt.summary }}</span>
          <span class="change-title">{{ evt.title }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { SnapshotChangeEvent, SnapshotChangeKind } from '@/utils/snapshot-diff';

interface Props {
  events: SnapshotChangeEvent[];
}

defineProps<Props>();

defineEmits<{
  'select-pr-key': [prKey: string];
  clear: [];
}>();

const expanded = ref<boolean>(true);

function labelForKind(kind: SnapshotChangeKind): string {
  switch (kind) {
    case 'ready':
      return 'ready';
    case 'ci-green':
      return 'CI green';
    case 'ci-red':
      return 'CI fail';
    case 'approved':
      return 'approved';
    case 'changes-requested':
      return 'changes';
    case 'conflicted':
      return 'conflict';
    case 'review-requested':
      return 'review';
    case 'closed':
      return 'closed';
  }
}
</script>

<style scoped>
.recent-changes-strip {
  border-radius: 0.5rem;
  border: 1px solid color-mix(in srgb, var(--accent-blue) 40%, var(--border-subtle));
  background-color: color-mix(in srgb, var(--accent-blue-bg) 35%, var(--bg-surface));
  padding: 0.45rem 0.7rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.changes-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.changes-toggle {
  flex: 1 1 auto;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink-primary);
  font-size: 0.8rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.changes-dot {
  inline-size: 0.48rem;
  block-size: 0.48rem;
  border-radius: 999px;
  background-color: var(--accent-blue);
  flex: 0 0 auto;
}

.changes-count {
  color: var(--accent-blue);
}

.changes-preview {
  color: var(--ink-secondary);
  font-weight: 400;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.changes-clear-btn {
  flex: 0 0 auto;
  padding: 0.12rem 0.45rem;
  border-radius: 0.3rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
}

.changes-clear-btn:hover {
  color: var(--ink-primary);
  background-color: var(--bg-surface-hover);
}

.changes-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-block-size: 9rem;
  overflow-y: auto;
}

@media (pointer: coarse) {
  .changes-toggle,
  .changes-clear-btn,
  .change-btn {
    min-block-size: var(--target-size, 2.75rem);
  }

  .changes-clear-btn {
    padding-inline: 0.6rem;
  }
}

.change-btn {
  width: 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.28rem 0.45rem;
  border-radius: 0.35rem;
  border: 0;
  background: transparent;
  color: var(--ink-primary);
  font-size: 0.78rem;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}

.change-btn:hover:not(:disabled) {
  background-color: var(--bg-surface-hover);
}

.change-btn:disabled {
  opacity: 0.72;
  cursor: default;
}

.change-pill {
  flex: 0 0 auto;
  padding: 0.06rem 0.38rem;
  border-radius: 0.28rem;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-secondary);
}

.change-pill[data-tone='ok'] {
  border-color: var(--accent-emerald);
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
}

.change-pill[data-tone='red'] {
  border-color: var(--accent-red);
  background-color: var(--accent-red-bg);
  color: var(--accent-red);
}

.change-pill[data-tone='amber'] {
  border-color: var(--accent-amber);
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
}

.change-pill[data-tone='blue'] {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.change-summary {
  flex: 0 1 auto;
  min-width: 0;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.change-title {
  flex: 1 1 8rem;
  min-width: 0;
  color: var(--ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 639px) {
  .change-title {
    display: none;
  }
}
</style>
