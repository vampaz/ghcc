<template>
  <dialog
    ref="dialogRef"
    class="history-dialog"
    aria-labelledby="history-title"
    @close="onDialogClose"
    @click="onBackdropClick"
  >
    <div class="history-shell">
      <header class="history-header">
        <div>
          <h2 id="history-title" class="history-title">7-day history</h2>
          <p class="history-sub">CI health and queue trends recorded from each snapshot.</p>
        </div>
        <div class="history-actions">
          <button type="button" class="history-btn" :disabled="loading" @click="$emit('refresh')">
            {{ loading ? 'Loading…' : 'Refresh' }}
          </button>
          <button type="button" class="history-btn" autofocus @click="$emit('close')">Close</button>
        </div>
      </header>

      <div v-if="error" class="history-error" role="alert">
        <p>{{ error }}</p>
        <button type="button" class="history-btn" @click="$emit('refresh')">Retry</button>
      </div>

      <div v-else-if="loading && points.length === 0" class="history-empty">
        Loading recorded snapshots…
      </div>

      <div v-else-if="points.length === 0" class="history-empty">
        No snapshots recorded yet. History builds as ghcc polls GitHub.
      </div>

      <template v-else>
        <section class="history-summary" aria-label="Latest metrics">
          <div class="history-stat">
            <span class="history-stat-label">Open PRs</span>
            <span class="history-stat-value mono-num">{{ latest?.open ?? 0 }}</span>
          </div>
          <div class="history-stat">
            <span class="history-stat-label">Needs You</span>
            <span class="history-stat-value mono-num">{{ latest?.needsMe ?? 0 }}</span>
          </div>
          <div class="history-stat">
            <span class="history-stat-label">CI failing</span>
            <span class="history-stat-value mono-num">{{ latest?.ciFailing ?? 0 }}</span>
          </div>
          <div class="history-stat">
            <span class="history-stat-label">Avg age</span>
            <span class="history-stat-value mono-num">{{ latest?.avgAgeDays ?? 0 }}d</span>
          </div>
        </section>

        <section class="history-chart" aria-label="CI failing trend">
          <div class="history-chart-head">
            <span>CI failing over time</span>
            <span class="history-chart-range mono-num">
              {{ points.length }} snapshot{{ points.length === 1 ? '' : 's' }}
            </span>
          </div>
          <svg
            class="history-sparkline"
            viewBox="0 0 100 30"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polyline :points="failingPath" class="history-line history-line-fail" />
            <polyline :points="openPath" class="history-line history-line-open" />
          </svg>
          <div class="history-legend">
            <span><i class="legend-fail"></i> CI failing</span>
            <span><i class="legend-open"></i> Open PRs</span>
          </div>
        </section>

        <section class="history-table" aria-label="Recent snapshots">
          <div class="history-row history-row-head">
            <span>Recorded</span>
            <span>Open</span>
            <span>Needs You</span>
            <span>CI failing</span>
            <span>Avg age</span>
          </div>
          <div v-for="point in recentPoints" :key="point.fetchedAt" class="history-row">
            <span>{{ formatRecordedAt(point.fetchedAt) }}</span>
            <span class="mono-num">{{ point.open }}</span>
            <span class="mono-num">{{ point.needsMe }}</span>
            <span class="mono-num">{{ point.ciFailing }}</span>
            <span class="mono-num">{{ point.avgAgeDays }}d</span>
          </div>
        </section>
      </template>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { MetricsPoint } from '@/server/metrics-store';

interface Props {
  open: boolean;
  points: MetricsPoint[];
  loading?: boolean;
  error?: string | null;
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  error: null,
});

const emit = defineEmits<{
  close: [];
  refresh: [];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);

const latest = computed<MetricsPoint | null>(() => props.points.at(-1) ?? null);
const recentPoints = computed<MetricsPoint[]>(() => [...props.points].slice(-8).reverse());

function sparklinePath(values: number[]): string {
  if (values.length === 0) {
    return '';
  }
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? 100 / (values.length - 1) : 0;
  return values
    .map((value, index) => `${(index * step).toFixed(2)},${(28 - (value / max) * 26).toFixed(2)}`)
    .join(' ');
}

const failingPath = computed<string>(() => sparklinePath(props.points.map((p) => p.ciFailing)));
const openPath = computed<string>(() => sparklinePath(props.points.map((p) => p.open)));

function formatRecordedAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
}

function onDialogClose(): void {
  if (props.open) {
    emit('close');
  }
}

function onBackdropClick(event: MouseEvent): void {
  if (event.target === dialogRef.value) {
    emit('close');
  }
}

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
</script>

<style scoped>
.history-dialog {
  inline-size: min(44rem, calc(100vw - 1.5rem));
  margin-block-start: min(8vh, 4rem);
  margin-inline: auto;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: 0.65rem;
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: 0 22px 54px rgb(0 0 0 / 0.45);
}

.history-dialog::backdrop {
  background-color: rgb(6 10 16 / 0.58);
}

.history-shell {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  padding: 1rem 1.1rem 1.2rem;
}

.history-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.history-title {
  margin: 0;
  font-size: 1.05rem;
}

.history-sub {
  margin: 0.2rem 0 0;
  color: var(--ink-secondary);
  font-size: 0.78rem;
}

.history-actions {
  display: flex;
  gap: 0.4rem;
}

.history-btn {
  min-block-size: var(--target-size, 2rem);
  padding: 0.2rem 0.6rem;
  border: 1px solid var(--border-strong);
  border-radius: 0.35rem;
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

.history-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.history-error,
.history-empty {
  padding: 0.75rem;
  border-radius: 0.4rem;
  background-color: var(--bg-surface-muted);
  color: var(--ink-secondary);
  font-size: 0.8rem;
}

.history-error {
  color: var(--accent-red);
  background-color: var(--accent-red-bg);
}

.history-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
  gap: 0.5rem;
}

.history-stat {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: 0.4rem;
  background-color: var(--bg-surface-muted);
}

.history-stat-label {
  color: var(--ink-muted);
  font-size: 0.68rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.history-stat-value {
  font-size: 1.05rem;
  font-weight: 700;
}

.history-chart-head {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-block-end: 0.35rem;
  color: var(--ink-secondary);
  font-size: 0.75rem;
  font-weight: 600;
}

.history-sparkline {
  inline-size: 100%;
  block-size: 6rem;
  border: 1px solid var(--border-subtle);
  border-radius: 0.4rem;
  background-color: var(--bg-surface-muted);
}

.history-line {
  fill: none;
  stroke-width: 1.4;
  vector-effect: non-scaling-stroke;
}

.history-line-fail {
  stroke: var(--accent-red);
}

.history-line-open {
  stroke: var(--accent-blue);
}

.history-legend {
  display: flex;
  gap: 0.9rem;
  margin-block-start: 0.35rem;
  color: var(--ink-muted);
  font-size: 0.7rem;
}

.history-legend i {
  display: inline-block;
  inline-size: 0.6rem;
  block-size: 0.15rem;
  margin-inline-end: 0.25rem;
  vertical-align: middle;
}

.legend-fail {
  background-color: var(--accent-red);
}

.legend-open {
  background-color: var(--accent-blue);
}

.history-table {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.75rem;
}

.history-row {
  display: grid;
  grid-template-columns: 1.6fr repeat(4, 0.8fr);
  gap: 0.5rem;
  padding: 0.3rem 0.4rem;
  border-radius: 0.25rem;
}

.history-row:nth-child(even) {
  background-color: var(--bg-surface-muted);
}

.history-row-head {
  color: var(--ink-muted);
  font-weight: 700;
  text-transform: uppercase;
  font-size: 0.65rem;
}

@media (max-width: 600px) {
  .history-row {
    grid-template-columns: 1.4fr repeat(2, 0.7fr);
  }

  .history-row > :nth-child(4),
  .history-row > :nth-child(5) {
    display: none;
  }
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
