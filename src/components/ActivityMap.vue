<template>
  <section class="activity-map app-scroll" aria-label="Activity map">
    <h1 id="action-queue" class="visually-hidden" tabindex="-1">Activity map</h1>
    <div v-if="!groups.length" class="map-sheet empty" role="status">
      <p v-if="isLoading">Loading activity from GitHub…</p>
      <template v-else-if="loadError">
        <p>{{ loadError }}</p>
        <button type="button" class="inspect" @click="$emit('retry')">Retry</button>
      </template>
      <template v-else-if="hasFilters">
        <p v-if="dependenciesOnly">No cross-repository dependencies match these filters.</p>
        <p v-else>No pull requests match these filters.</p>
        <button type="button" class="inspect" @click="$emit('clear')">Clear filters</button>
      </template>
      <p v-else>No open pull requests to map.</p>
    </div>
    <div
      v-else
      ref="surface"
      class="map-content"
      :class="{ 'has-dependencies': connections.dependencies.length }"
      :style="{ '--tracks': connections.dependencies.length }"
    >
      <article v-for="group in charts" :key="group.repository" class="map-sheet">
        <header>
          <span class="mark"><CarbonIcon name="branch" :size="19" /></span>
          <div class="repo-title">
            <h2>{{ group.repository }}</h2>
            <span v-if="group.linked" class="linked-label">Linked PRs</span>
          </div>
          <span class="authors">
            <span class="author-dots" aria-hidden="true">
              <i v-for="lane in group.authors.slice(0, 9)" :key="lane" :style="laneStyle(lane)"></i>
            </span>
            {{ group.authors.length }} {{ group.authors.length === 1 ? 'author' : 'authors' }}
          </span>
        </header>

        <div
          class="chart"
          :class="{ dense: group.pulls.length > 16 }"
          :style="{ '--count': group.pulls.length }"
        >
          <div class="heading">
            <span class="base" :title="group.bases.join(', ')">
              <CarbonIcon name="branch" :size="14" />
              <span>{{
                group.bases.length === 1 ? group.bases[0] : group.bases.length + ' bases'
              }}</span>
            </span>
            <h3>Pull requests <span>{{ group.pulls.length }}</span></h3>
          </div>

          <template v-for="(pr, lane) in group.pulls" :key="pr.key">
            <div
              class="pull"
              :class="{ selected: selectedKey === pr.key, checked: checkedKeys.has(pr.key) }"
              :style="laneStyle(lane)"
              @mouseenter="hoveredKey = pr.key"
              @mouseleave="hoveredKey = null"
              @focusin="focusedKey = pr.key"
              @focusout="focusedKey = null"
            >
              <button
                type="button"
                class="row"
                :data-pr-key="pr.key"
                :title="pr.title + ' · ' + pr.blockerSummary"
                @click="$emit('select', pr)"
              >
                <time :datetime="pr.updatedAt" :title="new Date(pr.updatedAt).toLocaleString()">{{
                  age(pr.updatedAt)
                }}</time>
                <span class="link-line" aria-hidden="true"></span>
                <span class="avatar" aria-hidden="true">
                  {{ pr.author.slice(0, 1).toUpperCase() }}
                  <img
                    v-if="pr.authorAvatarUrl"
                    :src="pr.authorAvatarUrl"
                    alt=""
                    loading="lazy"
                    referrerpolicy="no-referrer"
                    @error="hideImage"
                  />
                </span>
                <span class="copy">
                  <strong>{{ pr.title }}</strong>
                  <span class="meta">
                    <CarbonIcon v-if="checkedKeys.has(pr.key)" name="checkmark-filled" :size="14" />
                    <CarbonIcon v-if="pr.triage?.pinned" name="pin-filled" :size="14" />
                    <span>#{{ pr.number }}</span>
                    <span class="login">{{ pr.author }}</span>
                    <span class="branch" :title="pr.headRefName">{{ pr.headRefName }}</span>
                    <span v-if="group.bases.length > 1" class="target" :title="pr.baseRefName"
                      >→ {{ pr.baseRefName }}</span
                    >
                  </span>
                </span>
                <span v-if="pr.isDraft" class="ci">Draft</span>
                <span v-else-if="pr.ci.state !== 'none'" class="ci" :data-state="pr.ci.state">
                  <template v-if="pr.ci.state === 'pending'">
                    <progress
                      v-if="pr.ci.pending && !pr.ci.hiddenCount"
                      :value="pr.ci.passing"
                      :max="pr.ci.passing + pr.ci.pending"
                      aria-label="Checks passed"
                    ></progress>
                    Checking
                    <template v-if="pr.ci.pending && !pr.ci.hiddenCount"
                      >{{ pr.ci.passing }}/{{ pr.ci.passing + pr.ci.pending }}</template
                    >
                  </template>
                  <template v-else-if="pr.ci.state === 'failing'">CI failing</template>
                  <template v-else><CarbonIcon name="checkmark" :size="14" /> CI passed</template>
                </span>
                <span class="inspect">{{ pr.myAction === 'review' ? 'Review' : 'Inspect' }}</span>
              </button>
              <SnoozePicker
                compact
                :pr="pr"
                :now-ms="nowMs"
                :triage-state="triageStates[pr.key]"
                @snooze="(target, condition) => $emit('snooze', target, condition)"
                @unsnooze="$emit('unsnooze', $event)"
              />
              <div v-if="connections.links.has(pr.key)" class="connections">
                <button
                  v-for="[key, link] in connections.links.get(pr.key)"
                  :key="key"
                  type="button"
                  class="connection"
                  :style="link.track === undefined ? undefined : laneStyle(link.track)"
                  :title="'Go to ' + key + ' · ' + link.target.title"
                  @click="$emit('jump', key)"
                >
                  <CarbonIcon name="branch" :size="14" />
                  <span>{{ link.label }}</span>
                  <strong>{{ key }}</strong>
                  <CarbonIcon name="arrow-right" :size="14" />
                </button>
              </div>
            </div>
            <span
              aria-hidden="true"
              class="route"
              :style="{ ...laneStyle(lane), '--end': group.ends[lane] }"
            >
              <i class="future"></i>
              <i class="past"></i>
            </span>
          </template>

          <div class="divider">
            <time
              v-if="fetchedAt"
              :datetime="fetchedAt"
              :title="new Date(fetchedAt).toLocaleString()"
              >{{ snapshotTime }}</time
            >
            <span>Recent activity</span>
          </div>

          <button
            v-for="event in group.events"
            :key="event.pr.key + event.action"
            type="button"
            class="event row"
            :data-activity-key="event.pr.key"
            :style="laneStyle(event.lane)"
            :title="event.title + ' · ' + event.pr.key"
            @click="$emit('select', event.pr)"
          >
            <time :datetime="event.at" :title="new Date(event.at).toLocaleString()">{{
              age(event.at)
            }}</time>
            <span class="node" aria-hidden="true">
              <span v-if="event.actor" class="avatar">
                {{ event.actor.slice(0, 1).toUpperCase() }}
                <img
                  :key="event.avatar"
                  v-if="event.avatar"
                  :src="event.avatar"
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="hideImage"
                />
              </span>
            </span>
            <span class="copy">
              <strong>{{ event.title }}</strong>
              <span class="meta">
                <span>#{{ event.pr.number }}</span>
                <span v-if="event.actor" class="login">{{ event.actor }}</span>
                <span class="branch" :title="event.pr.headRefName">{{ event.pr.headRefName }}</span>
              </span>
            </span>
            <span class="action">{{ event.action }}</span>
          </button>
        </div>
      </article>
      <svg v-if="lines.length" class="dependency-lines" aria-hidden="true">
        <g
          v-for="(line, index) in lines"
          :key="line.from + ':' + line.to"
          class="dependency-line"
          :style="laneStyle(index)"
          :class="{ highlighted: line.from === activeKey || line.to === activeKey }"
        >
          <path :d="line.path" fill="none" stroke="currentColor" />
          <circle :cx="line.x" :cy="line.start" r="4" />
          <path :d="`M ${line.x - 2} ${line.end} l 9 -5 v 10 Z`" />
        </g>
      </svg>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watchPostEffect } from 'vue';
import CarbonIcon from '@/components/CarbonIcon.vue';
import SnoozePicker from '@/components/SnoozePicker.vue';
import type { PrTriageState } from '@/composables/use-dashboard-state';
import type { PrView, SnoozeCondition } from '@/types/pr';
import { type activityLinks, branchEvents, type groupActivityPulls } from '@/utils/activity-map';
import { formatRelativeAge } from '@/utils/format';

const props = defineProps<{
  groups: ReturnType<typeof groupActivityPulls>;
  connections: ReturnType<typeof activityLinks>;
  dependenciesOnly: boolean;
  nowMs: number;
  fetchedAt?: string;
  isLoading: boolean;
  loadError: string | null;
  hasFilters: boolean;
  selectedKey: string | null;
  checkedKeys: Set<string>;
  triageStates: Record<string, PrTriageState>;
}>();

defineEmits<{
  retry: [];
  clear: [];
  select: [pr: PrView];
  jump: [key: string];
  snooze: [pr: PrView, condition: SnoozeCondition];
  unsnooze: [pr: PrView];
}>();

const surface = useTemplateRef('surface');
const hoveredKey = ref<string | null>(null);
const focusedKey = ref<string | null>(null);
const activeKey = computed(() => hoveredKey.value ?? focusedKey.value ?? props.selectedKey);
const lines = ref<ReturnType<typeof measureLines>>([]);

function measureLines(
  root: HTMLElement,
  { links, dependencies }: ReturnType<typeof activityLinks>,
) {
  const bounds = root.getBoundingClientRect();
  const edge = root.querySelector('article')!.getBoundingClientRect().right - bounds.left;
  const x = edge - 6;
  const starts: number[] = [];
  const ends: number[] = [];

  // Use the row centers in content coordinates so the arrows scroll with the cards.
  for (const row of root.querySelectorAll<HTMLElement>('[data-pr-key]')) {
    const key = row.dataset.prKey!;
    const peers = links.get(key);
    if (!peers) continue;
    const tracks = Array.from(peers.values()).flatMap((link) => link.track ?? []);
    if (!tracks.length) continue;
    const rect = row.getBoundingClientRect();
    const center = rect.top - bounds.top + rect.height / 2;
    const spacing = Math.min(15, rect.height / tracks.length);
    tracks.forEach((track, i) => {
      const points = dependencies[track]!.from === key ? starts : ends;
      points[track] = center + (i - (tracks.length - 1) / 2) * spacing;
    });
  }

  return dependencies.map(({ from, to }, index) => {
    const start = starts[index]!;
    const end = ends[index]!;
    const rail = edge + 10 + ((bounds.width - edge - 15) * (index + 1)) / dependencies.length;
    const bend = Math.sign(end - start) * 9;
    const path = `M ${x} ${start} H ${rail - 9} q 9 0 9 ${bend} V ${end - bend} q 0 ${bend} -9 ${bend} H ${x}`;
    return { from, to, x, start, end, path };
  });
}

watchPostEffect((onCleanup) => {
  const root = surface.value;
  const graph = props.connections;
  if (!root || !graph.dependencies.length) {
    lines.value = [];
    return;
  }
  const observer = new ResizeObserver(() => {
    lines.value = measureLines(root, graph);
  });
  observer.observe(root);
  onCleanup(() => observer.disconnect());
});

const charts = computed(() =>
  props.groups.map((group) => {
    const events = branchEvents(group.pulls);
    const ends: number[] = [];
    events.forEach((event, index) => {
      ends[event.lane] = index;
    });
    const authors = new Map<string, number>();
    group.pulls.forEach((pr, lane) => {
      if (!authors.has(pr.author)) authors.set(pr.author, lane);
    });
    return {
      ...group,
      events,
      authors: Array.from(authors.values()),
      ends,
    };
  }),
);

const snapshotTime = computed(
  () =>
    props.fetchedAt &&
    new Date(props.fetchedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
);

function age(date: string) {
  return formatRelativeAge(date, props.nowMs).replace(' ago', '');
}

function laneStyle(lane: number) {
  const color =
    lane < 5
      ? `var(--line-${lane})`
      : `light-dark(hsl(${lane * 137.5} 72% 39%), hsl(${lane * 137.5} 78% 72%))`;
  return { '--lane': lane, '--color': color };
}

function hideImage(event: Event) {
  (event.target as HTMLImageElement).hidden = true;
}
</script>

<style scoped>
.activity-map {
  --line-0: light-dark(#2363ef, #75a4ff);
  --line-1: light-dark(#07875d, #39d6a5);
  --line-2: light-dark(#b026c2, #ed86f5);
  --line-3: light-dark(#008599, #50d7e8);
  --line-4: light-dark(#7346db, #bba2ff);
  min-block-size: 0;
  padding-block-end: 1.25rem;
  container-type: inline-size;
}

.map-content {
  --gutter: min(calc(var(--tracks) * 0.7rem + 1.35rem), max(1.5rem, 7cqi), 6rem);
  position: relative;
  max-inline-size: calc(62rem + var(--gutter));
  margin-inline: auto;
  padding-right: var(--gutter);
}
.map-content:not(.has-dependencies) {
  --gutter: 0px;
}
.dependency-lines {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.dependency-line {
  color: var(--color);
  fill: currentColor;
  stroke-width: 2;
}
.dependency-lines:has(.highlighted) .dependency-line:not(.highlighted) {
  opacity: 0.25;
}
.dependency-line.highlighted {
  stroke-width: 3;
}
.map-sheet {
  --time: 4.25rem;
  --step: 1.75rem;
  --graph: calc(6 * var(--step));
  --pull: 4.5rem;
  --event: 3.5rem;
  --divider: 3rem;
  max-inline-size: 62rem;
  margin-inline: auto;
  border: 1px solid var(--border-subtle);
  border-radius: 1.1rem;
  padding: 1.25rem 1.75rem 1.75rem;
  background: var(--bg-surface);
  box-shadow: 0 4px 14px rgb(15 23 42 / 4%);
  font-size: 0.8125rem;
  color: var(--ink-muted);
}
.empty {
  text-align: center;
  padding-block: 3rem;
}
.empty button {
  cursor: pointer;
  margin: 0.75rem 0 0;
  min-height: var(--target-size);
}
.map-sheet + .map-sheet {
  margin-block-start: 1rem;
}
header,
.heading,
.row,
.meta,
.authors,
.base,
.ci,
.divider {
  display: flex;
  align-items: center;
}
header {
  gap: 0.65rem;
  margin-block-end: 1.25rem;
}
.mark,
.inspect,
h3 span,
.divider time {
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
  border-radius: 0.4rem;
  font-weight: 600;
}
.mark {
  display: grid;
  place-items: center;
  inline-size: 2rem;
  block-size: 2rem;
  flex: none;
}
h2,
h3,
strong {
  color: var(--ink-primary);
  font-weight: 600;
}
.repo-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.6rem;
}
.linked-label {
  color: var(--accent-blue);
  background: var(--accent-blue-bg);
  padding: 0.1rem 0.4rem;
  border-radius: 0.35rem;
  font-weight: 500;
}
h2 {
  font-size: 1rem;
  overflow-wrap: anywhere;
}
.authors {
  margin-inline-start: auto;
  gap: 0.23rem;
  white-space: nowrap;
}
.author-dots {
  display: flex;
  gap: 0.23rem;
}
.authors i {
  flex: none;
  inline-size: 0.45rem;
  block-size: 0.45rem;
  background: var(--color);
  border-radius: 50%;
}
.authors i:last-child {
  margin-inline-end: 0.25rem;
}
.chart {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  --pitch: min(var(--step), (var(--graph) - 2 * var(--step)) / max(1, var(--count) - 1));
}
.chart::before {
  content: '';
  position: absolute;
  left: var(--time);
  top: 1.25rem;
  bottom: 0;
  width: 1.5px;
  background: linear-gradient(var(--border-strong) 0%, var(--ink-secondary) 55%, transparent);
}
.heading {
  grid-row: 1;
  height: 2.5rem;
  position: relative;
}
.base {
  position: absolute;
  left: calc(var(--time) - 1.65rem);
  gap: 0.25rem;
  background: var(--bg-surface-muted);
  color: var(--ink-primary);
  padding: 0.15rem 0.5rem;
  border-radius: 0.4rem;
  max-width: var(--graph);
  font-weight: 600;
}
h3 {
  margin-left: calc(var(--time) + var(--graph));
  font-size: 0.9375rem;
}
h3 span {
  padding: 0.1rem 0.42rem;
  margin-left: 0.25rem;
  font-size: 0.8125rem;
}
.pull {
  grid-area: calc(var(--lane) + 2) / 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: 0.35rem;
  align-items: center;
  position: relative;
}
.pull .row {
  height: var(--pull);
}
.target {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 42%;
  flex: none;
}
.connections {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.8rem;
  margin: 0 0 0.45rem calc(var(--time) + var(--graph) + 3.1rem);
  position: relative;
}
.connection {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--target-size);
  max-width: 100%;
  cursor: pointer;
  text-align: left;
  border-radius: 0.35rem;
}
.connection span {
  white-space: nowrap;
  flex: none;
}
.connection strong,
.connection :deep(svg) {
  color: var(--accent-blue);
  font-size: inherit;
}
.connection:hover strong,
.connection:focus-visible strong {
  text-decoration: underline;
}
.connection :deep(svg:first-child) {
  color: var(--color);
}
.row {
  position: relative;
  height: 100%;
  width: 100%;
  min-width: 0;
  text-align: left;
  cursor: pointer;
  border-radius: 0.6rem;
  padding-right: 0.45rem;
}
.row:hover,
.selected .row,
.checked .row,
.row:focus {
  background: color-mix(in srgb, var(--color) 7%, transparent);
}
time {
  flex: 0 0 var(--time);
  font-variant-numeric: tabular-nums;
  text-align: right;
  padding-right: 1rem;
}
.route,
.node {
  --offset: calc(var(--step) + var(--lane) * var(--pitch));
}
.route {
  grid-area: calc(var(--lane) + 2) / 1 / calc(var(--count) + 2);
  position: relative;
  margin-left: var(--time);
  margin-top: calc(var(--pull) / 2);
  width: var(--offset);
  color: var(--color);
  pointer-events: none;
  opacity: min(1, 10 / var(--count));
}
.future {
  position: absolute;
  inset: 1.25rem -1px calc(var(--divider) / -2) 0.5rem;
  border-right: 2px dashed;
  border-top: 2px dashed;
  border-top-right-radius: 0.6rem;
}
.future::before {
  content: '';
  position: absolute;
  left: -0.5rem;
  bottom: 100%;
  height: 1.35rem;
  width: 0.5rem;
  border-left: 2px dashed;
  border-bottom: 2px dashed;
  border-bottom-left-radius: 0.6rem;
}
.past {
  position: absolute;
  left: calc(100% - 1px);
  top: calc(100% + var(--divider) / 2);
  height: calc(var(--divider) / 2 + (var(--end) + 0.5) * var(--event));
  width: 2px;
  background: currentColor;
  opacity: 0.6;
}
.dense .future {
  border-right: 1px solid;
}
.dense .past {
  width: 1px;
}
.dense .past::before {
  display: none;
}
.past::before,
.link-line::before,
.node::before {
  content: '';
  position: absolute;
  border-radius: 50%;
  width: 0.7rem;
  height: 0.7rem;
  background: var(--bg-surface);
  border: 2px solid currentColor;
  transform: translate(-50%, -50%);
}
.past::before {
  left: 50%;
  background: currentColor;
  border-color: var(--bg-surface);
}
.link-line {
  position: relative;
  flex: 0 0 calc(var(--graph) - 0.75rem);
  height: 1px;
  color: var(--color);
  background: color-mix(in srgb, currentColor 45%, transparent);
  margin-right: 0.75rem;
}
.pull:is(:hover, :focus-within, .selected) + .route {
  opacity: 1;
  z-index: 1;
}
.pull:is(:hover, :focus-within, .selected) + .route .future {
  border-style: solid solid none none;
}
.pull:is(:hover, :focus-within, .selected) + .route .future::before {
  border-style: none none solid solid;
}
.pull:is(:hover, :focus-within, .selected) + .route .past {
  opacity: 1;
}
.avatar {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  inline-size: 2.25rem;
  block-size: 2.25rem;
  border-radius: 50%;
  overflow: hidden;
  color: color-mix(in srgb, var(--color) 75%, var(--ink-primary));
  background: color-mix(in srgb, var(--color) 12%, var(--bg-surface));
  font-weight: 600;
  outline: 1px solid color-mix(in srgb, var(--color) 50%, transparent);
  margin-right: 0.85rem;
}
.avatar img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.copy {
  min-width: 0;
  flex: 1;
}
strong,
.branch,
.login,
.base span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
strong {
  font-size: 0.9375rem;
}
.meta {
  gap: 0.4rem;
  margin-top: 0.1rem;
}
.login {
  max-width: 45%;
}
.branch {
  color: color-mix(in srgb, var(--color) 75%, var(--ink-primary));
  background: color-mix(in srgb, var(--color) 10%, transparent);
  border-radius: 0.28rem;
  padding: 0 0.3rem;
}
.ci {
  gap: 0.35rem;
  margin-left: 0.7rem;
}
.ci[data-state='passing'] {
  color: var(--accent-emerald);
}
.ci[data-state='failing'] {
  color: var(--accent-red);
}
.ci[data-state='pending'] {
  color: var(--accent-amber);
}
progress {
  appearance: none;
  border: none;
  background: var(--bg-surface-muted);
  border-radius: 1rem;
  overflow: hidden;
  inline-size: 3.5rem;
  height: 0.35rem;
}
progress::-webkit-progress-bar {
  background: var(--bg-surface-muted);
}
progress::-webkit-progress-value {
  background: var(--accent-amber);
  border-radius: 1rem;
}
progress::-moz-progress-bar {
  background: var(--accent-amber);
  border-radius: 1rem;
}
.inspect {
  margin-left: 0.85rem;
  padding: 0.35rem 0.75rem;
}
.row:hover .inspect,
.row:focus-visible .inspect {
  background: var(--accent-blue);
  color: var(--text-on-accent);
}
.divider {
  grid-row: calc(var(--count) + 2);
  height: var(--divider);
  background: linear-gradient(to right, var(--accent-blue), transparent) no-repeat left center /
    100% 1px;
}
.divider time {
  padding: 0.12rem 0.35rem;
  text-align: center;
  flex-basis: calc(var(--time) - 0.9rem);
}
.divider span {
  margin-left: calc(var(--graph) + 0.9rem);
  background: var(--bg-surface);
  padding-inline: 0.55rem;
}
.event {
  z-index: 1;
  height: var(--event);
}
.event strong {
  font-weight: 500;
}
.node {
  position: relative;
  flex: 0 0 var(--graph);
  color: var(--color);
}
.node::before,
.node .avatar {
  left: var(--offset);
}
.node .avatar {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 1.3rem;
  height: 1.3rem;
  outline-color: var(--color);
}
.action {
  margin-left: 0.85rem;
}

@media (max-width: 1023px) {
  .activity-map {
    overflow: visible;
    scrollbar-gutter: auto;
  }
}

@container (max-width: 50rem) {
  .map-sheet {
    --step: 1.35rem;
    padding: 1rem;
  }
  progress,
  .ci :deep(svg) {
    display: none;
  }
  .inspect {
    padding-inline: 0.5rem;
    margin-left: 0.5rem;
  }
}
@container (max-width: 41rem) {
  .map-sheet {
    --time: 0rem;
    --step: 1.1rem;
    padding: 0.9rem;
  }
  .connections {
    margin-left: var(--graph);
  }
  .chart {
    margin-left: 0.4rem;
  }
  .base {
    padding-inline: 0.25rem;
    left: -0.4rem;
  }
  .divider time,
  .row > .avatar,
  .row .inspect {
    display: none;
  }
  .divider span {
    margin-left: var(--graph);
  }
  .node .avatar {
    width: 1rem;
    height: 1rem;
    font-size: 0.8125rem;
  }
  .row {
    padding-right: 0;
  }

  .row time {
    position: absolute;
    right: 0;
    bottom: 0.3rem;
    padding-right: 0;
    white-space: nowrap;
  }
  .ci,
  .action {
    align-self: flex-start;
    padding-top: 0.5rem;
    text-align: right;
  }
}
@container (max-width: 29rem) {
  .map-sheet {
    --step: 0.87rem;
    --pull: 5rem;
    --event: 4.6rem;
    padding: 0.75rem;
  }
  header {
    gap: 0.4rem;
    margin-bottom: 0.55rem;
  }
  .author-dots {
    display: none;
  }
  .ci,
  .action {
    position: absolute;
    left: var(--graph);
    bottom: 0.3rem;
    margin: 0;
    padding: 0;
  }
  .copy {
    padding-bottom: 1.1rem;
  }

  .heading {
    flex-wrap: wrap;
    height: auto;
    min-height: 2.5rem;
  }
  .meta {
    gap: 0.25rem;
  }
  .connection {
    flex-wrap: wrap;
    gap: 0.15rem 0.25rem;
  }
  .connection :deep(svg:last-child) {
    display: none;
  }
  .connection strong {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .login {
    flex-shrink: 0;
    max-width: 30%;
  }
  .meta:has(.target) .login {
    flex-shrink: 1;
    min-width: min(23%, 3.5rem);
  }
  .ci {
    white-space: nowrap;
  }
  h3 {
    font-size: 0.8125rem;
  }
}
</style>
