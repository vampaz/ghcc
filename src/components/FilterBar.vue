<template>
  <section class="filter-bar" aria-label="Pull request filters">
    <div class="filter-group" role="group" aria-label="Queue ownership">
      <button
        v-for="opt in viewOptions"
        :key="opt.value"
        type="button"
        class="seg-btn"
        :class="{ active: view === opt.value }"
        :aria-pressed="view === opt.value"
        @click="$emit('update:view', opt.value)"
      >
        {{ opt.label }}
      </button>
    </div>

    <div class="mobile-view-select">
      <label for="pr-view" class="visually-hidden">Queue ownership</label>
      <select id="pr-view" class="view-select" :value="view" @change="onViewChange">
        <option v-for="opt in viewOptions" :key="opt.value" :value="opt.value">
          {{ opt.label }}
        </option>
      </select>
    </div>

    <div class="control-item search-wrap">
      <label for="pr-search" class="visually-hidden">Search pull requests</label>
      <input
        id="pr-search"
        ref="searchInputRef"
        type="search"
        class="search-input"
        placeholder="Search PRs, branches…"
        :value="q"
        @beforeinput="onBeforeInput"
        @input="onQueryInput"
      />
      <kbd v-if="!q" class="search-kbd" aria-hidden="true">/</kbd>
    </div>

    <button
      type="button"
      class="map-toggle"
      :class="{ active: activityMap }"
      :aria-pressed="activityMap"
      aria-label="Activity map"
      :title="activityMap ? 'Return to queue' : 'Show branch activity by repository'"
      @click="$emit('update:activityMap', !activityMap)"
    >
      <CarbonIcon name="branch" :size="15" />
      <span>Map</span>
    </button>

    <button
      type="button"
      class="mobile-filters-toggle"
      :class="{ active: mobileFiltersOpen || secondaryActiveCount > 0 }"
      :aria-expanded="mobileFiltersOpen ? 'true' : 'false'"
      aria-controls="mobile-secondary-filters"
      @click="mobileFiltersOpen = !mobileFiltersOpen"
    >
      <span>Filters</span>
      <span v-if="secondaryActiveCount > 0" class="mobile-filters-badge mono-num">
        {{ secondaryActiveCount }}
      </span>
      <CarbonIcon
        name="chevron-down"
        :size="13"
        class="mobile-filters-chevron"
        :class="{ open: mobileFiltersOpen }"
      />
    </button>

    <div
      id="mobile-secondary-filters"
      class="secondary-filters"
      :class="{ open: mobileFiltersOpen }"
    >
      <label for="include-drafts" class="drafts-checkbox" :class="{ active: drafts }">
        <input
          id="include-drafts"
          type="checkbox"
          class="drafts-checkbox-input"
          :checked="drafts"
          @change="onDraftsChange"
        />
        <span class="drafts-checkbox-label">
          Include drafts
          <span class="drafts-count mono-num">({{ draftCount }})</span>
        </span>
      </label>

      <label
        for="include-snoozed"
        class="drafts-checkbox"
        :class="{ active: snoozed, muted: snoozedCount === 0 && !snoozed }"
      >
        <input
          id="include-snoozed"
          type="checkbox"
          class="drafts-checkbox-input"
          :checked="snoozed"
          @change="onSnoozedChange"
        />
        <span class="drafts-checkbox-label">
          Show snoozed
          <span class="drafts-count mono-num">({{ snoozedCount }})</span>
        </span>
      </label>

      <RepoPicker
        :pull-requests="pullRequests"
        :repo-selection="repoSelection"
        :include-drafts="drafts"
        @toggle-repo="onToggleRepo"
        @toggle-all="onToggleAll"
      />

      <PresetPicker
        :saved-presets="savedPresets"
        :saving="presetsSaving"
        :error="presetsError"
        :active-preset-name="activePresetName"
        @apply-preset="$emit('apply-preset', $event)"
        @save-preset="$emit('save-preset', $event)"
        @delete-preset="$emit('delete-preset', $event)"
      />

      <button
        v-if="activityMap"
        type="button"
        class="dependencies-toggle"
        :class="{ active: dependenciesOnly }"
        :aria-pressed="dependenciesOnly"
        title="Show only PRs that block or depend on a visible PR in another repository"
        @click="$emit('update:dependenciesOnly', !dependenciesOnly)"
      >
        <CarbonIcon name="arrow-right" :size="14" />
        <span>Dependencies only</span>
      </button>
      <button
        v-else
        type="button"
        class="mission-toggle-btn"
        :class="{ active: groupByMission, muted: missionCount === 0 && !groupByMission }"
        :aria-pressed="groupByMission ? 'true' : 'false'"
        @click="$emit('update:groupByMission', !groupByMission)"
      >
        <CarbonIcon name="branch" :size="13" />
        <span>Group by mission</span>
        <span class="mission-count mono-num">({{ missionCount }})</span>
      </button>
    </div>

    <button
      v-if="bucket"
      type="button"
      class="filter-chip bucket-chip"
      :aria-label="`Clear ${bucketLabel} filter`"
      @click="$emit('update:bucket', '')"
    >
      <span>{{ bucketLabel }}</span>
      <CarbonIcon name="close" :size="14" />
    </button>

    <button
      v-if="staleOnly"
      type="button"
      class="filter-chip"
      aria-label="Clear Stale > 3d filter"
      @click="$emit('update:staleOnly', false)"
    >
      <span>Stale &gt; 3d</span>
      <CarbonIcon name="close" :size="14" />
    </button>

    <button v-if="hasActiveFilters" type="button" class="clear-btn" @click="$emit('clear')">
      Clear
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import CarbonIcon from '@/components/CarbonIcon.vue';
import PresetPicker from '@/components/PresetPicker.vue';
import RepoPicker from '@/components/RepoPicker.vue';
import type { BucketFilter, RepoSelection, ViewFilter } from '@/composables/use-url-state';
import type { PrView, SavedFilterPreset } from '@/types/pr';

interface Props {
  view: ViewFilter;
  bucket: BucketFilter;
  q: string;
  repoSelection: RepoSelection;
  pullRequests: PrView[];
  drafts: boolean;
  draftCount: number;
  snoozed?: boolean;
  snoozedCount?: number;
  staleOnly?: boolean;
  activityMap?: boolean;
  dependenciesOnly?: boolean;
  groupByMission?: boolean;
  missionCount?: number;
  savedPresets?: SavedFilterPreset[];
  presetsSaving?: boolean;
  presetsError?: string | null;
  activePresetName?: string | null;
}

const props = withDefaults(defineProps<Props>(), {
  snoozed: false,
  snoozedCount: 0,
  staleOnly: false,
  activityMap: false,
  dependenciesOnly: false,
  groupByMission: false,
  missionCount: 0,
  savedPresets: () => [],
  presetsSaving: false,
  presetsError: null,
  activePresetName: null,
});

const emit = defineEmits<{
  'update:view': [value: ViewFilter];
  'update:bucket': [value: BucketFilter];
  'update:q': [value: string];
  toggleRepo: [repo: string, allRepos: string[]];
  toggleAll: [allRepos: string[]];
  'update:drafts': [value: boolean];
  'update:snoozed': [value: boolean];
  'update:staleOnly': [value: boolean];
  'update:activityMap': [value: boolean];
  'update:dependenciesOnly': [value: boolean];
  'update:groupByMission': [value: boolean];
  'apply-preset': [filters: SavedFilterPreset['filters']];
  'save-preset': [name: string];
  'delete-preset': [id: string];
  clear: [];
}>();

const searchInputRef = ref<HTMLInputElement | null>(null);
const mobileFiltersOpen = ref<boolean>(false);
let suppressSlashUntil = 0;

const viewOptions: Array<{ value: ViewFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'mine', label: 'Mine' },
  { value: 'review', label: 'To Review' },
  { value: 'team', label: 'Team' },
];

const bucketLabel = computed<string>(() => {
  switch (props.bucket) {
    case 'needs-me':
      return 'Needs You';
    case 'ready':
      return 'Ready to Merge';
    case 'waiting':
      return 'Waiting';
    case 'ci-failing':
      return 'CI Health · Failing';
    case 'draft':
      return 'Drafts';
    default:
      return '';
  }
});

const secondaryActiveCount = computed<number>(() => {
  let count = 0;
  if (props.drafts) {
    count++;
  }
  if (props.snoozed) {
    count++;
  }
  if (props.repoSelection.mode !== 'all') {
    count++;
  }
  if (props.activityMap ? props.dependenciesOnly : props.groupByMission) {
    count++;
  }
  return count;
});

const hasActiveFilters = computed<boolean>(() => {
  return (
    props.view !== 'all' ||
    props.bucket !== '' ||
    props.q.trim() !== '' ||
    props.repoSelection.mode !== 'all' ||
    props.drafts ||
    props.snoozed ||
    props.staleOnly ||
    (props.activityMap ? props.dependenciesOnly : props.groupByMission)
  );
});

function onViewChange(event: Event): void {
  emit('update:view', (event.target as HTMLSelectElement).value as ViewFilter);
}

function onDraftsChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  emit('update:drafts', input.checked);
}

function onSnoozedChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  emit('update:snoozed', input.checked);
}

function onToggleRepo(repo: string, allRepos: string[]): void {
  emit('toggleRepo', repo, allRepos);
}

function onToggleAll(allRepos: string[]): void {
  emit('toggleAll', allRepos);
}

function onBeforeInput(event: Event): void {
  const inputEvent = event as InputEvent;
  if (performance.now() <= suppressSlashUntil && inputEvent.data === '/') {
    inputEvent.preventDefault();
    suppressSlashUntil = 0;
  }
}

function onQueryInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (performance.now() <= suppressSlashUntil && input.value === `${props.q}/`) {
    input.value = props.q;
    suppressSlashUntil = 0;
    return;
  }
  suppressSlashUntil = 0;
  emit('update:q', input.value);
}

function focusSearch(options: { suppressSlash?: boolean } = {}): void {
  if (options.suppressSlash) {
    suppressSlashUntil = performance.now() + 150;
  }
  searchInputRef.value?.focus();
}

defineExpose({ focusSearch });
</script>

<style scoped>
.filter-bar {
  inline-size: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem 0.6rem;
}

.filter-group {
  display: inline-flex;
  border-radius: 0.4rem;
  border: 1px solid var(--border-strong);
  overflow: hidden;
  background-color: var(--bg-surface);
}

.mobile-view-select {
  display: none;
}

.view-select {
  min-block-size: var(--target-size, 2rem);
  padding: 0.25rem 0.5rem;
  border-radius: 0.4rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-weight: 600;
  cursor: pointer;
}

.seg-btn {
  min-block-size: var(--target-size, 2rem);
  padding: 0.25rem 0.7rem;
  border: 0;
  border-right: 1px solid var(--border-subtle);
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
}

.seg-btn:last-child {
  border-right: 0;
}

.seg-btn.active {
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-weight: 600;
}

.drafts-checkbox.muted,
.mission-toggle-btn.muted {
  opacity: 0.62;
}

.drafts-checkbox {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-block-size: var(--target-size, 2rem);
  padding: 0.25rem 0.65rem;
  border-radius: 0.4rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}

.drafts-checkbox:hover {
  background-color: var(--bg-surface-hover);
  color: var(--ink-primary);
}

.drafts-checkbox.active {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-weight: 600;
}

.drafts-checkbox-input {
  width: 0.95rem;
  height: 0.95rem;
  margin: 0;
  accent-color: var(--accent-blue);
  cursor: pointer;
}

.drafts-checkbox-label {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.drafts-count {
  font-size: 0.75rem;
  color: var(--ink-muted);
}

.drafts-checkbox.active .drafts-count {
  color: inherit;
}

@supports not (accent-color: auto) {
  .drafts-checkbox-input {
    position: absolute;
    clip-path: inset(50%);
    overflow: hidden;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    border: 0;
    white-space: nowrap;
  }

  .drafts-checkbox-label {
    position: relative;
    padding-inline-start: 1.35rem;
  }

  .drafts-checkbox-label::before {
    content: '';
    position: absolute;
    inset-inline-start: 0;
    top: 50%;
    transform: translateY(-50%);
    width: 0.95rem;
    height: 0.95rem;
    border-radius: 0.2rem;
    border: 1.5px solid var(--border-strong);
    background-color: var(--bg-surface);
  }

  .drafts-checkbox-input:focus-visible + .drafts-checkbox-label::before {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .drafts-checkbox-input:checked + .drafts-checkbox-label::before {
    border-color: var(--accent-blue);
    background-color: var(--accent-blue);
  }

  .drafts-checkbox-input:checked + .drafts-checkbox-label::after {
    content: '✓';
    position: absolute;
    inset-inline-start: 0.15rem;
    top: 50%;
    transform: translateY(-50%);
    color: var(--text-on-accent);
    font-size: 0.72rem;
    font-weight: 700;
    line-height: 1;
  }
}

.control-item {
  min-width: 0;
}

.search-wrap {
  position: relative;
  flex: 1 1 13rem;
  max-inline-size: 24rem;
}

.search-input,
.filter-chip,
.clear-btn {
  min-block-size: var(--target-size, 2rem);
  padding: 0.25rem 0.625rem;
  border-radius: 0.4rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.8125rem;
}

.search-input {
  width: 100%;
  padding-inline-end: 2rem;
}

.search-kbd {
  position: absolute;
  inset-inline-end: 0.5rem;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
  padding: 0.05rem 0.35rem;
  border-radius: 0.25rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-muted);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  line-height: 1.25;
}

.filter-chip,
.clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  cursor: pointer;
  font-weight: 500;
}

.filter-chip {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.clear-btn {
  color: var(--ink-secondary);
}

.map-toggle,
.dependencies-toggle,
.mission-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  min-block-size: var(--target-size, 2rem);
  padding: 0.25rem 0.65rem;
  border-radius: 0.4rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.8125rem;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.map-toggle:hover,
.dependencies-toggle:hover,
.mission-toggle-btn:hover {
  background-color: var(--bg-surface-hover);
  color: var(--ink-primary);
}

.map-toggle.active,
.dependencies-toggle.active,
.mission-toggle-btn.active {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-weight: 600;
}

.mission-count {
  font-size: 0.72rem;
  opacity: 0.85;
}

.mobile-filters-toggle {
  display: none;
  align-items: center;
  gap: 0.35rem;
  min-block-size: var(--target-size, 2rem);
  padding: 0.25rem 0.65rem;
  border-radius: 0.4rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.8125rem;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.mobile-filters-toggle:hover {
  background-color: var(--bg-surface-hover);
  color: var(--ink-primary);
}

.mobile-filters-toggle.active {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-weight: 600;
}

.mobile-filters-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 1.15rem;
  padding: 0 0.25rem;
  border-radius: 999px;
  background-color: var(--accent-blue);
  color: var(--text-on-accent);
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1.35;
}

.mobile-filters-chevron {
  transition: transform 120ms ease;
}

.mobile-filters-chevron.open {
  transform: rotate(180deg);
}

.secondary-filters {
  display: contents;
}

@media (max-width: 1023px) {
  .mobile-filters-toggle {
    display: inline-flex;
    flex: 0 0 auto;
  }

  .secondary-filters {
    display: none;
    flex: 1 1 100%;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    padding-top: 0.1rem;
  }

  .secondary-filters.open {
    display: flex;
  }
}

@media (max-width: 639px) {
  .filter-bar {
    gap: 0.45rem;
  }

  .map-toggle {
    justify-content: center;
    min-inline-size: var(--target-size);
    padding-inline: 0.35rem;
  }

  .map-toggle :deep(svg) {
    display: none;
  }

  .filter-group {
    display: none;
  }

  .mobile-view-select {
    display: inline-flex;
    flex: 0 0 auto;
  }

  .view-select {
    min-inline-size: 5.2rem;
  }

  .search-wrap {
    flex: 1 1 0;
    min-inline-size: 4.5rem;
    max-inline-size: none;
  }

  .bucket-chip {
    flex: 1 1 100%;
    justify-content: space-between;
  }
}

@media (max-width: 379px) {
  .filter-bar {
    gap: 0.25rem;
  }

  .view-select,
  .mobile-filters-toggle {
    padding-inline: 0.2rem;
  }

  .mobile-filters-chevron {
    display: none;
  }
}

@media (max-width: 639px), (pointer: coarse) {
  .search-input {
    padding-inline-end: 0.625rem;
  }

  .search-kbd {
    display: none;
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
