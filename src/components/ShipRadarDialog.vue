<template>
  <dialog
    ref="dialogRef"
    class="ship-radar-dialog"
    aria-labelledby="ship-radar-title"
    @close="onDialogClose"
    @click="onBackdropClick"
  >
    <div class="radar-shell">
      <header class="radar-header">
        <div class="radar-title-group">
          <h2 id="ship-radar-title" class="radar-title">Release status</h2>
          <span class="radar-sub">
            Merged pull requests waiting for a release or tag across active repositories
          </span>
        </div>
        <div class="radar-header-actions">
          <button
            type="button"
            class="radar-btn"
            :disabled="radarState.status === 'loading'"
            @click="$emit('refresh')"
          >
            <CarbonIcon name="renew" :size="13" />
            <span>{{ radarState.status === 'loading' ? 'Loading...' : 'Refresh' }}</span>
          </button>
          <button type="button" class="radar-btn" autofocus @click="$emit('close')">
            <CarbonIcon name="close" :size="14" />
            <span>Close</span>
          </button>
        </div>
      </header>

      <div class="radar-body app-scroll">
        <div v-if="radarState.status === 'loading'" class="radar-empty">
          Checking recent releases, tags, and merged pull requests...
        </div>

        <div v-else-if="radarState.status === 'error'" class="radar-error" role="alert">
          <p>{{ radarState.error }}</p>
          <button type="button" class="radar-btn" @click="$emit('refresh')">Retry</button>
        </div>

        <div
          v-else-if="radarState.status === 'ready' && visibleRepositories.length === 0"
          class="radar-empty"
        >
          No active repositories found in the current snapshot.
        </div>

        <div v-else-if="radarState.status === 'ready'" class="radar-repo-list">
          <section
            v-for="repo in visibleRepositories"
            :key="repo.repository"
            class="radar-repo-card"
          >
            <div class="radar-repo-head">
              <div class="radar-repo-name-row">
                <h3 class="radar-repo-name mono-num">{{ repo.repository }}</h3>
                <span class="radar-branch-pill mono-num">{{ repo.defaultBranch }}</span>
                <span
                  class="radar-count-pill mono-num"
                  :data-tone="repo.unshippedCount > 0 ? 'amber' : 'ok'"
                >
                  {{
                    repo.mode === 'since-release'
                      ? `${repo.unshippedCount} unshipped`
                      : `${repo.unshippedCount} merged (14d)`
                  }}
                </span>
                <span v-if="repo.riskCount > 0" class="radar-count-pill mono-num" data-tone="red">
                  {{ repo.riskCount }} high-attention
                </span>
              </div>

              <div class="radar-ship-meta">
                <template v-if="repo.latestShip">
                  <span>Last {{ repo.latestShip.kind }}:</span>
                  <a
                    v-if="repo.latestShip.url"
                    :href="repo.latestShip.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="radar-release-link mono-num"
                  >
                    {{ repo.latestShip.name }}
                  </a>
                  <span v-else class="mono-num">{{ repo.latestShip.name }}</span>
                  <span class="mono-num">
                    ({{ formatRelativeAge(repo.latestShip.shippedAt, nowMs) }})
                  </span>
                </template>
                <span v-else>No releases or tags found — showing last 14 days merged</span>
              </div>
            </div>

            <p v-if="repo.unshippedPulls.length === 0" class="radar-clean-note">
              All merged pull requests on {{ repo.defaultBranch }} have shipped.
            </p>

            <ul v-else role="list" class="radar-pr-list">
              <li v-for="pr in repo.unshippedPulls" :key="pr.number" class="radar-pr-row">
                <a :href="pr.url" target="_blank" rel="noopener noreferrer" class="radar-pr-link">
                  <span class="radar-pr-num mono-num">#{{ pr.number }}</span>
                  <span class="radar-pr-title" :title="pr.title">{{ pr.title }}</span>
                  <span class="radar-pr-meta mono-num">
                    @{{ pr.author }} · {{ formatRelativeAge(pr.mergedAt, nowMs) }}
                  </span>
                  <CarbonIcon name="launch" :size="12" class="radar-pr-launch" />
                </a>
                <div v-if="pr.riskLabels.length > 0" class="radar-risk-tags">
                  <span v-for="label in pr.riskLabels" :key="label" class="radar-risk-pill">
                    {{ label }}
                  </span>
                </div>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import CarbonIcon from '@/components/CarbonIcon.vue';
import {
  ALL_REPOS_SELECTION,
  matchesRepoSelection,
  type RepoSelection,
} from '@/composables/use-url-state';
import { IDLE_SHIP_RADAR_STATE, type ShipRadarState } from '@/composables/use-dashboard-state';
import { formatRelativeAge } from '@/utils/format';

interface Props {
  open: boolean;
  radarState?: ShipRadarState;
  repoSelection?: RepoSelection;
  nowMs: number;
}

const props = withDefaults(defineProps<Props>(), {
  radarState: () => IDLE_SHIP_RADAR_STATE,
  repoSelection: () => ALL_REPOS_SELECTION,
});

const visibleRepositories = computed(() => {
  if (props.radarState.status !== 'ready') {
    return [];
  }
  return props.radarState.data.repositories.filter((repo) =>
    matchesRepoSelection(props.repoSelection, repo.repository),
  );
});

const emit = defineEmits<{
  close: [];
  refresh: [];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);

watch(
  () => props.open,
  (isOpen) => {
    const dialog = dialogRef.value;
    if (!dialog) {
      return;
    }
    if (isOpen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open || dialog.hasAttribute('open')) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  },
  { immediate: true },
);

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
</script>

<style scoped>
.ship-radar-dialog {
  inline-size: min(54rem, calc(100vw - 1.5rem));
  max-inline-size: none;
  margin: auto;
  padding: 0;
  border-radius: 0.65rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: 0 22px 54px rgb(0 0 0 / 0.45);
  overflow: hidden;
}

.ship-radar-dialog::backdrop {
  background-color: rgb(6 10 16 / 0.58);
}

.radar-shell {
  display: flex;
  flex-direction: column;
  max-block-size: min(82dvh, 44rem);
}

.radar-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.9rem 1.15rem;
  border-bottom: 1px solid var(--border-subtle);
}

.radar-title-group {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.radar-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.radar-sub {
  font-size: 0.76rem;
  color: var(--ink-secondary);
}

.radar-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.radar-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-block-size: var(--target-size, 1.9rem);
  padding: 0.2rem 0.6rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface-muted);
  color: var(--ink-primary);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.radar-btn:hover:not(:disabled) {
  background-color: var(--bg-surface-hover);
}

.radar-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.radar-body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 0.9rem 1.15rem 1.15rem;
}

.radar-empty,
.radar-error {
  padding: 1.5rem 1rem;
  text-align: center;
  font-size: 0.84rem;
  color: var(--ink-secondary);
}

.radar-error {
  color: var(--accent-red);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.radar-repo-list {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.radar-repo-card {
  border-radius: 0.5rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  padding: 0.75rem 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.radar-repo-head {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.radar-repo-name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.radar-repo-name {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 700;
}

.radar-branch-pill,
.radar-count-pill {
  padding: 0.08rem 0.4rem;
  border-radius: 0.3rem;
  font-size: 0.7rem;
  font-weight: 600;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
}

.radar-count-pill[data-tone='amber'] {
  border-color: color-mix(in srgb, var(--accent-amber) 50%, transparent);
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
}

.radar-count-pill[data-tone='ok'] {
  border-color: color-mix(in srgb, var(--accent-emerald) 50%, transparent);
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
}

.radar-count-pill[data-tone='red'] {
  border-color: color-mix(in srgb, var(--accent-red) 55%, transparent);
  background-color: var(--accent-red-bg);
  color: var(--accent-red);
}

.radar-ship-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.74rem;
  color: var(--ink-secondary);
}

.radar-release-link {
  color: var(--accent-blue);
  text-decoration: none;
  font-weight: 600;
}

.radar-release-link:hover {
  text-decoration: underline;
}

.radar-clean-note {
  margin: 0;
  font-size: 0.78rem;
  color: var(--accent-emerald);
}

.radar-pr-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.radar-pr-row {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.4rem 0.5rem;
  border-radius: 0.35rem;
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

.radar-pr-link {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--ink-primary);
  text-decoration: none;
  font-size: 0.8rem;
}

.radar-pr-link:hover .radar-pr-title {
  text-decoration: underline;
}

.radar-pr-num {
  flex: 0 0 auto;
  font-weight: 700;
  color: var(--accent-blue);
}

.radar-pr-title {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.radar-pr-meta {
  flex: 0 0 auto;
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.radar-pr-launch {
  flex: 0 0 auto;
  color: var(--ink-muted);
}

.radar-risk-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.radar-risk-pill {
  padding: 0.06rem 0.36rem;
  border-radius: 0.25rem;
  font-size: 0.68rem;
  font-weight: 700;
  border: 1px solid color-mix(in srgb, var(--accent-red) 50%, transparent);
  background-color: var(--accent-red-bg);
  color: var(--accent-red);
}

@media (max-width: 639px) {
  .ship-radar-dialog {
    inline-size: calc(100vw - 1rem);
  }

  .radar-shell {
    max-block-size: min(88dvh, 44rem);
  }

  .radar-header {
    padding: 0.75rem 0.875rem;
  }

  .radar-body {
    padding: 0.75rem 0.875rem max(1rem, env(safe-area-inset-bottom, 0px));
  }

  .radar-repo-card {
    padding: 0.65rem 0.7rem;
  }

  .radar-pr-link {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: auto auto;
    align-items: start;
    gap: 0.2rem 0.4rem;
  }

  .radar-pr-num {
    grid-column: 1;
    grid-row: 1;
    line-height: 1.35;
  }

  .radar-pr-title {
    grid-column: 2 / 4;
    grid-row: 1;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    line-height: 1.35;
    overflow-wrap: break-word;
  }

  .radar-pr-meta {
    grid-column: 1 / 3;
    grid-row: 2;
  }

  .radar-pr-launch {
    grid-column: 3;
    grid-row: 2;
    align-self: center;
    justify-self: end;
  }
}
</style>
