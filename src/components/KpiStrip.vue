<template>
  <section
    class="kpi-strip"
    :class="{ 'is-header': variant === 'header' }"
    aria-label="Pull request summary metrics"
  >
    <button
      type="button"
      class="kpi-tile"
      :class="{ active: activeBucket === 'needs-me' }"
      :aria-pressed="activeBucket === 'needs-me'"
      :title="`Needs You: ${needsMeCount} (${needsCiOrConflict} CI/conflict · ${needsReview} review${snoozedNeedsMeCount > 0 ? ` · +${snoozedNeedsMeCount} snoozed` : ''})`"
      @click="$emit('selectBucket', activeBucket === 'needs-me' ? '' : 'needs-me')"
    >
      <span class="kpi-label">Needs You</span>
      <span class="kpi-main">
        <span class="kpi-value mono-num" data-tone="warn">{{ needsMeCount }}</span>
        <span class="kpi-sub tabular">
          {{ needsCiOrConflict }} CI/conflict · {{ needsReview }} review
          <template v-if="snoozedNeedsMeCount > 0"> · +{{ snoozedNeedsMeCount }} snoozed</template>
        </span>
      </span>
    </button>

    <button
      type="button"
      class="kpi-tile"
      :class="{ active: activeBucket === 'ready' }"
      :aria-pressed="activeBucket === 'ready'"
      :title="`Ready to Merge: ${readyCount} (${readySubLabel})`"
      @click="$emit('selectBucket', activeBucket === 'ready' ? '' : 'ready')"
    >
      <span class="kpi-label">Ready to Merge</span>
      <span class="kpi-main">
        <span class="kpi-value mono-num" data-tone="ok">{{ readyCount }}</span>
        <span class="kpi-sub tabular">{{ readySubLabel }}</span>
      </span>
    </button>

    <button
      type="button"
      class="kpi-tile"
      :class="{ active: activeBucket === 'waiting' }"
      :aria-pressed="activeBucket === 'waiting'"
      :title="`Waiting on CI: ${waitingCiCount} (${waitingCiCount > 0 ? `oldest ${oldestWaitingCiLabel}` : 'none waiting'})`"
      @click="$emit('selectBucket', activeBucket === 'waiting' ? '' : 'waiting')"
    >
      <span class="kpi-label">Waiting on CI</span>
      <span class="kpi-main">
        <span class="kpi-value mono-num">{{ waitingCiCount }}</span>
        <span class="kpi-sub tabular">
          {{ waitingCiCount > 0 ? `oldest ${oldestWaitingCiLabel}` : 'none waiting' }}
        </span>
      </span>
    </button>

    <button
      type="button"
      class="kpi-tile"
      :class="{ active: activeBucket === 'waiting' }"
      :aria-pressed="activeBucket === 'waiting'"
      :title="`Waiting on Others: ${waitingOtherCount} (${waitingOtherCount > 0 ? `oldest ${oldestWaitingOtherLabel}` : 'none waiting'})`"
      @click="$emit('selectBucket', activeBucket === 'waiting' ? '' : 'waiting')"
    >
      <span class="kpi-label">Waiting on Others</span>
      <span class="kpi-main">
        <span class="kpi-value mono-num">{{ waitingOtherCount }}</span>
        <span class="kpi-sub tabular">
          {{ waitingOtherCount > 0 ? `oldest ${oldestWaitingOtherLabel}` : 'none waiting' }}
        </span>
      </span>
    </button>

    <button
      type="button"
      class="kpi-tile"
      :class="{ active: activeBucket === 'ci-failing' }"
      :aria-pressed="activeBucket === 'ci-failing'"
      :title="`CI Health: ${ciStats.passPct}% (${ciStats.failing} fail · ${ciStats.pending} pend)`"
      @click="$emit('selectBucket', activeBucket === 'ci-failing' ? '' : 'ci-failing')"
    >
      <span class="kpi-label">CI Health</span>
      <span class="kpi-main kpi-health-col">
        <span class="kpi-health-top">
          <span class="kpi-value mono-num" :data-tone="ciStats.failing > 0 ? 'err' : 'ok'">
            {{ ciStats.passPct }}%
          </span>
          <span class="kpi-sub tabular">
            {{ ciStats.failing }} fail · {{ ciStats.pending }} pend
          </span>
        </span>
        <span class="ci-bar" aria-hidden="true">
          <span class="seg-pass" :style="{ width: `${ciStats.passPct}%` }"></span>
          <span class="seg-pend" :style="{ width: `${ciStats.pendPct}%` }"></span>
          <span class="seg-fail" :style="{ width: `${ciStats.failPct}%` }"></span>
        </span>
      </span>
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { BucketFilter } from '@/composables/use-url-state';
import type { PrView } from '@/types/pr';
import { formatIdleCompact } from '@/utils/format';
import { isPrReadyToMerge } from '@/utils/ready-to-merge';
import { isWaitingOnCi } from '@/utils/waiting';

interface Props {
  pullRequests: PrView[];
  activeBucket: BucketFilter;
  nowMs?: number;
  waitingIncludesTeam?: boolean;
  snoozedNeedsMeCount?: number;
  variant?: 'default' | 'header';
}

const props = withDefaults(defineProps<Props>(), {
  nowMs: () => Date.now(),
  waitingIncludesTeam: false,
  snoozedNeedsMeCount: 0,
  variant: 'default',
});

defineEmits<{
  selectBucket: [bucket: BucketFilter];
}>();

const needsMePrs = computed<PrView[]>(() =>
  props.pullRequests.filter((pr) => pr.bucket === 'needs-me'),
);

const needsMeCount = computed<number>(() => needsMePrs.value.length);

const needsCiOrConflict = computed<number>(
  () =>
    needsMePrs.value.filter(
      (pr) =>
        pr.sources.includes('authored') &&
        (pr.ci.state === 'failing' || pr.merge.state === 'conflicting'),
    ).length,
);

const needsReview = computed<number>(
  () => needsMePrs.value.filter((pr) => pr.sources.includes('review-requested')).length,
);

const readyPrs = computed<PrView[]>(() => props.pullRequests.filter((pr) => isPrReadyToMerge(pr)));

const readyCount = computed<number>(() => readyPrs.value.length);

const readySubLabel = computed<string>(() => {
  if (readyCount.value === 0) {
    return 'none ready';
  }
  const authoredCount = readyPrs.value.filter((pr) => pr.sources.includes('authored')).length;
  const teamCount = readyCount.value - authoredCount;
  if (authoredCount > 0 && teamCount > 0) {
    return `${authoredCount} yours · ${teamCount} team`;
  }
  if (teamCount > 0) {
    return `${teamCount} team ready`;
  }
  return 'merge now';
});

const waitingPrs = computed<PrView[]>(() =>
  props.pullRequests.filter(
    (pr) =>
      pr.bucket === 'waiting' && (props.waitingIncludesTeam || pr.sources.includes('authored')),
  ),
);

const waitingCiPrs = computed<PrView[]>(() => waitingPrs.value.filter(isWaitingOnCi));
const waitingOtherPrs = computed<PrView[]>(() =>
  waitingPrs.value.filter((pr) => !isWaitingOnCi(pr)),
);
const waitingCiCount = computed<number>(() => waitingCiPrs.value.length);
const waitingOtherCount = computed<number>(() => waitingOtherPrs.value.length);

function oldestIdleLabel(prs: PrView[]): string {
  let oldest: PrView | null = null;
  let oldestCommitTs = Infinity;
  for (const pr of prs) {
    const ts = Date.parse(pr.lastCommittedAt);
    const effectiveTs = Number.isFinite(ts) ? ts : props.nowMs - pr.idleDays * 24 * 60 * 60 * 1000;
    if (!oldest || effectiveTs < oldestCommitTs) {
      oldest = pr;
      oldestCommitTs = effectiveTs;
    }
  }
  if (!oldest) {
    return '0m';
  }
  return formatIdleCompact(oldest.idleDays, oldest.lastCommittedAt, props.nowMs).replace(
    / idle$/,
    '',
  );
}

const oldestWaitingCiLabel = computed<string>(() => oldestIdleLabel(waitingCiPrs.value));
const oldestWaitingOtherLabel = computed<string>(() => oldestIdleLabel(waitingOtherPrs.value));

const ciStats = computed(() => {
  const withCi = props.pullRequests.filter((pr) => pr.ci.state !== 'none');
  if (withCi.length === 0) {
    return { failing: 0, pending: 0, passPct: 100, pendPct: 0, failPct: 0 };
  }
  let passing = 0;
  let failing = 0;
  let pending = 0;
  for (const pr of withCi) {
    if (pr.ci.state === 'passing') {
      passing++;
    } else if (pr.ci.state === 'failing') {
      failing++;
    } else if (pr.ci.state === 'pending') {
      pending++;
    }
  }
  const total = withCi.length;
  const passPct = Math.round((passing / total) * 100);
  const failPct = Math.round((failing / total) * 100);
  const pendPct = Math.max(0, 100 - passPct - failPct);
  return { failing, pending, passPct, pendPct, failPct };
});
</script>

<style scoped>
.kpi-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.75rem;
}

.kpi-tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.45rem;
  min-height: 4.5rem;
  padding: 0.75rem 0.875rem;
  border-radius: 0.5rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 120ms ease,
    background-color 120ms ease;
}

.kpi-tile:hover {
  border-color: var(--border-strong);
  background-color: var(--bg-surface-hover);
}

.kpi-tile.active {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
}

.kpi-label {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.kpi-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
}

.kpi-health-col {
  flex-direction: column;
  align-items: stretch;
  gap: 0.35rem;
}

.kpi-health-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.kpi-value {
  font-size: 1.375rem;
  font-weight: 700;
  line-height: 1.1;
}

.kpi-value[data-tone='warn'] {
  color: var(--accent-amber);
}

.kpi-value[data-tone='ok'] {
  color: var(--accent-emerald);
}

.kpi-value[data-tone='err'] {
  color: var(--accent-red);
}

.kpi-sub {
  font-size: 0.75rem;
  color: var(--ink-secondary);
  white-space: nowrap;
}

.ci-bar {
  display: flex;
  width: 100%;
  height: 0.375rem;
  border-radius: 999px;
  overflow: hidden;
  background-color: var(--bg-surface-muted);
}

.seg-pass {
  background-color: var(--accent-emerald);
}

.seg-pend {
  background-color: var(--accent-blue);
}

.seg-fail {
  background-color: var(--accent-red);
}

.kpi-strip.is-header {
  gap: 0.45rem;
}

.kpi-strip.is-header .kpi-tile {
  min-block-size: 2.6rem;
  padding: 0.3rem 0.625rem;
  gap: 0.14rem;
  border-radius: 0.42rem;
  background-color: var(--bg-surface-muted);
}

.kpi-strip.is-header .kpi-tile:hover {
  background-color: var(--bg-surface-hover);
}

.kpi-strip.is-header .kpi-tile.active {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
}

.kpi-strip.is-header .kpi-label {
  font-size: 0.64rem;
  line-height: 1.15;
  letter-spacing: 0.055em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-inline-size: 100%;
}

.kpi-strip.is-header .kpi-main {
  gap: 0.35rem;
  min-inline-size: 0;
}

.kpi-strip.is-header .kpi-health-col {
  gap: 0.2rem;
}

.kpi-strip.is-header .kpi-health-top {
  gap: 0.35rem;
  min-inline-size: 0;
}

.kpi-strip.is-header .kpi-value {
  font-size: 1.05rem;
  line-height: 1.05;
  flex: 0 0 auto;
}

.kpi-strip.is-header .kpi-sub {
  font-size: 0.7rem;
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.kpi-strip.is-header .ci-bar {
  block-size: 0.22rem;
  background-color: color-mix(in srgb, var(--border-subtle) 75%, transparent);
}

@container header-kpis (max-width: 38rem) {
  .kpi-strip.is-header .kpi-sub {
    display: none;
  }

  .kpi-strip.is-header .kpi-tile {
    padding-inline: 0.5rem;
  }
}

@media (max-width: 1023px) {
  .kpi-strip:not(.is-header) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 639px) {
  .kpi-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.45rem;
  }

  .kpi-tile,
  .kpi-strip.is-header .kpi-tile {
    min-block-size: 3.1rem;
    padding: 0.42rem 0.55rem;
    gap: 0.2rem;
  }

  .kpi-label,
  .kpi-strip.is-header .kpi-label {
    font-size: 0.64rem;
    letter-spacing: 0.05em;
  }

  .kpi-main,
  .kpi-health-top {
    flex-wrap: wrap;
    gap: 0.15rem 0.35rem;
  }

  .kpi-value,
  .kpi-strip.is-header .kpi-value {
    font-size: 1.05rem;
  }

  .kpi-sub,
  .kpi-strip.is-header .kpi-sub {
    display: inline;
    font-size: 0.68rem;
    white-space: normal;
    line-height: 1.2;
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
