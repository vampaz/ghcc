<template>
  <header class="app-header">
    <div class="header-primary" :class="{ 'has-kpis': Boolean($slots.kpis) }">
      <div class="header-left">
        <div class="brand-group">
          <span class="brand-mark" aria-hidden="true">
            <CarbonIcon name="terminal" :size="16" />
          </span>
          <span class="brand-name">ghcc</span>
        </div>

        <span class="status-pill" :data-tone="statusTone">
          <span class="status-dot" aria-hidden="true"></span>
          <span>{{ viewerLogin ? `@${viewerLogin}` : 'connecting' }}</span>
        </span>

        <div class="freshness-pill tabular" :data-state="freshnessState" :title="freshnessTitle">
          <progress
            v-if="isRefreshing"
            class="loading-spinner freshness-spinner"
            aria-label="Refreshing pull requests from GitHub"
          ></progress>
          <span v-else class="freshness-dot" aria-hidden="true"></span>
          <span class="freshness-text" :class="{ stale: isStale }">
            <template v-if="clientState === 'initializing' && !fetchedAt">
              Loading from GitHub…
            </template>
            <template v-else-if="isRefreshing"> Refreshing… </template>
            <template v-else-if="clientState === 'offline'">
              Offline<template v-if="fetchedAt">
                · cached {{ formatRelativeAge(fetchedAt, nowMs) }}</template
              >
            </template>
            <template v-else-if="fetchedAt">
              <span class="freshness-prefix">Updated </span
              >{{ formatRelativeAge(fetchedAt, nowMs) }}
              <span v-if="isStale" class="stale-badge">(stale)</span>
              <span v-else-if="nextRefreshLabel" class="freshness-next">
                · next {{ nextRefreshLabel }}
              </span>
            </template>
            <template v-else>Initializing…</template>
          </span>
        </div>
      </div>

      <div v-if="$slots.kpis" class="header-kpis">
        <slot name="kpis" />
      </div>

      <div class="header-right">
        <button
          type="button"
          class="header-btn ship-radar-btn"
          aria-label="Open release status"
          title="View merged PRs not yet shipped in a release or tag"
          @click="$emit('openShipRadar')"
        >
          <CarbonIcon name="launch" :size="14" />
          <span class="btn-label">Releases</span>
        </button>

        <button
          type="button"
          class="header-btn palette-trigger-btn"
          aria-label="Open command palette"
          aria-keyshortcuts="Meta+K Control+K"
          title="Command palette (⌘K / Ctrl+K)"
          @click="$emit('openPalette')"
        >
          <CarbonIcon name="terminal" :size="14" />
          <span class="btn-label">Commands</span>
          <kbd class="header-kbd">⌘K</kbd>
        </button>

        <button
          type="button"
          class="header-btn refresh-btn"
          aria-label="Refresh pull requests"
          :aria-disabled="isRefreshing ? 'true' : undefined"
          aria-keyshortcuts="r"
          @click="onRefreshClick"
        >
          <CarbonIcon
            name="renew"
            :size="15"
            class="refresh-glyph"
            :class="{ spinning: isRefreshing }"
          />
          <span class="refresh-label">Refresh</span>
        </button>

        <button
          type="button"
          class="header-btn read-only-btn"
          :class="{ active: readOnly }"
          :aria-pressed="readOnly ? 'true' : 'false'"
          aria-label="Toggle read-only mode"
          :title="
            readOnly
              ? 'Read-only mode is on — git write actions are disabled'
              : 'Read-only mode is off — git write actions are enabled'
          "
          @click="$emit('toggleReadOnly')"
        >
          <CarbonIcon :name="readOnly ? 'locked' : 'unlocked'" :size="14" />
          <span class="read-only-label">{{ readOnly ? 'Read-only' : 'Writes on' }}</span>
        </button>

        <div class="header-settings-wrap">
          <button
            :id="settingsTriggerId"
            ref="settingsTriggerRef"
            type="button"
            class="header-btn settings-trigger-btn"
            :class="{ active: settingsOpen }"
            aria-haspopup="dialog"
            :aria-expanded="settingsOpen ? 'true' : 'false'"
            :aria-controls="settingsPopoverId"
            aria-label="Menu — dashboard settings"
            title="Polling, theme, alerts, and API quota"
            @pointerdown="onSettingsPointerDown"
            @click="onSettingsClick"
          >
            <span class="settings-label-desktop">Settings</span>
            <span class="settings-label-mobile">Menu</span>
            <span
              v-if="isRateLimitLow"
              class="settings-active-dot is-warn"
              aria-hidden="true"
            ></span>
            <span
              v-else-if="notificationMode === 'on'"
              class="settings-active-dot"
              aria-hidden="true"
            ></span>
            <CarbonIcon name="chevron-down" :size="12" />
          </button>

          <div
            :id="settingsPopoverId"
            ref="settingsPopoverRef"
            popover="auto"
            role="dialog"
            aria-label="Dashboard settings"
            class="header-settings-popover"
            :class="{ 'fallback-open': settingsFallbackOpen }"
            @toggle="onSettingsPopoverToggle"
            @keydown.esc.stop.prevent="closeSettings(true)"
          >
            <div class="settings-head">
              <div class="settings-head-meta">
                <span class="settings-title">Dashboard settings</span>
                <span v-if="viewerLogin" class="settings-account-mobile">@{{ viewerLogin }}</span>
              </div>
              <button
                type="button"
                class="settings-close-btn"
                aria-label="Close settings"
                @click="closeSettings(true)"
              >
                <CarbonIcon name="close" :size="14" />
              </button>
            </div>

            <div class="settings-body">
              <div class="mobile-menu-actions">
                <button
                  type="button"
                  class="header-btn mobile-menu-btn"
                  @click="onMobileOpenShipRadar"
                >
                  <CarbonIcon name="launch" :size="14" />
                  <span>Releases</span>
                </button>
                <button
                  type="button"
                  class="header-btn mobile-menu-btn"
                  @click="onMobileOpenPalette"
                >
                  <CarbonIcon name="terminal" :size="14" />
                  <span>Commands</span>
                </button>
              </div>
              <div class="settings-row">
                <label for="poll-interval-select" class="settings-label">Auto-refresh</label>
                <select
                  id="poll-interval-select"
                  class="header-select mono-num"
                  :value="pollIntervalMs"
                  @change="onPollChange"
                >
                  <option :value="60000">Every 60s</option>
                  <option :value="120000">Every 120s</option>
                  <option :value="300000">Every 5m</option>
                </select>
              </div>

              <div class="settings-row">
                <span class="settings-label">Appearance</span>
                <button
                  type="button"
                  class="header-btn settings-action-btn"
                  :aria-label="themeButtonLabel"
                  @click="$emit('toggleTheme')"
                >
                  <CarbonIcon :name="resolvedTheme === 'dark' ? 'sun' : 'moon'" :size="14" />
                  <span>{{ resolvedTheme === 'dark' ? 'Switch to light' : 'Switch to dark' }}</span>
                </button>
              </div>

              <div v-if="notificationMode !== 'unsupported'" class="settings-row">
                <span class="settings-label">Desktop alerts</span>
                <button
                  type="button"
                  class="header-btn settings-action-btn alerts-btn"
                  :class="{ active: notificationMode === 'on' }"
                  :aria-pressed="notificationMode === 'on' ? 'true' : 'false'"
                  :aria-label="notificationButtonLabel"
                  :title="notificationButtonTitle"
                  :disabled="notificationMode === 'denied'"
                  @click="$emit('toggleNotifications')"
                >
                  <CarbonIcon
                    :name="notificationMode === 'on' ? 'checkmark-filled' : 'warning-alt'"
                    :size="14"
                  />
                  <span>{{
                    notificationMode === 'on'
                      ? 'On'
                      : notificationMode === 'denied'
                        ? 'Blocked'
                        : 'Off'
                  }}</span>
                </button>
              </div>

              <div class="settings-row">
                <span class="settings-label">Zen</span>
                <button
                  type="button"
                  class="header-btn settings-action-btn"
                  aria-label="Open Zen triage mode"
                  @click="$emit('openZen')"
                >
                  <CarbonIcon name="maximize" :size="14" />
                  <span>Zen triage</span>
                </button>
              </div>

              <div class="settings-row">
                <span class="settings-label">History</span>
                <button
                  type="button"
                  class="header-btn settings-action-btn"
                  aria-label="Open 7-day history"
                  @click="$emit('openHistory')"
                >
                  <CarbonIcon name="renew" :size="14" />
                  <span>7-day history</span>
                </button>
              </div>

              <div class="settings-row">
                <span class="settings-label">App</span>
                <button
                  type="button"
                  class="header-btn settings-action-btn"
                  :aria-disabled="!canInstallApp || isInstallingApp ? 'true' : undefined"
                  :title="
                    canInstallApp
                      ? 'Install ghcc as an app'
                      : 'App install is available in supported browsers'
                  "
                  aria-label="Install ghcc as an app"
                  @click="onInstallAppClick"
                >
                  <CarbonIcon name="launch" :size="14" />
                  <span>{{ isInstallingApp ? 'Installing…' : 'Install app' }}</span>
                </button>
              </div>
              <p v-if="installStatusMessage" class="settings-status" role="status">
                {{ installStatusMessage }}
              </p>

              <div
                v-if="rateLimit?.graphql || rateLimit?.core"
                class="settings-quota"
                :class="{ 'is-low': isRateLimitLow }"
                aria-label="GitHub API rate limits"
              >
                <span class="settings-quota-title">GitHub API quota</span>
                <div class="settings-quota-chips">
                  <span
                    v-if="rateLimit?.graphql"
                    class="rate-chip mono-num"
                    :title="`GraphQL resets ${formatRelativeAge(rateLimit.graphql.resetAt, nowMs)}`"
                  >
                    GQL {{ rateLimit.graphql.remaining }}/{{ rateLimit.graphql.limit }}
                  </span>
                  <span
                    v-if="rateLimit?.core"
                    class="rate-chip mono-num"
                    :title="`REST core resets ${formatRelativeAge(rateLimit.core.resetAt, nowMs)}`"
                  >
                    REST {{ rateLimit.core.remaining }}/{{ rateLimit.core.limit }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="$slots.toolbar" class="header-toolbar">
      <slot name="toolbar" />
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useId } from 'vue';
import CarbonIcon from '@/components/CarbonIcon.vue';
import type { ClientUiState } from '@/composables/use-dashboard-state';
import type { NotificationMode } from '@/composables/use-notifications';
import type { ResolvedTheme } from '@/composables/use-theme';
import type { RateLimitBucket, SnapshotState } from '@/types/pr';
import { formatRelativeAge, formatResetCountdown } from '@/utils/format';

interface Props {
  viewerLogin?: string;
  fetchedAt?: string;
  nowMs: number;
  nextRefreshAtMs?: number | null;
  recentlyUpdated?: boolean;
  isStale: boolean;
  clientState: ClientUiState;
  serverState?: SnapshotState;
  pollIntervalMs: number;
  resolvedTheme: ResolvedTheme;
  readOnly?: boolean;
  notificationMode?: NotificationMode;
  canInstallApp?: boolean;
  isInstallingApp?: boolean;
  installStatusMessage?: string;
  rateLimit?: {
    graphql: RateLimitBucket | null;
    core: RateLimitBucket | null;
  };
}

const props = withDefaults(defineProps<Props>(), {
  viewerLogin: '',
  fetchedAt: '',
  nextRefreshAtMs: null,
  recentlyUpdated: false,
  serverState: undefined,
  readOnly: false,
  notificationMode: 'unsupported',
  canInstallApp: false,
  isInstallingApp: false,
  installStatusMessage: '',
  rateLimit: undefined,
});

const emit = defineEmits<{
  refresh: [];
  toggleTheme: [];
  updatePollInterval: [ms: number];
  openPalette: [];
  openShipRadar: [];
  openHistory: [];
  openZen: [];
  toggleNotifications: [];
  installApp: [];
  toggleReadOnly: [];
}>();

const settingsUid = useId();
const settingsTriggerId = `header-settings-trigger-${settingsUid}`;
const settingsPopoverId = `header-settings-popover-${settingsUid}`;
const settingsTriggerRef = ref<HTMLButtonElement | null>(null);
const settingsPopoverRef = ref<HTMLDivElement | null>(null);
const settingsOpen = ref<boolean>(false);
const settingsFallbackOpen = ref<boolean>(false);
let settingsWasOpenOnPointerDown = false;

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

function positionSettingsPopover(): void {
  if (supportsAnchorPositioning()) {
    return;
  }
  const popover = settingsPopoverRef.value;
  const trigger = settingsTriggerRef.value;
  if (!popover || !trigger || typeof window === 'undefined') {
    return;
  }
  const rect = trigger.getBoundingClientRect();
  const width = popover.offsetWidth || 280;
  const margin = 8;
  let left = rect.right - width;
  if (left < margin) {
    left = Math.max(margin, rect.left);
  }
  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - width - margin);
  }
  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(rect.bottom + 4)}px`;
}

function onSettingsClickOutside(event: MouseEvent): void {
  const target = event.target as Node | null;
  if (
    target &&
    (settingsPopoverRef.value?.contains(target) || settingsTriggerRef.value?.contains(target))
  ) {
    return;
  }
  closeSettings(false);
}

function detachSettingsListeners(): void {
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', onSettingsClickOutside, { capture: true });
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', positionSettingsPopover);
  }
}

function closeSettings(restoreFocus = false): void {
  const popover = settingsPopoverRef.value;
  if (supportsNativePopover(popover)) {
    try {
      popover.hidePopover();
    } catch {
      // Already closed
    }
  }
  settingsFallbackOpen.value = false;
  settingsOpen.value = false;
  detachSettingsListeners();
  if (restoreFocus) {
    settingsTriggerRef.value?.focus();
  }
}

function openSettings(): void {
  const popover = settingsPopoverRef.value;
  const trigger = settingsTriggerRef.value;
  if (supportsNativePopover(popover)) {
    try {
      popover.showPopover(trigger ? { source: trigger } : undefined);
      settingsOpen.value = true;
      settingsFallbackOpen.value = false;
    } catch {
      settingsFallbackOpen.value = true;
      settingsOpen.value = true;
      if (typeof document !== 'undefined') {
        document.addEventListener('click', onSettingsClickOutside, { capture: true });
      }
    }
  } else {
    settingsFallbackOpen.value = true;
    settingsOpen.value = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('click', onSettingsClickOutside, { capture: true });
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', positionSettingsPopover);
  }
  void nextTick(() => positionSettingsPopover());
}

function onSettingsPointerDown(): void {
  settingsWasOpenOnPointerDown = settingsOpen.value;
}

function onSettingsClick(): void {
  if (settingsWasOpenOnPointerDown) {
    settingsWasOpenOnPointerDown = false;
    closeSettings(false);
    return;
  }
  if (settingsOpen.value) {
    closeSettings(false);
  } else {
    openSettings();
  }
}

function onSettingsPopoverToggle(event: Event): void {
  const toggleEvent = event as ToggleEvent;
  if (toggleEvent.newState === 'open') {
    settingsOpen.value = true;
    void nextTick(() => positionSettingsPopover());
  } else {
    settingsOpen.value = false;
    settingsFallbackOpen.value = false;
    detachSettingsListeners();
  }
}

onUnmounted(() => {
  detachSettingsListeners();
});

const notificationButtonLabel = computed<string>(() => {
  if (props.notificationMode === 'on') {
    return 'Disable desktop notifications';
  }
  if (props.notificationMode === 'denied') {
    return 'Desktop notifications blocked in browser settings';
  }
  return 'Enable desktop notifications';
});

const notificationButtonTitle = computed<string>(() => {
  if (props.notificationMode === 'on') {
    return 'Desktop notifications enabled for PR state changes';
  }
  if (props.notificationMode === 'denied') {
    return 'Notifications blocked by browser permission settings';
  }
  return 'Notify on newly ready, approved, failing, or conflicted PRs';
});

const statusTone = computed<'ok' | 'warn' | 'err'>(() => {
  if (
    props.clientState === 'offline' ||
    props.serverState === 'auth-error' ||
    props.serverState === 'fatal'
  ) {
    return 'err';
  }
  if (props.isStale || props.serverState === 'degraded' || props.serverState === 'rate-limited') {
    return 'warn';
  }
  return 'ok';
});

const isRateLimitLow = computed<boolean>(() => {
  const buckets = [props.rateLimit?.graphql, props.rateLimit?.core];
  return buckets.some((b) => b && b.limit > 0 && b.remaining / b.limit < 0.2);
});

const isRefreshing = computed<boolean>(
  () =>
    props.clientState === 'refreshing' ||
    (props.clientState === 'initializing' && !props.fetchedAt),
);

const freshnessState = computed<'refreshing' | 'just-updated' | 'live' | 'stale' | 'offline'>(
  () => {
    if (isRefreshing.value) {
      return 'refreshing';
    }
    if (props.clientState === 'offline') {
      return 'offline';
    }
    if (props.isStale) {
      return 'stale';
    }
    if (props.recentlyUpdated) {
      return 'just-updated';
    }
    return 'live';
  },
);

const nextRefreshLabel = computed<string>(() => {
  if (
    props.serverState === 'rate-limited' ||
    props.serverState === 'auth-error' ||
    props.serverState === 'fatal'
  ) {
    return 'paused';
  }
  if (props.nextRefreshAtMs === null) {
    return '';
  }
  const remainingMs = props.nextRefreshAtMs - props.nowMs;
  if (remainingMs <= 1_000) {
    return 'soon';
  }
  return `in ${formatResetCountdown(new Date(props.nextRefreshAtMs).toISOString(), props.nowMs)}`;
});

const freshnessTitle = computed<string | undefined>(() => {
  if (!props.fetchedAt) {
    return undefined;
  }
  const ts = Date.parse(props.fetchedAt);
  if (!Number.isFinite(ts)) {
    return undefined;
  }
  return `Last synced at ${new Date(ts).toLocaleTimeString()}`;
});

const themeButtonLabel = computed<string>(() => {
  return props.resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
});

function onPollChange(event: Event): void {
  const target = event.target as HTMLSelectElement;
  emit('updatePollInterval', Number(target.value));
}

function onRefreshClick(): void {
  if (isRefreshing.value) {
    return;
  }
  emit('refresh');
}

function onInstallAppClick(): void {
  if (!props.canInstallApp || props.isInstallingApp) {
    return;
  }
  emit('installApp');
}

function onMobileOpenShipRadar(): void {
  closeSettings(false);
  emit('openShipRadar');
}

function onMobileOpenPalette(): void {
  closeSettings(false);
  emit('openPalette');
}
</script>

<style scoped>
.app-header {
  position: relative;
  z-index: 45;
  display: flex;
  flex-direction: column;
  background-color: var(--bg-surface);
  border-bottom: 1px solid var(--border-subtle);
}

.header-primary {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas: 'left . right';
  align-items: center;
  gap: 0.625rem 1rem;
  padding: 0.55rem 1.25rem;
}

.header-primary.has-kpis {
  grid-template-areas: 'left kpis right';
}

.header-left {
  grid-area: left;
}

.header-kpis {
  grid-area: kpis;
  container: header-kpis / inline-size;
  inline-size: 100%;
  max-inline-size: 56rem;
  justify-self: center;
  min-inline-size: 0;
}

.header-right {
  grid-area: right;
  justify-self: end;
}

.header-left,
.header-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  min-inline-size: 0;
}

.header-toolbar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.45rem 1.25rem;
  border-top: 1px solid var(--border-subtle);
  background-color: color-mix(in srgb, var(--bg-surface) 82%, var(--bg-canvas));
}

@media (max-width: 1599px) {
  .header-primary.has-kpis {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'left right'
      'kpis kpis';
    gap: 0.55rem 0.875rem;
  }

  .header-kpis {
    max-inline-size: none;
    justify-self: stretch;
  }
}

.brand-group {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: -0.02em;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.15rem 0.4rem;
  border-radius: 0.35rem;
  background-color: var(--bg-surface-muted);
  border: 1px solid var(--border-subtle);
  font-size: 0.78rem;
  color: var(--accent-blue);
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 500;
  background-color: var(--bg-surface-muted);
  border: 1px solid var(--border-subtle);
}

.status-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
  background-color: var(--accent-emerald);
}

.status-pill[data-tone='warn'] .status-dot {
  background-color: var(--accent-amber);
}

.status-pill[data-tone='err'] .status-dot {
  background-color: var(--accent-red);
}

.freshness-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.16rem 0.58rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  font-size: 0.78rem;
  color: var(--ink-secondary);
  transition:
    background-color 220ms ease,
    border-color 220ms ease,
    color 220ms ease;
}

.freshness-pill[data-state='refreshing'] {
  border-color: color-mix(in srgb, var(--accent-blue) 45%, var(--border-subtle));
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-weight: 500;
}

.freshness-pill[data-state='just-updated'] {
  border-color: color-mix(in srgb, var(--accent-emerald) 55%, var(--border-subtle));
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
  font-weight: 500;
}

.freshness-pill[data-state='stale'] {
  border-color: color-mix(in srgb, var(--accent-amber) 50%, var(--border-subtle));
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
  font-weight: 600;
}

.freshness-pill[data-state='offline'] {
  border-color: color-mix(in srgb, var(--accent-red) 50%, var(--border-subtle));
  background-color: var(--accent-red-bg);
  color: var(--accent-red);
  font-weight: 600;
}

.freshness-dot {
  inline-size: 0.44rem;
  block-size: 0.44rem;
  border-radius: 999px;
  background-color: var(--accent-emerald);
  flex: 0 0 auto;
}

.freshness-pill[data-state='stale'] .freshness-dot {
  background-color: var(--accent-amber);
}

.freshness-pill[data-state='offline'] .freshness-dot {
  background-color: var(--accent-red);
}

.freshness-spinner {
  --size: 0.78rem;
}

.freshness-text {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.freshness-next {
  color: var(--ink-muted);
  font-weight: 400;
}

.freshness-pill[data-state='just-updated'] .freshness-next {
  color: inherit;
  opacity: 0.85;
}

.freshness-text.stale {
  color: inherit;
  font-weight: 600;
}

.rate-gauges {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.rate-chip {
  font-size: 0.75rem;
  color: var(--ink-secondary);
  padding: 0.2rem 0.45rem;
  border-radius: 0.35rem;
  background-color: var(--bg-surface-muted);
  border: 1px solid var(--border-subtle);
}

.header-select,
.header-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--target-size, 2rem);
  padding: 0.25rem 0.625rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
}

.header-btn:hover:not([aria-disabled='true']),
.header-select:hover {
  background-color: var(--bg-surface-hover);
}

.header-btn[aria-disabled='true'] {
  opacity: 0.6;
  cursor: wait;
}

.alerts-btn.active {
  border-color: var(--accent-emerald);
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
}

.alerts-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.header-kbd {
  padding: 0.04rem 0.3rem;
  border-radius: 0.25rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-muted);
  font-family: var(--font-mono);
  font-size: 0.68rem;
}

.rate-gauges.is-low .rate-chip,
.settings-quota.is-low .rate-chip {
  border-color: var(--accent-amber);
  background-color: var(--accent-amber-bg);
  color: var(--accent-amber);
}

.header-settings-wrap {
  position: relative;
  display: inline-flex;
}

.settings-trigger-btn.active {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.read-only-btn.active {
  border-color: var(--accent-blue);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.settings-active-dot {
  inline-size: 0.4rem;
  block-size: 0.4rem;
  border-radius: 999px;
  background-color: var(--accent-emerald);
}

.settings-active-dot.is-warn {
  background-color: var(--accent-amber);
}

.header-settings-popover {
  margin: 0;
  padding: 0;
  inline-size: min(19rem, calc(100vw - 1rem));
  max-block-size: calc(100dvh - 1rem);
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 0.5rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.32);
  z-index: 60;
}

@supports (position-area: block-end) {
  .header-settings-popover {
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
  .header-settings-popover {
    position: fixed;
    inset: auto;
  }
}

.header-settings-popover:not(:popover-open):not(.fallback-open) {
  display: none;
}

.header-settings-popover.fallback-open {
  display: block;
}

.settings-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
}

.settings-head-meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}

.settings-title {
  font-size: 0.76rem;
  font-weight: 700;
}

.settings-account-mobile {
  display: none;
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.settings-label-mobile {
  display: none;
}

.mobile-menu-actions {
  display: none;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
  padding-bottom: 0.55rem;
  border-bottom: 1px solid var(--border-subtle);
}

.mobile-menu-btn {
  justify-content: center;
  width: 100%;
}

.settings-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--target-size, 1.5rem);
  block-size: var(--target-size, 1.5rem);
  padding: 0;
  border: 0;
  border-radius: 0.25rem;
  background: transparent;
  color: var(--ink-secondary);
  cursor: pointer;
}

.settings-close-btn:hover {
  background-color: var(--bg-surface-hover);
  color: var(--ink-primary);
}

.settings-body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.7rem;
}

.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.settings-label {
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--ink-secondary);
}

.settings-action-btn {
  min-height: var(--target-size, 1.85rem);
  font-size: 0.78rem;
}

.settings-status {
  margin: 0;
  font-size: 0.74rem;
  color: var(--ink-muted);
}

.settings-quota {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

.settings-quota-title {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ink-muted);
}

.settings-quota-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.refresh-glyph.spinning {
  display: inline-block;
  animation: spin 0.85s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .freshness-pill {
    transition: none;
  }
  .refresh-glyph.spinning {
    animation: none;
  }
}

@media (max-width: 639px), (pointer: coarse) {
  .header-kbd {
    display: none;
  }
}

@media (max-width: 1023px) {
  .app-header {
    position: sticky;
    top: 0;
  }

  .header-primary.has-kpis {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'left right';
    gap: 0.4rem;
  }

  .header-kpis {
    display: none;
  }

  .header-left {
    flex: 1 1 auto;
    flex-wrap: nowrap;
    gap: 0.3rem;
    min-inline-size: 0;
  }

  .header-right {
    flex: 0 0 auto;
    flex-wrap: nowrap;
    gap: 0.25rem;
  }

  .header-toolbar {
    padding: 0.4rem 0.75rem;
  }

  .ship-radar-btn,
  .palette-trigger-btn,
  .read-only-label,
  .settings-label-desktop,
  .rate-gauges,
  .freshness-next {
    display: none;
  }

  .settings-label-mobile {
    display: inline;
  }

  .settings-account-mobile {
    display: inline;
  }

  .mobile-menu-actions {
    display: grid;
  }

  .freshness-pill {
    min-width: 0;
    padding: 0.14rem 0.5rem;
    font-size: 0.75rem;
  }

  .freshness-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header-btn {
    padding: 0.25rem 0.5rem;
    font-size: 0.78rem;
  }

  .read-only-btn {
    min-inline-size: var(--target-size, 2rem);
    justify-content: center;
    padding-inline: 0.4rem;
  }
}

@media (max-width: 639px) {
  .header-primary {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'left right';
    padding: max(0.5rem, env(safe-area-inset-top, 0px))
      max(0.75rem, env(safe-area-inset-right, 0px)) 0.5rem
      max(0.75rem, env(safe-area-inset-left, 0px));
    gap: 0.45rem;
  }

  .header-primary.has-kpis {
    grid-template-areas: 'left right';
  }

  .header-toolbar {
    padding: 0.45rem max(0.75rem, env(safe-area-inset-right, 0px)) 0.45rem
      max(0.75rem, env(safe-area-inset-left, 0px));
  }

  .header-left {
    flex: 1 1 auto;
    flex-wrap: nowrap;
    gap: 0.4rem;
    min-inline-size: 0;
  }

  .header-right {
    flex: 0 0 auto;
    flex-wrap: nowrap;
    gap: 0.35rem;
  }

  .status-pill,
  .freshness-prefix,
  .freshness-next,
  .ship-radar-btn,
  .palette-trigger-btn,
  .settings-theme-icon,
  .settings-label-desktop,
  .read-only-label,
  .rate-gauges {
    display: none;
  }

  .settings-label-mobile {
    display: inline;
  }

  .settings-account-mobile {
    display: inline;
  }

  .mobile-menu-actions {
    display: grid;
  }

  .freshness-pill {
    min-width: 0;
    padding: 0.14rem 0.45rem;
    font-size: 0.72rem;
  }

  .freshness-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header-btn {
    padding: 0.25rem 0.5rem;
    font-size: 0.76rem;
    gap: 0.3rem;
  }
}

@media (max-width: 419px) {
  .refresh-label {
    display: none;
  }

  .refresh-btn {
    min-inline-size: var(--target-size, 2rem);
    justify-content: center;
    padding-inline: 0.4rem;
  }
}

@media (max-width: 359px) {
  .brand-name {
    display: none;
  }
}

@media (max-width: 1023px) and (max-height: 520px) {
  .header-settings-popover {
    position: fixed;
    inset: 0.5rem;
    margin: auto;
    inline-size: min(19rem, calc(100vw - 1rem));
    position-area: none;
    position-try-fallbacks: none;
  }
}
</style>
