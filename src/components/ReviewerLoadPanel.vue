<template>
  <section
    v-if="entries.length > 0"
    class="rail-card reviewer-load-panel"
    aria-labelledby="reviewer-load-heading"
  >
    <div class="rail-head">
      <h2 id="reviewer-load-heading" class="rail-title">Reviewer Load</h2>
      <span class="rail-count mono-num">{{ entries.length }}</span>
    </div>

    <ul role="list" class="load-list">
      <li v-for="entry in visibleEntries" :key="entry.login" class="load-item">
        <button
          type="button"
          class="load-btn"
          :class="{ active: activeQuery.toLowerCase() === `reviewer:${entry.login.toLowerCase()}` }"
          :title="`Filter PRs awaiting ${entry.login} (${entry.pendingCount} pending, oldest ${entry.oldestIdleDays}d idle)`"
          @click="$emit('filter-reviewer', entry.login)"
        >
          <div class="load-row-top">
            <span class="load-login mono-num">
              {{ entry.isTeam ? entry.login : `@${entry.login}` }}
            </span>
            <span class="load-meta mono-num">
              <span class="load-count" :data-level="entry.loadLevel">
                {{ entry.pendingCount }} pending
              </span>
              <span v-if="entry.oldestIdleDays > 0" class="load-age">
                · {{ entry.oldestIdleDays }}d max
              </span>
            </span>
          </div>
          <div class="load-bar-track" aria-hidden="true">
            <span
              class="load-bar-fill"
              :data-level="entry.loadLevel"
              :style="{ width: `${barPercent(entry.pendingCount)}%` }"
            ></span>
          </div>
        </button>
      </li>
    </ul>

    <button
      v-if="entries.length > 6"
      type="button"
      class="load-expand-btn"
      @click="showAll = !showAll"
    >
      {{ showAll ? 'Show top 6' : `Show all ${entries.length} reviewers` }}
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ReviewerLoadEntry } from '@/utils/reviewer-load';

interface Props {
  entries: ReviewerLoadEntry[];
  activeQuery?: string;
}

const props = withDefaults(defineProps<Props>(), {
  activeQuery: '',
});

defineEmits<{
  'filter-reviewer': [login: string];
}>();

const showAll = ref<boolean>(false);

const maxPending = computed<number>(() =>
  Math.max(1, ...props.entries.map((entry) => entry.pendingCount)),
);

const visibleEntries = computed<ReviewerLoadEntry[]>(() =>
  showAll.value ? props.entries : props.entries.slice(0, 6),
);

function barPercent(count: number): number {
  return Math.max(12, Math.round((count / maxPending.value) * 100));
}
</script>

<style scoped>
.rail-card {
  padding: 0.875rem;
  border-radius: 0.5rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.rail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.rail-title {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.rail-count {
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--ink-muted);
}

.load-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.load-btn {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 0.45rem 0.55rem;
  border-radius: 0.4rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-primary);
  text-align: left;
  cursor: pointer;
}

.load-btn:hover {
  border-color: var(--border-strong);
  background-color: var(--bg-surface-hover);
}

.load-btn.active {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
}

.load-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.load-login {
  font-size: 0.78rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.load-meta {
  flex: 0 0 auto;
  font-size: 0.72rem;
  color: var(--ink-secondary);
}

.load-count[data-level='heavy'] {
  color: var(--accent-red);
  font-weight: 700;
}

.load-count[data-level='moderate'] {
  color: var(--accent-amber);
  font-weight: 600;
}

.load-count[data-level='light'] {
  color: var(--accent-emerald);
  font-weight: 600;
}

.load-age {
  color: var(--ink-muted);
}

.load-bar-track {
  inline-size: 100%;
  block-size: 0.25rem;
  border-radius: 999px;
  background-color: var(--border-subtle);
  overflow: hidden;
}

.load-bar-fill {
  display: block;
  block-size: 100%;
  border-radius: 999px;
  background-color: var(--accent-emerald);
}

.load-bar-fill[data-level='moderate'] {
  background-color: var(--accent-amber);
}

.load-bar-fill[data-level='heavy'] {
  background-color: var(--accent-red);
}

.load-expand-btn {
  align-self: flex-start;
  padding: 0.15rem 0.45rem;
  border: 0;
  background: transparent;
  color: var(--accent-blue);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.load-expand-btn:hover {
  text-decoration: underline;
}
</style>
