<template>
  <div
    ref="shellRef"
    class="dashboard-shell"
    :class="{
      'has-bulk-bar': hasBulkBar,
      'compact-inspector-open': !isDesktop && inspector.status !== 'closed',
    }"
  >
    <a href="#action-queue" class="skip-link visually-hidden"
      >Skip to {{ activityMap ? 'activity map' : 'action queue' }}</a
    >

    <AppHeader
      @open-history="openHistory"
      @open-zen="openZen"
      :viewer-login="snapshot?.viewer.login"
      :partial="snapshot?.partial"
      :fetched-at="snapshot?.fetchedAt"
      :now-ms="nowMs"
      :next-refresh-at-ms="nextRefreshAtMs"
      :recently-updated="recentlyUpdated"
      :is-stale="isStale"
      :client-state="clientState"
      :server-state="snapshot?.state"
      :poll-interval-ms="pollIntervalMs"
      :resolved-theme="resolvedTheme"
      :notification-mode="notificationMode"
      :read-only="readOnly"
      :can-install-app="canInstall"
      :is-installing-app="isInstalling"
      :install-status-message="installStatusMessage"
      :rate-limit="snapshot?.rateLimit"
      @refresh="fetchSnapshot(true)"
      @toggle-theme="toggleTheme"
      @toggle-read-only="toggleReadOnly"
      @update-poll-interval="setPollIntervalMs"
      @open-palette="openPalette"
      @open-ship-radar="openShipRadar"
      @toggle-notifications="toggleNotifications"
      @install-app="installApp"
    >
      <template #kpis>
        <KpiStrip
          v-if="isDesktop"
          variant="header"
          :pull-requests="activeScopedPulls"
          :active-bucket="bucket"
          :now-ms="nowMs"
          :waiting-includes-team="view === 'team'"
          :snoozed-needs-me-count="snoozedNeedsMeCount"
          @select-bucket="onSelectBucket"
        />
      </template>

      <template #toolbar>
        <FilterBar
          ref="filterBarRef"
          :view="view"
          :bucket="bucket"
          :q="q"
          :repo-selection="repoSelection"
          :pull-requests="ownershipFilteredPulls"
          :drafts="drafts"
          :draft-count="draftPullRequests.length"
          :snoozed="snoozed"
          :snoozed-count="snoozedPullRequests.length"
          :stale-only="staleOnly"
          v-model:activity-map="activityMap"
          v-model:dependencies-only="dependenciesOnly"
          :group-by-mission="groupByMission"
          :mission-count="missions.length"
          :saved-presets="savedPresets"
          :presets-saving="presetsSaving"
          :presets-error="presetsError"
          :active-preset-name="activePresetName"
          @update:view="view = $event"
          @update:bucket="bucket = $event"
          @update:q="q = $event"
          @toggle-repo="onToggleRepo"
          @toggle-all="onToggleAllRepos"
          @update:drafts="drafts = $event"
          @update:snoozed="snoozed = $event"
          @update:stale-only="staleOnly = $event"
          @update:group-by-mission="groupByMission = $event"
          @apply-preset="onApplyPreset"
          @save-preset="onSavePreset"
          @delete-preset="onDeletePreset"
          @clear="resetFilters"
        />
      </template>
    </AppHeader>

    <div class="workspace-body">
      <main class="dashboard-main">
        <div class="dashboard-banners">
          <WarningStrip
            :server-state="snapshot?.state"
            :warnings="snapshot?.warnings"
            :offline-notice="offlineNotice"
            :refresh-cooldown-notice="refreshCooldownNotice"
            :graphql-rate-limit="snapshot?.rateLimit.graphql"
            :now-ms="nowMs"
            @retry="fetchSnapshot(true)"
          />

          <CiOutageBanner
            :outages="ciOutages"
            :dismissed-keys="dismissedOutageKeys"
            @filter-outage="onFilterOutage"
            @dismiss="onDismissOutage"
            @restore="onRestoreOutage"
          />

          <RecentChangesStrip
            :events="visibleRecentChanges"
            @select-pr-key="onSelectPrByKey"
            @clear="clearRecentChanges"
          />
        </div>

        <div v-if="!isDesktop" class="compact-kpis">
          <KpiStrip
            variant="header"
            :pull-requests="activeScopedPulls"
            :active-bucket="bucket"
            :now-ms="nowMs"
            :waiting-includes-team="view === 'team'"
            :snoozed-needs-me-count="snoozedNeedsMeCount"
            @select-bucket="onSelectBucket"
          />
        </div>

        <div
          v-if="showWaitingRail && !activityMap"
          class="mobile-section-switcher"
          role="group"
          aria-label="Dashboard sections"
        >
          <button
            type="button"
            class="mobile-section-btn"
            :class="{ active: mobileSection === 'queue' }"
            :aria-pressed="mobileSection === 'queue' ? 'true' : 'false'"
            @click="mobileSection = 'queue'"
          >
            <span>Queue</span>
            <span class="mobile-section-count mono-num">{{ primaryQueuePulls.length }}</span>
          </button>
          <button
            type="button"
            class="mobile-section-btn"
            :class="{ active: mobileSection === 'ready-waiting' }"
            :aria-pressed="mobileSection === 'ready-waiting' ? 'true' : 'false'"
            @click="mobileSection = 'ready-waiting'"
          >
            <span>Ready &amp; Wait</span>
            <span
              class="mobile-section-count mono-num"
              :class="{ ready: readyPullRequests.length > 0 }"
            >
              {{ readyPullRequests.length + waitingPullRequests.length }}
            </span>
          </button>
          <button
            type="button"
            class="mobile-section-btn"
            :class="{ active: mobileSection === 'reviewers' }"
            :aria-pressed="mobileSection === 'reviewers' ? 'true' : 'false'"
            @click="mobileSection = 'reviewers'"
          >
            <span>Reviewers</span>
            <span class="mobile-section-count mono-num">{{ reviewerLoad.entries.length }}</span>
          </button>
        </div>

        <ActivityMap
          v-if="activityMap"
          :groups="activityGroups"
          :connections="mapConnections"
          :dependencies-only="dependenciesOnly"
          :fetched-at="snapshot?.fetchedAt"
          :is-loading="loadingPulls"
          :load-error="queueLoadError"
          :has-filters="hasActiveFilters"
          :now-ms="nowMs"
          :selected-key="activeKey"
          :checked-keys="checkedKeys"
          :triage-states="triageStates"
          @retry="fetchSnapshot(true)"
          @clear="resetFilters"
          @select="onSelectPr"
          @jump="focusPull($event, true)"
          @snooze="onSnoozePr"
          @unsnooze="onUnsnoozePr"
        />

        <div
          v-else
          class="dashboard-grid"
          :class="{ 'single-column': !showWaitingRail }"
          :data-mobile-section="showWaitingRail ? mobileSection : 'queue'"
        >
          <ActionQueue
            :pull-requests="primaryQueuePulls"
            :selected-key="activeKey"
            :checked-keys="checkedKeys"
            :now-ms="nowMs"
            :is-loading="loadingPulls && !primaryQueuePulls.length"
            :load-error="queueLoadError"
            :active-bucket="bucket"
            :has-filters="hasActiveFilters"
            :has-search-query="q.trim().length > 0"
            :show-snoozed="snoozed"
            :snoozed-count="snoozedPullRequests.length"
            :ready-count="readyPullRequests.length"
            :waiting-count="waitingPullRequests.length"
            :total-open-count="repoScopedPulls.length"
            :group-by-mission="groupByMission"
            :missions="missions"
            :sync-states="syncStates"
            :draft-states="draftStates"
            :merge-states="mergeStates"
            :repo-labels-states="repoLabelsStates"
            :label-states="labelStates"
            :rerun-states="rerunStates"
            :triage-states="triageStates"
            :shared-ci-by-key="sharedCiByKey"
            :recent-change-by-key="recentChangeByKey"
            :read-only="readOnly"
            @select="onSelectPr"
            @toggle-check="onToggleCheck"
            @sync="syncPullRequest"
            @rerun-checks="rerunPullChecks"
            @toggle-draft="onToggleDraft"
            @request-merge="openMergeConfirm"
            @load-labels="onLoadLabels"
            @retry-load-labels="onRetryLoadLabels"
            @update-labels="updatePullLabels"
            @toggle-pin="onTogglePin"
            @snooze="onSnoozePr"
            @unsnooze="onUnsnoozePr"
            @show-snoozed="snoozed = true"
            @select-bucket="onSelectBucket"
            @retry="fetchSnapshot(true)"
          >
          </ActionQueue>

          <aside
            v-if="showWaitingRail"
            class="context-rail app-scroll"
            aria-label="Ready and waiting queues"
          >
            <ReadyPanel
              class="rail-ready-waiting"
              :pull-requests="readyPullRequests"
              :selected-key="activeKey"
              :now-ms="nowMs"
              :merge-states="mergeStates"
              :read-only="readOnly"
              @select="onSelectPr"
              @request-merge="openMergeConfirm"
            >
            </ReadyPanel>

            <WaitingPanel
              class="rail-ready-waiting"
              heading-id="waiting-ci-heading"
              title="Waiting on CI"
              empty-text="No pull requests waiting on CI."
              :pull-requests="waitingCiPullRequests"
              :selected-key="activeKey"
              :now-ms="nowMs"
              :read-only="readOnly"
              :sync-states="syncStates"
              :draft-states="draftStates"
              @select="onSelectPr"
              @sync="syncPullRequest"
              @toggle-draft="onToggleDraft"
            >
            </WaitingPanel>

            <WaitingPanel
              class="rail-ready-waiting"
              :pull-requests="waitingOtherPullRequests"
              :selected-key="activeKey"
              :now-ms="nowMs"
              :read-only="readOnly"
              :sync-states="syncStates"
              :draft-states="draftStates"
              @select="onSelectPr"
              @sync="syncPullRequest"
              @toggle-draft="onToggleDraft"
            >
            </WaitingPanel>

            <ReviewerLoadPanel
              class="rail-reviewers"
              :entries="reviewerLoad.entries"
              :active-query="q"
              @filter-reviewer="onFilterByReviewer"
            />
          </aside>
        </div>
      </main>

      <PrInspector
        :mode="isDesktop ? 'dialog' : 'inline'"
        :pr="selectedPr"
        :inspector="inspector"
        :now-ms="nowMs"
        :viewer-login="snapshot?.viewer.login"
        :resolved-theme="resolvedTheme"
        :sync-state="selectedPr ? syncStates[selectedPr.key] : undefined"
        :draft-state="selectedPr ? draftStates[selectedPr.key] : undefined"
        :auto-merge-state="selectedPr ? autoMergeStates[selectedPr.key] : undefined"
        :merge-state="selectedPr ? mergeStates[selectedPr.key] : undefined"
        :repo-labels-state="selectedPr ? repoLabelsStates[selectedPr.repository] : undefined"
        :label-state="selectedPr ? labelStates[selectedPr.key] : undefined"
        :rerun-state="selectedPr ? rerunStates[selectedPr.key] : undefined"
        :check-summary-states="checkSummaryStates"
        :triage-state="selectedPr ? triageStates[selectedPr.key] : undefined"
        :review-submit-state="selectedPr ? reviewSubmitStates[selectedPr.key] : undefined"
        :thread-action-states="threadActionStates"
        :repo-reviewers-state="selectedPr ? repoReviewersStates[selectedPr.repository] : undefined"
        :pr-reviewers-state="selectedPr ? prReviewersStates[selectedPr.key] : undefined"
        :reviewer-load-by-login="reviewerLoad.loadByLogin"
        :flaky-checks="flakyChecks"
        :mission-siblings="missionSiblingsFor(selectedPr)"
        :read-only="readOnly"
        @close="closeInspector"
        @retry="openInspector"
        @sync="syncPullRequest"
        @rerun-checks="rerunPullChecks"
        @load-check-summary="loadCheckSummary"
        @toggle-pin="onTogglePin"
        @snooze="onSnoozePr"
        @unsnooze="onUnsnoozePr"
        @submit-review="submitPullReview"
        @reply-thread="replyToPullThread"
        @resolve-thread="togglePullThreadResolved"
        @load-reviewers="onLoadReviewers"
        @retry-load-reviewers="onRetryLoadReviewers"
        @update-reviewers="updatePullReviewers"
        @toggle-draft="onToggleDraft"
        @toggle-auto-merge="togglePullAutoMerge"
        @request-merge="openMergeConfirm"
        @load-labels="onLoadLabels"
        @retry-load-labels="onRetryLoadLabels"
        @update-labels="updatePullLabels"
        @open-mermaid="openMermaidFullscreen(selectedPr, $event)"
        @select-pr="onSelectPr"
        @select-pr-key="onSelectPrByKey"
      />

      <aside
        v-if="!activityMap && isDesktop && inspector.status === 'closed'"
        class="inspector-placeholder"
        aria-label="Pull request details panel"
      >
        <div class="inspector-placeholder-inner">
          <p class="inspector-placeholder-title">No pull request selected</p>
          <p class="inspector-placeholder-hint">
            Select a pull request from the left to inspect checks, reviews, overlaps, and timeline.
          </p>
          <p class="inspector-placeholder-keys">
            <kbd>j</kbd> / <kbd>k</kbd> navigate · <kbd>Enter</kbd> inspect · <kbd>Esc</kbd> close
          </p>
        </div>
      </aside>

      <ToastStack
        :stack="toastStack"
        @dismiss="dismissToast"
        @pause="pauseToasts"
        @resume="resumeToasts"
      />
    </div>

    <BulkActionBar
      ref="bulkBarRef"
      :selected-pulls="selectedBulkPulls"
      :visible-count="primaryQueuePulls.length"
      :bulk-state="bulkState"
      :preflight="bulkPreflight"
      :read-only="readOnly"
      @select-all-visible="selectAllVisible"
      @clear-selection="clearBulkSelection"
      @copy-agent-prompt="onCopyAgentPrompt"
      @bulk-sync="requestBulkSync(selectedBulkPulls)"
      @bulk-rerun="requestBulkRerun(selectedBulkPulls)"
      @bulk-pin="runBulkPin(selectedBulkPulls)"
      @bulk-snooze="runBulkSnooze(selectedBulkPulls)"
      @bulk-draft="requestBulkDraft(selectedBulkPulls, $event)"
      @confirm-preflight="confirmBulkPreflight"
      @cancel-preflight="cancelBulkPreflight"
      @retry-failed="retryBulkFailures"
      @cancel-bulk="cancelBulkAction"
      @dismiss-bulk="dismissBulkAction"
    />

    <footer class="app-footer">
      <div class="app-footer-inner">
        <div class="footer-shortcuts-wrap">
          <button
            ref="shortcutsTriggerRef"
            type="button"
            class="shortcuts-trigger-btn"
            :class="{ active: shortcutsOpen }"
            aria-haspopup="dialog"
            :aria-expanded="shortcutsOpen ? 'true' : 'false'"
            aria-controls="shortcuts-popover"
            aria-label="Keyboard shortcuts"
            aria-keyshortcuts="?"
            @pointerdown="onShortcutsPointerDown"
            @click="onShortcutsClick"
          >
            <kbd>?</kbd>
            <span>Shortcuts</span>
          </button>

          <div
            id="shortcuts-popover"
            ref="shortcutsPopoverRef"
            popover="auto"
            role="dialog"
            aria-label="Keyboard shortcuts"
            class="shortcuts-popover"
            :class="{ 'fallback-open': shortcutsFallbackOpen }"
            @toggle="onShortcutsPopoverToggle"
            @keydown.esc.stop.prevent="closeShortcuts(true)"
          >
            <div class="shortcuts-head">
              <span class="shortcuts-title">Keyboard shortcuts</span>
              <button
                type="button"
                class="shortcuts-close-btn"
                aria-label="Close keyboard shortcuts"
                @click="closeShortcuts(true)"
              >
                ×
              </button>
            </div>
            <dl class="shortcuts-grid">
              <div>
                <dt><kbd>⌘K</kbd></dt>
                <dd>Command palette</dd>
              </div>
              <div>
                <dt><kbd>j</kbd> / <kbd>k</kbd></dt>
                <dd>Navigate PR cards</dd>
              </div>
              <div>
                <dt><kbd>Enter</kbd></dt>
                <dd>Inspect active PR</dd>
              </div>
              <div>
                <dt><kbd>x</kbd></dt>
                <dd>Select for bulk action</dd>
              </div>
              <div>
                <dt><kbd>o</kbd></dt>
                <dd>Open on GitHub</dd>
              </div>
              <div>
                <dt><kbd>p</kbd></dt>
                <dd>Pin / unpin PR</dd>
              </div>
              <div>
                <dt><kbd>z</kbd></dt>
                <dd>Snooze / unsnooze PR</dd>
              </div>
              <div>
                <dt><kbd>/</kbd></dt>
                <dd>Focus search</dd>
              </div>
              <div>
                <dt><kbd>r</kbd></dt>
                <dd>Refresh from GitHub</dd>
              </div>
              <div>
                <dt><kbd>Esc</kbd></dt>
                <dd>Close panel, selection, or search</dd>
              </div>
            </dl>
          </div>

          <span class="footer-quick-hint">
            <kbd>⌘K</kbd> commands · <kbd>/</kbd> search · <kbd>j</kbd>/<kbd>k</kbd> navigate
          </span>
        </div>

        <span class="footer-summary mono-num">
          {{ primaryQueuePulls.length }} shown · {{ repoScopedPulls.length }} open
        </span>
      </div>
    </footer>

    <ZenTriageDialog
      :open="zenOpen"
      :pr="zenPr"
      :index="zenIndex"
      :total="zenQueue.length"
      :read-only="readOnly"
      @close="zenOpen = false"
      @next="zenNext"
      @prev="zenPrev"
      @approve="zenApprove"
      @merge="zenMerge"
      @rerun="zenRerun"
      @snooze="zenSnooze"
    />

    <HistoryDialog
      :open="historyOpen"
      :points="historyState.status === 'ready' ? historyState.points : []"
      :loading="historyState.status === 'loading'"
      :error="historyState.status === 'error' ? historyState.error : null"
      @close="historyOpen = false"
      @refresh="refreshHistory"
    />

    <MergeConfirmDialog
      :open="mergeConfirm.status === 'open'"
      :pr="mergeConfirm.status === 'open' ? mergeConfirm.pr : null"
      :initial-method="mergeConfirm.status === 'open' ? mergeConfirm.mergeMethod : 'squash'"
      :merge-state="mergeConfirm.status === 'open' ? mergeStates[mergeConfirm.pr.key] : undefined"
      :dependency-warnings="
        mergeConfirm.status === 'open' ? mergeDependencyWarningsFor(mergeConfirm.pr) : []
      "
      :read-only="readOnly"
      @close="closeMergeConfirm"
      @confirm="onConfirmMerge"
    />

    <MermaidFullscreenDialog
      :open="mermaidFullscreen.status === 'open'"
      :title="mermaidFullscreen.status === 'open' ? mermaidFullscreen.title : 'Mermaid diagram'"
      :source="mermaidFullscreen.status === 'open' ? mermaidFullscreen.source : ''"
      :resolved-theme="resolvedTheme"
      @close="closeMermaidFullscreen"
    />

    <CommandPaletteDialog :open="paletteOpen" :commands="paletteCommands" @close="closePalette" />

    <ShipRadarDialog
      :open="shipRadarOpen"
      :radar-state="shipRadarState"
      :repo-selection="repoSelection"
      :now-ms="nowMs"
      @close="closeShipRadar"
      @refresh="loadShipRadar(true)"
    />

    <div class="visually-hidden" aria-live="polite" aria-atomic="true">
      {{ announcement }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import ActivityMap from '@/components/ActivityMap.vue';
import { activityLinks, groupActivityPulls } from '@/utils/activity-map';
import ActionQueue from '@/components/ActionQueue.vue';
import AppHeader from '@/components/AppHeader.vue';
import HistoryDialog from '@/components/HistoryDialog.vue';
import ZenTriageDialog from '@/components/ZenTriageDialog.vue';
import BulkActionBar from '@/components/BulkActionBar.vue';
import CiOutageBanner from '@/components/CiOutageBanner.vue';
import CommandPaletteDialog from '@/components/CommandPaletteDialog.vue';
import FilterBar from '@/components/FilterBar.vue';
import KpiStrip from '@/components/KpiStrip.vue';
import MergeConfirmDialog from '@/components/MergeConfirmDialog.vue';
import MermaidFullscreenDialog from '@/components/MermaidFullscreenDialog.vue';
import PrInspector from '@/components/PrInspector.vue';
import ReadyPanel from '@/components/ReadyPanel.vue';
import RecentChangesStrip from '@/components/RecentChangesStrip.vue';
import ReviewerLoadPanel from '@/components/ReviewerLoadPanel.vue';
import ShipRadarDialog from '@/components/ShipRadarDialog.vue';
import ToastStack from '@/components/ToastStack.vue';
import WaitingPanel from '@/components/WaitingPanel.vue';
import WarningStrip from '@/components/WarningStrip.vue';
import { useAppBadge } from '@/composables/use-app-badge';
import { useDashboardState } from '@/composables/use-dashboard-state';
import { useNotifications } from '@/composables/use-notifications';
import { usePwaInstall } from '@/composables/use-pwa-install';
import { useReadOnly } from '@/composables/use-read-only';
import { useTheme } from '@/composables/use-theme';
import { type PushToastInput, useToastStack } from '@/composables/use-toast-stack';
import {
  type BucketFilter,
  matchesRepoSelection,
  toggleAllReposSelection,
  toggleRepoInSelection,
  useUrlState,
} from '@/composables/use-url-state';
import type { MetricsPoint } from '@/server/metrics-store';
import type {
  CiOutageAlert,
  FlakyCheckSummary,
  MergeMethod,
  PrView,
  SavedFilterPreset,
  SnapshotMission,
  SnoozeCondition,
} from '@/types/pr';
import {
  IDLE_BULK_ACTION_STATE,
  runBulkAction,
  type BulkActionState,
  type BulkPreflightState,
  type BulkRunKind,
} from '@/utils/bulk-runner';
import { buildAgentPrompt } from '@/utils/agent-prompt';
import type { PaletteCommand } from '@/utils/command-palette';
import {
  BUILT_IN_PRESETS,
  dashboardFiltersToPresetFilters,
  presetFiltersEqual,
  presetFiltersToDashboardFilters,
} from '@/utils/presets';
import { isPrReadyToMerge } from '@/utils/ready-to-merge';
import { deriveReviewerLoad } from '@/utils/reviewer-load';
import {
  diffSnapshots,
  mergeRecentChanges,
  type SnapshotChangeEvent,
  type SnapshotChangeKind,
} from '@/utils/snapshot-diff';
import { UNDO_TOAST_DURATION_MS } from '@/utils/toast-stack';
import { isPrPinned, isPrSnoozed } from '@/utils/triage';
import { isWaitingOnCi } from '@/utils/waiting';

type MergeConfirmState =
  | { status: 'closed' }
  | { status: 'open'; pr: PrView; mergeMethod: MergeMethod };

type MermaidFullscreenState =
  | { status: 'closed' }
  | { status: 'open'; title: string; source: string };

type MobileSection = 'queue' | 'ready-waiting' | 'reviewers';

const {
  clientState,
  snapshot,
  nowMs,
  nextRefreshAtMs,
  recentlyUpdated,
  pollIntervalMs,
  isStale,
  offlineNotice,
  refreshCooldownNotice,
  announcement,
  inspector,
  syncStates,
  draftStates,
  autoMergeStates,
  mergeStates,
  repoLabelsStates,
  labelStates,
  rerunStates,
  checkSummaryStates,
  triageStates,
  reviewSubmitStates,
  threadActionStates,
  repoReviewersStates,
  prReviewersStates,
  savedPresets,
  presetsSaving,
  presetsError,
  shipRadarState,
  fetchSnapshot,
  loadShipRadar,
  syncPullRequest,
  rerunPullChecks,
  loadCheckSummary,
  updatePullTriage,
  submitPullReview,
  replyToPullThread,
  togglePullThreadResolved,
  loadRepoReviewers,
  updatePullReviewers,
  saveFilterPreset,
  deleteFilterPreset,
  togglePullDraft,
  togglePullAutoMerge,
  mergePullRequest,
  loadRepoLabels,
  updatePullLabels,
  openInspector,
  closeInspector,
  setPollIntervalMs,
} = useDashboardState();

function onLoadLabels(pr: PrView): void {
  void loadRepoLabels(pr.owner, pr.repo, false);
}

function onRetryLoadLabels(pr: PrView): void {
  void loadRepoLabels(pr.owner, pr.repo, true);
}

function onTogglePin(pr: PrView): void {
  const pinned = isPrPinned(pr);
  void updatePullTriage(pr, pinned ? 'unpin' : 'pin').then((ok) => {
    if (!ok) {
      return;
    }
    pushToast({
      message: pinned ? `Unpinned ${pr.key}.` : `Pinned ${pr.key}.`,
      durationMs: UNDO_TOAST_DURATION_MS,
      action: {
        label: 'Undo',
        run: () => void updatePullTriage(pr, pinned ? 'pin' : 'unpin'),
      },
    });
  });
}

function onSnoozePr(pr: PrView, condition: SnoozeCondition): void {
  void updatePullTriage(pr, 'snooze', condition).then((ok) => {
    if (!ok) {
      return;
    }
    pushToast({
      message: `Snoozed ${pr.key}.`,
      durationMs: UNDO_TOAST_DURATION_MS,
      action: {
        label: 'Undo',
        run: () => void updatePullTriage(pr, 'unsnooze'),
      },
    });
  });
}

function onUnsnoozePr(pr: PrView): void {
  const previousCondition = pr.triage?.snoozeCondition;
  void updatePullTriage(pr, 'unsnooze').then((ok) => {
    if (!ok) {
      return;
    }
    pushToast({
      message: `Unsnoozed ${pr.key}.`,
      durationMs: UNDO_TOAST_DURATION_MS,
      action: previousCondition
        ? {
            label: 'Undo',
            run: () => void updatePullTriage(pr, 'snooze', previousCondition),
          }
        : undefined,
    });
  });
}

async function onToggleDraft(pr: PrView, nextDraft: boolean): Promise<void> {
  if (readOnly.value) {
    return;
  }
  const ok = await togglePullDraft(pr, nextDraft);
  if (!ok) {
    return;
  }
  pushToast({
    message: nextDraft ? `Converted ${pr.key} to draft.` : `Marked ${pr.key} ready for review.`,
    durationMs: UNDO_TOAST_DURATION_MS,
    action: {
      label: 'Undo',
      run: () => {
        const current = snapshot.value?.pullRequests.find((item) => item.key === pr.key);
        if (current) {
          void togglePullDraft(current, !nextDraft);
        }
      },
    },
  });
}

function onLoadReviewers(pr: PrView): void {
  void loadRepoReviewers(pr.owner, pr.repo, false);
}

function onRetryLoadReviewers(pr: PrView): void {
  void loadRepoReviewers(pr.owner, pr.repo, true);
}

const mergeConfirm = ref<MergeConfirmState>({ status: 'closed' });
const mermaidFullscreen = ref<MermaidFullscreenState>({ status: 'closed' });

function openMermaidFullscreen(pr: PrView | null, source: string): void {
  const label = pr ? `${pr.key} · ${pr.title}` : 'Mermaid diagram';
  mermaidFullscreen.value = { status: 'open', title: label, source };
}

function closeMermaidFullscreen(): void {
  mermaidFullscreen.value = { status: 'closed' };
}

function openMergeConfirm(pr: PrView, mergeMethod: MergeMethod): void {
  if (readOnly.value) {
    return;
  }
  mergeConfirm.value = { status: 'open', pr, mergeMethod };
}

function closeMergeConfirm(): void {
  mergeConfirm.value = { status: 'closed' };
}

async function onConfirmMerge(pr: PrView, mergeMethod: MergeMethod): Promise<void> {
  if (readOnly.value) {
    return;
  }
  const merged = await mergePullRequest(pr, mergeMethod);
  if (merged) {
    closeMergeConfirm();
    if (zenOpen.value) {
      zenNext();
    }
    pushToast({
      message: `Merged ${pr.key}.`,
      tone: 'success',
      durationMs: 10_000,
      action: {
        label: 'View on GitHub',
        run: () => window.open(pr.url, '_blank', 'noopener,noreferrer'),
      },
    });
    window.setTimeout(focusQueueStart, 0);
  }
}

const { resolvedTheme, toggleTheme } = useTheme();
const {
  toastStack,
  pushToast: pushStackToast,
  dismissToast,
  pauseToasts,
  resumeToasts,
} = useToastStack();

// ToastStack is a live region, so clear the hidden announcement region to avoid
// announcing the same message twice.
function pushToast(toast: PushToastInput): void {
  announcement.value = '';
  pushStackToast(toast);
}
const { readOnly, toggleReadOnly } = useReadOnly();
const { notificationMode, toggleNotifications, notifyEvents } = useNotifications();
const { canInstall, isInstalling, installStatusMessage, installApp } = usePwaInstall();
const recentChanges = ref<SnapshotChangeEvent[]>([]);
let previousDiffPulls: PrView[] | null = null;
let previousDiffFetchedAt = '';

watch(snapshot, (next, previous) => {
  if (!next || next.partial) {
    return;
  }
  const confirmation = mergeConfirm.value;
  if (previous?.partial && confirmation.status === 'open') {
    const updated = next.pullRequests.find((pr) => pr.key === confirmation.pr.key);
    if (updated && updated.headRefOid === confirmation.pr.headRefOid) {
      mergeConfirm.value = { ...confirmation, pr: updated };
    } else {
      closeMergeConfirm();
    }
  }
  if (previousDiffPulls && next.fetchedAt !== previousDiffFetchedAt) {
    const detected = diffSnapshots(previousDiffPulls, next.pullRequests, next.fetchedAt);
    if (detected.length > 0) {
      recentChanges.value = mergeRecentChanges(recentChanges.value, detected);
      notifyEvents(
        detected.filter((event) => matchesRepoSelection(repoSelection.value, event.repository)),
        onSelectPrByKey,
      );
    }
  }
  previousDiffPulls = next.pullRequests;
  previousDiffFetchedAt = next.fetchedAt;
});

function clearRecentChanges(): void {
  const cleared = recentChanges.value;
  recentChanges.value = [];
  if (cleared.length === 0) {
    return;
  }
  pushToast({
    message: `Cleared ${cleared.length} recent change${cleared.length === 1 ? '' : 's'}.`,
    tone: 'info',
    durationMs: 8_000,
    action: {
      label: 'Undo',
      run: () => {
        recentChanges.value = mergeRecentChanges(recentChanges.value, cleared);
      },
    },
  });
}

function compactChangeLabel(kind: SnapshotChangeKind): string {
  switch (kind) {
    case 'ready':
      return 'now ready';
    case 'ci-green':
      return 'CI green';
    case 'ci-red':
      return 'CI failed';
    case 'approved':
      return 'approved';
    case 'changes-requested':
      return 'changes req';
    case 'conflicted':
      return 'conflicted';
    case 'review-requested':
      return 'new review';
    case 'closed':
      return 'closed';
  }
}

const visibleRecentChanges = computed<SnapshotChangeEvent[]>(() =>
  recentChanges.value.filter((event) =>
    matchesRepoSelection(repoSelection.value, event.repository),
  ),
);

const recentChangeByKey = computed<
  Record<string, { label: string; tone: 'ok' | 'amber' | 'red' | 'blue' | 'muted' }>
>(() => {
  const map: Record<string, { label: string; tone: 'ok' | 'amber' | 'red' | 'blue' | 'muted' }> =
    {};
  for (const evt of visibleRecentChanges.value) {
    if (!map[evt.prKey] && evt.kind !== 'closed') {
      map[evt.prKey] = { label: compactChangeLabel(evt.kind), tone: evt.tone };
    }
  }
  return map;
});
const {
  view,
  bucket,
  q,
  repoSelection,
  drafts,
  snoozed,
  staleOnly,
  groupByMission,
  activityMap,
  dependenciesOnly,
  selectedPrKey,
  bulkKeys,
  applyFilters,
  resetFilters,
} = useUrlState();

type HistoryState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; points: MetricsPoint[] }
  | { status: 'error'; error: string };

const zenOpen = ref<boolean>(false);
const zenIndex = ref<number>(0);
const zenQueue = computed<PrView[]>(
  () =>
    snapshot.value?.pullRequests.filter(
      (pr) => matchesRepo(pr) && pr.bucket === 'needs-me' && !isPrSnoozed(pr),
    ) ?? [],
);
const zenPr = computed<PrView | null>(() => zenQueue.value[zenIndex.value] ?? null);

watch(
  () => zenQueue.value.length,
  (length) => {
    if (zenIndex.value > Math.max(0, length - 1)) {
      zenIndex.value = Math.max(0, length - 1);
    }
  },
);

function openZen(): void {
  zenIndex.value = 0;
  zenOpen.value = true;
}

function zenNext(): void {
  if (zenIndex.value < zenQueue.value.length - 1) {
    zenIndex.value += 1;
  }
}

function zenPrev(): void {
  if (zenIndex.value > 0) {
    zenIndex.value -= 1;
  }
}

async function zenApprove(pr: PrView): Promise<void> {
  if (readOnly.value) {
    return;
  }
  const ok = await submitPullReview(pr, 'APPROVE');
  if (ok) {
    zenNext();
  }
}

function zenMerge(pr: PrView): void {
  if (readOnly.value) {
    return;
  }
  openMergeConfirm(pr, 'squash');
}

async function zenRerun(pr: PrView): Promise<void> {
  if (readOnly.value) {
    return;
  }
  await rerunPullChecks(pr);
}

async function zenSnooze(pr: PrView, condition: SnoozeCondition): Promise<void> {
  if (readOnly.value) {
    return;
  }
  const ok = await updatePullTriage(pr, 'snooze', condition);
  if (ok) {
    zenNext();
  }
}

const historyOpen = ref<boolean>(false);
const historyState = ref<HistoryState>({ status: 'idle' });

async function refreshHistory(): Promise<void> {
  historyState.value = { status: 'loading' };
  try {
    const response = await fetch('/api/metrics');
    if (!response.ok) {
      throw new Error(`History request failed (HTTP ${response.status}).`);
    }
    const data = (await response.json()) as { points?: MetricsPoint[] };
    historyState.value = { status: 'ready', points: data.points ?? [] };
  } catch (error) {
    historyState.value = {
      status: 'error',
      error: error instanceof Error ? error.message : 'Could not load history.',
    };
  }
}

function openHistory(): void {
  historyOpen.value = true;
  if (historyState.value.status === 'idle' || historyState.value.status === 'error') {
    void refreshHistory();
  }
}

const paletteOpen = ref<boolean>(false);
const shipRadarOpen = ref<boolean>(false);
const mobileSection = ref<MobileSection>('queue');
const shortcutsTriggerRef = ref<HTMLButtonElement | null>(null);
const shortcutsPopoverRef = ref<HTMLDivElement | null>(null);
const shortcutsOpen = ref<boolean>(false);
const shortcutsFallbackOpen = ref<boolean>(false);
let shortcutsWasOpenOnPointerDown = false;
const checkedKeys = ref<Set<string>>(new Set());
const lastCheckedKey = ref<string | null>(null);

watch(
  () => inspector.value.key ?? null,
  (key) => {
    if ((selectedPrKey.value ?? null) !== key) {
      selectedPrKey.value = key;
    }
  },
);

watch(
  checkedKeys,
  (keys) => {
    const next = [...keys];
    if (
      next.length !== bulkKeys.value.length ||
      next.some((key, index) => key !== bulkKeys.value[index])
    ) {
      bulkKeys.value = next;
    }
  },
  { deep: true },
);
const bulkState = ref<BulkActionState>(IDLE_BULK_ACTION_STATE);
const bulkPreflight = ref<BulkPreflightState | null>(null);
const lastBulkRun = ref<{ kind: BulkRunKind; targetDraft: boolean } | null>(null);
let bulkCancelled = false;

watch(checkedKeys, () => {
  bulkPreflight.value = null;
});

function supportsNativePopover(el: HTMLElement | null): el is HTMLElement & {
  showPopover: (options?: { source?: HTMLElement }) => void;
  hidePopover: () => void;
} {
  return Boolean(
    el && typeof el.showPopover === 'function' && typeof el.hidePopover === 'function',
  );
}

function positionShortcutsPopover(): void {
  if (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('position-area', 'block-start')
  ) {
    return;
  }
  const popover = shortcutsPopoverRef.value;
  const trigger = shortcutsTriggerRef.value;
  if (!popover || !trigger || typeof window === 'undefined') {
    return;
  }
  const rect = trigger.getBoundingClientRect();
  const width = popover.offsetWidth || 280;
  const height = popover.offsetHeight || 260;
  const margin = 8;
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
  const top = Math.max(margin, rect.top - height - 6);
  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
}

function onShortcutsClickOutside(event: MouseEvent): void {
  const target = event.target as Node | null;
  if (
    target &&
    (shortcutsPopoverRef.value?.contains(target) || shortcutsTriggerRef.value?.contains(target))
  ) {
    return;
  }
  closeShortcuts(false);
}

function detachShortcutsListeners(): void {
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', onShortcutsClickOutside, { capture: true });
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', positionShortcutsPopover);
  }
}

function closeShortcuts(restoreFocus = false): void {
  const popover = shortcutsPopoverRef.value;
  if (supportsNativePopover(popover)) {
    try {
      popover.hidePopover();
    } catch {
      // Already closed
    }
  }
  shortcutsFallbackOpen.value = false;
  shortcutsOpen.value = false;
  detachShortcutsListeners();
  if (restoreFocus) {
    shortcutsTriggerRef.value?.focus();
  }
}

function openShortcuts(): void {
  const popover = shortcutsPopoverRef.value;
  const trigger = shortcutsTriggerRef.value;
  if (supportsNativePopover(popover)) {
    try {
      popover.showPopover(trigger ? { source: trigger } : undefined);
      shortcutsOpen.value = true;
      shortcutsFallbackOpen.value = false;
    } catch {
      shortcutsFallbackOpen.value = true;
      shortcutsOpen.value = true;
      if (typeof document !== 'undefined') {
        document.addEventListener('click', onShortcutsClickOutside, { capture: true });
      }
    }
  } else {
    shortcutsFallbackOpen.value = true;
    shortcutsOpen.value = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('click', onShortcutsClickOutside, { capture: true });
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', positionShortcutsPopover);
  }
  void nextTick(() => positionShortcutsPopover());
}

function onShortcutsPointerDown(): void {
  shortcutsWasOpenOnPointerDown = shortcutsOpen.value;
}

function onShortcutsClick(): void {
  if (shortcutsWasOpenOnPointerDown) {
    shortcutsWasOpenOnPointerDown = false;
    closeShortcuts(false);
    return;
  }
  if (shortcutsOpen.value) {
    closeShortcuts(false);
  } else {
    openShortcuts();
  }
}

function onShortcutsPopoverToggle(event: Event): void {
  const toggleEvent = event as ToggleEvent;
  if (toggleEvent.newState === 'open') {
    shortcutsOpen.value = true;
    void nextTick(() => positionShortcutsPopover());
  } else {
    shortcutsOpen.value = false;
    shortcutsFallbackOpen.value = false;
    detachShortcutsListeners();
  }
}

function openPalette(): void {
  paletteOpen.value = true;
}

function closePalette(): void {
  paletteOpen.value = false;
}

function openShipRadar(): void {
  shipRadarOpen.value = true;
  void loadShipRadar(false);
}

function closeShipRadar(): void {
  shipRadarOpen.value = false;
}

function onApplyPreset(filters: SavedFilterPreset['filters']): void {
  applyFilters(presetFiltersToDashboardFilters(filters));
}

function onSavePreset(name: string): void {
  void saveFilterPreset(name, currentPresetFilters.value);
}

async function onCopyAgentPrompt(pr: PrView): Promise<void> {
  const prompt = buildAgentPrompt(pr);
  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error('Clipboard unavailable');
    }
    await navigator.clipboard.writeText(prompt);
    pushToast({
      message: `Copied agent prompt for ${pr.key}.`,
      tone: 'success',
      durationMs: 6_000,
    });
  } catch {
    window.prompt('Copy the agent prompt:', prompt);
  }
}

function onDeletePreset(id: string): void {
  const preset = savedPresets.value.find((candidate) => candidate.id === id);
  void deleteFilterPreset(id);
  if (preset) {
    pushToast({
      message: `Deleted preset "${preset.name}".`,
      tone: 'info',
      durationMs: 8_000,
      action: {
        label: 'Undo',
        run: () => {
          void saveFilterPreset(preset.name, preset.filters);
        },
      },
    });
  }
}

const currentPresetFilters = computed(() =>
  dashboardFiltersToPresetFilters({
    view: view.value,
    bucket: bucket.value,
    q: q.value,
    repoSelection: repoSelection.value,
    drafts: drafts.value,
    snoozed: snoozed.value,
    staleOnly: staleOnly.value,
    groupByMission: groupByMission.value,
    dependenciesOnly: dependenciesOnly.value,
  }),
);

const activePresetName = computed<string | null>(() => {
  const match = [...BUILT_IN_PRESETS, ...savedPresets.value].find((preset) =>
    presetFiltersEqual(preset.filters, currentPresetFilters.value),
  );
  return match?.name ?? null;
});

const filterBarRef = ref<InstanceType<typeof FilterBar> | null>(null);
const cursorKey = ref<string | null>(null);
const shellRef = ref<HTMLElement | null>(null);
const bulkBarRef = ref<InstanceType<typeof BulkActionBar> | null>(null);
const isDesktop = ref<boolean>(true);

const allPullRequests = computed<PrView[]>(() => snapshot.value?.pullRequests ?? []);
const selectedRepoPulls = computed(() => allPullRequests.value.filter(matchesRepo));
const needsAttentionBadgeCount = computed<number>(
  () => selectedRepoPulls.value.filter((pr) => pr.bucket === 'needs-me' && !isPrSnoozed(pr)).length,
);
useAppBadge(needsAttentionBadgeCount);
const ciOutages = computed<CiOutageAlert[]>(() =>
  (snapshot.value?.ciOutages ?? []).filter((outage) =>
    matchesRepoSelection(repoSelection.value, outage.repository),
  ),
);
const flakyChecks = computed<FlakyCheckSummary[]>(() => snapshot.value?.flakyChecks ?? []);
const missions = computed<SnapshotMission[]>(() => {
  const all = snapshot.value?.missions ?? [];
  if (repoSelection.value.mode === 'all') {
    return all;
  }
  const byKey = new Map(repoScopedPulls.value.map((pr) => [pr.key, pr]));
  const scoped: SnapshotMission[] = [];
  for (const mission of all) {
    const prKeys = mission.prKeys.filter((key) => byKey.has(key));
    if (prKeys.length === 0) {
      continue;
    }
    const pulls = prKeys.map((key) => byKey.get(key)!);
    const repositories = Array.from(new Set(pulls.map((pr) => pr.repository))).sort();
    scoped.push({
      ...mission,
      prKeys,
      repositories,
      readyCount: pulls.filter((pr) => pr.bucket === 'ready').length,
      totalCount: pulls.length,
      hasCrossRepo: repositories.length > 1,
    });
  }
  return scoped;
});

function missionSiblingsFor(pr: PrView | null): PrView[] {
  if (!pr?.mission) {
    return [];
  }
  const mission = missions.value.find((m) => m.id === pr.mission?.id);
  if (!mission) {
    return [];
  }
  const byKey = new Map(repoScopedPulls.value.map((p) => [p.key, p]));
  return mission.prKeys.map((key) => byKey.get(key)).filter((p): p is PrView => Boolean(p));
}

function mergeDependencyWarningsFor(pr: PrView | null): string[] {
  if (snapshot.value?.partial) {
    return ['Dependency and file overlap checks are still loading.'];
  }
  if (!pr?.mission) {
    return [];
  }
  const byKey = new Map(repoScopedPulls.value.map((p) => [p.key, p]));
  const warnings: string[] = [];
  if (pr.mission.stackParentKey) {
    const parent = byKey.get(pr.mission.stackParentKey);
    if (parent) {
      warnings.push(
        `Stacked on ${parent.key} (${parent.headRefName}), which is still open. Merge the base PR first.`,
      );
    }
  }
  for (const depKey of pr.mission.blockedByKeys ?? []) {
    if (depKey === pr.mission.stackParentKey) {
      continue;
    }
    const dep = byKey.get(depKey);
    if (dep) {
      warnings.push(`Marked dependent on ${dep.key} ("${dep.title}"), which is still open.`);
    }
  }
  return warnings;
}
const dismissedOutageKeys = ref<Set<string>>(new Set());

const sharedCiByKey = computed<Record<string, string[]>>(() => {
  const map: Record<string, string[]> = {};
  for (const outage of ciOutages.value) {
    for (const key of outage.affectedPrKeys) {
      const existing = map[key];
      if (existing) {
        if (!existing.includes(outage.checkName)) {
          existing.push(outage.checkName);
        }
      } else {
        map[key] = [outage.checkName];
      }
    }
  }
  return map;
});

function onDismissOutage(key: string): void {
  const next = new Set(dismissedOutageKeys.value);
  next.add(key);
  dismissedOutageKeys.value = next;
}

function onRestoreOutage(key: string): void {
  const next = new Set(dismissedOutageKeys.value);
  next.delete(key);
  dismissedOutageKeys.value = next;
}

function onFilterOutage(outage: CiOutageAlert): void {
  applyFilters({
    view: 'all',
    bucket: 'ci-failing',
    q: outage.checkName,
    repoSelection: { mode: 'subset', repos: [outage.repository] },
    drafts: false,
    snoozed: false,
    staleOnly: false,
  });
}

function matchesOwnership(pr: PrView): boolean {
  if (view.value === 'mine') {
    return pr.sources.includes('authored');
  }
  if (view.value === 'review') {
    return pr.sources.includes('review-requested');
  }
  if (view.value === 'team') {
    return !pr.sources.includes('authored');
  }
  return true;
}

function matchesRepo(pr: PrView): boolean {
  return matchesRepoSelection(repoSelection.value, pr.repository);
}

function matchesSearch(pr: PrView): boolean {
  const query = q.value.trim().toLowerCase();
  if (!query) {
    return true;
  }
  if (query.startsWith('reviewer:')) {
    const target = query.slice('reviewer:'.length).trim().replace(/^@/, '');
    if (!target) {
      return true;
    }
    return pr.review.pending.some((reviewer) => {
      const normalized = reviewer.toLowerCase().replace(/^@/, '');
      return normalized === target;
    });
  }
  return (
    pr.key.toLowerCase().includes(query) ||
    pr.title.toLowerCase().includes(query) ||
    pr.blockerSummary.toLowerCase().includes(query) ||
    pr.headRefName.toLowerCase().includes(query) ||
    pr.author.toLowerCase().includes(query) ||
    pr.labels.some((label) => label.name.toLowerCase().includes(query)) ||
    pr.review.pending.some((reviewer) => reviewer.toLowerCase().includes(query)) ||
    pr.ci.failing.some((check) => check.name.toLowerCase().includes(query))
  );
}

function onFilterByReviewer(login: string): void {
  const token = `reviewer:${login}`;
  q.value = q.value.trim().toLowerCase() === token.toLowerCase() ? '' : token;
  mobileSection.value = 'queue';
}

function onToggleRepo(repoName: string, allRepos: string[]): void {
  repoSelection.value = toggleRepoInSelection(repoSelection.value, repoName, allRepos);
}

function onToggleAllRepos(allRepos: string[]): void {
  repoSelection.value = toggleAllReposSelection(repoSelection.value, allRepos);
}

const ownershipFilteredPulls = computed<PrView[]>(() =>
  allPullRequests.value.filter(matchesOwnership),
);

const repoFilteredPulls = computed<PrView[]>(() =>
  ownershipFilteredPulls.value.filter(matchesRepo),
);

const reviewerLoad = computed(() => deriveReviewerLoad(repoFilteredPulls.value));

const filteredBasePulls = computed<PrView[]>(() => repoFilteredPulls.value.filter(matchesSearch));

const scopedPulls = computed<PrView[]>(() =>
  drafts.value
    ? filteredBasePulls.value
    : filteredBasePulls.value.filter((pr) => pr.bucket !== 'draft'),
);

const snoozedPullRequests = computed<PrView[]>(() => scopedPulls.value.filter(isPrSnoozed));

const snoozedNeedsMeCount = computed<number>(
  () => scopedPulls.value.filter((pr) => pr.bucket === 'needs-me' && isPrSnoozed(pr)).length,
);

const activeScopedPulls = computed<PrView[]>(() =>
  scopedPulls.value.filter((pr) => !isPrSnoozed(pr)),
);

function matchesQueueFilters(pr: PrView): boolean {
  if (!snoozed.value && isPrSnoozed(pr)) return false;
  if (staleOnly.value && pr.idleDays <= 3) return false;
  if (bucket.value === 'ready') return isPrReadyToMerge(pr);
  if (bucket.value === 'waiting') {
    return pr.bucket === 'waiting' && (view.value === 'team' || pr.sources.includes('authored'));
  }
  if (bucket.value === 'ci-failing') {
    return (drafts.value || pr.bucket !== 'draft') && pr.ci.state === 'failing';
  }
  return bucket.value ? pr.bucket === bucket.value : drafts.value || pr.bucket !== 'draft';
}

const queueCandidates = computed(() => filteredBasePulls.value.filter(matchesQueueFilters));
const externalCandidates = computed(() => {
  if (
    !activityMap.value ||
    repoSelection.value.mode !== 'subset' ||
    !queueCandidates.value.length
  ) {
    return [];
  }
  return ownershipFilteredPulls.value.filter(
    (pr) => !matchesRepo(pr) && matchesSearch(pr) && matchesQueueFilters(pr),
  );
});
const mapConnections = computed(() =>
  activityLinks(queueCandidates.value, dependenciesOnly.value, externalCandidates.value),
);
const linkedPulls = computed(() =>
  externalCandidates.value.filter((pr) => mapConnections.value.links.has(pr.key)),
);
const repoScopedPulls = computed(() => [...selectedRepoPulls.value, ...linkedPulls.value]);
const primaryQueuePulls = computed(() => {
  const selected = dependenciesOnly.value
    ? queueCandidates.value.filter((pr) => mapConnections.value.links.has(pr.key))
    : queueCandidates.value;
  return [...selected, ...linkedPulls.value];
});

const activityGroups = computed(() =>
  groupActivityPulls(primaryQueuePulls.value, repoSelection.value),
);
const navigationPulls = computed(() =>
  activityMap.value
    ? activityGroups.value.flatMap((group) => group.pulls)
    : primaryQueuePulls.value,
);

watch([selectedPrKey, repoScopedPulls], ([key]) => {
  if (!key) {
    if (inspector.value.status !== 'closed') {
      closeInspector();
    }
    return;
  }
  const pr = repoScopedPulls.value.find((candidate) => candidate.key === key);
  if (!pr) {
    if (inspector.value.key === key) {
      closeInspector();
    }
    return;
  }
  if (inspector.value.key === key) {
    return;
  }
  void openInspector(pr);
});

watch([bulkKeys, repoScopedPulls], ([keys]) => {
  const available = new Set(repoScopedPulls.value.map((pr) => pr.key));
  const wanted = keys.filter((key) => available.has(key));
  if (
    wanted.length === checkedKeys.value.size &&
    wanted.every((key) => checkedKeys.value.has(key))
  ) {
    return;
  }
  checkedKeys.value = new Set(wanted);
});

watch(repoScopedPulls, (nextPulls) => {
  if (checkedKeys.value.size === 0) {
    return;
  }
  const openSet = new Set(nextPulls.map((pr) => pr.key));
  const kept = new Set<string>();
  for (const key of checkedKeys.value) {
    if (openSet.has(key)) {
      kept.add(key);
    }
  }
  if (kept.size !== checkedKeys.value.size) {
    checkedKeys.value = kept;
  }
});

const selectedBulkPulls = computed<PrView[]>(() =>
  repoScopedPulls.value.filter((pr) => checkedKeys.value.has(pr.key)),
);

const hasBulkBar = computed<boolean>(
  () =>
    checkedKeys.value.size > 0 || bulkState.value.status !== 'idle' || bulkPreflight.value !== null,
);

watch(hasBulkBar, async (present) => {
  bulkBarResizeObserver?.disconnect();
  bulkBarResizeObserver = null;
  if (!present) {
    shellRef.value?.style.removeProperty('--bulk-bar-height');
    return;
  }
  await nextTick();
  const bar = bulkBarRef.value?.$el;
  if (!(bar instanceof HTMLElement)) {
    return;
  }
  const sync = () => {
    shellRef.value?.style.setProperty(
      '--bulk-bar-height',
      `${Math.round(bar.getBoundingClientRect().height)}px`,
    );
  };
  sync();
  if (typeof ResizeObserver === 'function') {
    bulkBarResizeObserver = new ResizeObserver(sync);
    bulkBarResizeObserver.observe(bar);
  }
});

function announceSelection(): void {
  const count = checkedKeys.value.size;
  announcement.value =
    count === 0
      ? 'Bulk selection cleared.'
      : `${count} pull request${count === 1 ? '' : 's'} selected.`;
}

function focusQueueStart(): void {
  void nextTick(() => {
    if (document.activeElement && document.activeElement !== document.body) {
      return;
    }
    const trigger = document.querySelector<HTMLButtonElement>(
      '.action-queue .pr-card-trigger, .activity-map [data-pr-key]',
    );
    if (trigger) {
      trigger.focus();
      return;
    }
    const queue = document.querySelector<HTMLElement>('.action-queue');
    if (queue) {
      queue.setAttribute('tabindex', '-1');
      queue.focus();
    }
  });
}

function onToggleCheck(pr: PrView, shiftKey: boolean): void {
  if (bulkState.value.status === 'done') {
    bulkState.value = IDLE_BULK_ACTION_STATE;
  }
  const next = new Set(checkedKeys.value);
  if (shiftKey && lastCheckedKey.value) {
    const list = navigationPulls.value;
    const fromIdx = list.findIndex((p) => p.key === lastCheckedKey.value);
    const toIdx = list.findIndex((p) => p.key === pr.key);
    if (fromIdx >= 0 && toIdx >= 0) {
      const [start, end] = fromIdx < toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
      for (let i = start; i <= end; i++) {
        next.add(list[i]!.key);
      }
      checkedKeys.value = next;
      lastCheckedKey.value = pr.key;
      announceSelection();
      return;
    }
  }
  if (next.has(pr.key)) {
    next.delete(pr.key);
  } else {
    next.add(pr.key);
  }
  checkedKeys.value = next;
  lastCheckedKey.value = pr.key;
  announceSelection();
}

function selectAllVisible(): void {
  if (bulkState.value.status === 'done') {
    bulkState.value = IDLE_BULK_ACTION_STATE;
  }
  checkedKeys.value = new Set(primaryQueuePulls.value.map((pr) => pr.key));
  announceSelection();
}

function clearBulkSelection(announce = true): void {
  const hadSelection = checkedKeys.value.size > 0;
  checkedKeys.value = new Set();
  lastCheckedKey.value = null;
  if (announce && hadSelection) {
    announceSelection();
    focusQueueStart();
  }
}

function cancelBulkAction(): void {
  bulkCancelled = true;
}

function dismissBulkAction(): void {
  bulkState.value = IDLE_BULK_ACTION_STATE;
}

function confirmBulkPreflight(): void {
  const preflight = bulkPreflight.value;
  if (!preflight || readOnly.value) {
    return;
  }
  bulkPreflight.value = null;
  if (preflight.kind === 'sync') {
    void runBulkSync(preflight.eligiblePulls);
  } else if (preflight.kind === 'rerun') {
    void runBulkRerun(preflight.eligiblePulls);
  } else {
    void runBulkDraft(preflight.eligiblePulls, preflight.targetDraft);
  }
}

function cancelBulkPreflight(): void {
  bulkPreflight.value = null;
}

function retryBulkFailures(): void {
  const run = lastBulkRun.value;
  if (
    !run ||
    readOnly.value ||
    bulkState.value.status !== 'done' ||
    bulkState.value.failed.length === 0
  ) {
    return;
  }
  const failedKeys = new Set(bulkState.value.failed.map((failure) => failure.key));
  const failedPulls = repoScopedPulls.value.filter((pr) => failedKeys.has(pr.key));
  if (failedPulls.length === 0) {
    return;
  }
  switch (run.kind) {
    case 'sync':
      void runBulkSync(failedPulls);
      break;
    case 'rerun':
      void runBulkRerun(failedPulls);
      break;
    case 'pin':
      void runBulkPin(failedPulls);
      break;
    case 'snooze':
      void runBulkSnooze(failedPulls);
      break;
    case 'draft':
      void runBulkDraft(failedPulls, run.targetDraft);
      break;
  }
}

function requestBulkSync(targets: PrView[]): void {
  if (readOnly.value) {
    return;
  }
  const eligible = targets.filter((pr) => pr.merge.state === 'behind');
  if (eligible.length === 0 || bulkState.value.status === 'running') {
    return;
  }
  if (eligible.length < targets.length) {
    bulkPreflight.value = {
      kind: 'sync',
      targetDraft: false,
      actionLabel: 'Sync behind',
      eligiblePulls: eligible,
      totalCount: targets.length,
      skippedNote: `${targets.length - eligible.length} already up to date`,
    };
    return;
  }
  void runBulkSync(targets);
}

async function runBulkSync(targets: PrView[]): Promise<void> {
  if (readOnly.value) {
    return;
  }
  const eligible = targets.filter((pr) => pr.merge.state === 'behind');
  if (eligible.length === 0 || bulkState.value.status === 'running') {
    return;
  }
  lastBulkRun.value = { kind: 'sync', targetDraft: false };
  bulkCancelled = false;
  await runBulkAction({
    actionLabel: 'Syncing branches',
    items: eligible,
    concurrency: 2,
    isCancelled: () => bulkCancelled,
    onUpdate: (st) => {
      bulkState.value = st;
    },
    execute: async (pr) => {
      await syncPullRequest(pr);
      const st = syncStates.value[pr.key];
      if (st?.status === 'error') {
        return { ok: false, error: st.error, fatal: /rate limit|401|unauthorized/i.test(st.error) };
      }
      return { ok: true };
    },
  });
  clearBulkSelection(false);
}

function requestBulkRerun(targets: PrView[]): void {
  if (readOnly.value) {
    return;
  }
  const eligible = targets.filter((pr) => pr.ci.state === 'failing');
  if (eligible.length === 0 || bulkState.value.status === 'running') {
    return;
  }
  if (eligible.length < targets.length) {
    bulkPreflight.value = {
      kind: 'rerun',
      targetDraft: false,
      actionLabel: 'Re-run CI',
      eligiblePulls: eligible,
      totalCount: targets.length,
      skippedNote: `${targets.length - eligible.length} already passing`,
    };
    return;
  }
  void runBulkRerun(targets);
}

async function runBulkRerun(targets: PrView[]): Promise<void> {
  if (readOnly.value) {
    return;
  }
  const eligible = targets.filter((pr) => pr.ci.state === 'failing');
  if (eligible.length === 0 || bulkState.value.status === 'running') {
    return;
  }
  lastBulkRun.value = { kind: 'rerun', targetDraft: false };
  bulkCancelled = false;
  await runBulkAction({
    actionLabel: 'Re-running CI',
    items: eligible,
    concurrency: 2,
    isCancelled: () => bulkCancelled,
    onUpdate: (st) => {
      bulkState.value = st;
    },
    execute: async (pr) => {
      const ok = await rerunPullChecks(pr);
      const st = rerunStates.value[pr.key];
      if (!ok) {
        const err = st?.status === 'error' ? st.error : 'Failed to re-run CI';
        return { ok: false, error: err, fatal: /rate limit|401|unauthorized/i.test(err) };
      }
      return { ok: true };
    },
  });
  clearBulkSelection(false);
}

async function runBulkPin(targets: PrView[]): Promise<void> {
  if (targets.length === 0 || bulkState.value.status === 'running') {
    return;
  }
  lastBulkRun.value = { kind: 'pin', targetDraft: false };
  bulkCancelled = false;
  await runBulkAction({
    actionLabel: 'Pinning PRs',
    items: targets,
    concurrency: 2,
    isCancelled: () => bulkCancelled,
    onUpdate: (st) => {
      bulkState.value = st;
    },
    execute: async (pr) => {
      const ok = await updatePullTriage(pr, 'pin');
      const st = triageStates.value[pr.key];
      return ok ? { ok: true } : { ok: false, error: st?.status === 'error' ? st.error : 'Failed' };
    },
  });
  clearBulkSelection(false);
}

async function runBulkSnooze(targets: PrView[]): Promise<void> {
  if (targets.length === 0 || bulkState.value.status === 'running') {
    return;
  }
  lastBulkRun.value = { kind: 'snooze', targetDraft: false };
  bulkCancelled = false;
  const finalState = await runBulkAction({
    actionLabel: 'Snoozing PRs',
    items: targets,
    concurrency: 2,
    isCancelled: () => bulkCancelled,
    onUpdate: (st) => {
      bulkState.value = st;
    },
    execute: async (pr) => {
      const condition: SnoozeCondition = pr.headRefOid
        ? { kind: 'until-push', headRefOid: pr.headRefOid }
        : { kind: 'until-time', untilIso: new Date(Date.now() + 2 * 60 * 60_000).toISOString() };
      const ok = await updatePullTriage(pr, 'snooze', condition);
      const st = triageStates.value[pr.key];
      return ok ? { ok: true } : { ok: false, error: st?.status === 'error' ? st.error : 'Failed' };
    },
  });
  clearBulkSelection(false);

  const succeededKeys = new Set(finalState.status === 'idle' ? [] : finalState.succeeded);
  const snoozedPulls = targets.filter((pr) => succeededKeys.has(pr.key));
  if (snoozedPulls.length > 0) {
    pushToast({
      message: `Snoozed ${snoozedPulls.length} PR${snoozedPulls.length === 1 ? '' : 's'}.`,
      durationMs: UNDO_TOAST_DURATION_MS,
      action: {
        label: 'Undo',
        run: () => {
          for (const pr of snoozedPulls) {
            void updatePullTriage(pr, 'unsnooze');
          }
        },
      },
    });
  }
}

function requestBulkDraft(targets: PrView[], targetDraft: boolean): void {
  if (readOnly.value) {
    return;
  }
  const eligible = targets.filter((pr) => pr.isDraft !== targetDraft);
  if (eligible.length === 0 || bulkState.value.status === 'running') {
    return;
  }
  if (eligible.length < targets.length) {
    bulkPreflight.value = {
      kind: 'draft',
      targetDraft,
      actionLabel: targetDraft ? 'Mark draft' : 'Mark ready',
      eligiblePulls: eligible,
      totalCount: targets.length,
      skippedNote: `${targets.length - eligible.length} ${targetDraft ? 'already draft' : 'already ready'}`,
    };
    return;
  }
  void runBulkDraft(targets, targetDraft);
}

async function runBulkDraft(targets: PrView[], targetDraft: boolean): Promise<void> {
  if (readOnly.value) {
    return;
  }
  const eligible = targets.filter((pr) => pr.isDraft !== targetDraft);
  if (eligible.length === 0 || bulkState.value.status === 'running') {
    return;
  }
  lastBulkRun.value = { kind: 'draft', targetDraft };
  bulkCancelled = false;
  await runBulkAction({
    actionLabel: targetDraft ? 'Marking as draft' : 'Marking ready for review',
    items: eligible,
    concurrency: 2,
    isCancelled: () => bulkCancelled,
    onUpdate: (st) => {
      bulkState.value = st;
    },
    execute: async (pr) => {
      await togglePullDraft(pr, targetDraft);
      const st = draftStates.value[pr.key];
      if (st?.status === 'error') {
        return { ok: false, error: st.error, fatal: /rate limit|401|unauthorized/i.test(st.error) };
      }
      return { ok: true };
    },
  });
  clearBulkSelection(false);
}

const readyPullRequests = computed<PrView[]>(() =>
  filteredBasePulls.value.filter(
    (pr) => isPrReadyToMerge(pr) && (snoozed.value || !isPrSnoozed(pr)),
  ),
);

const waitingPullRequests = computed<PrView[]>(() =>
  filteredBasePulls.value.filter(
    (pr) =>
      pr.bucket === 'waiting' &&
      pr.sources.includes('authored') &&
      (snoozed.value || !isPrSnoozed(pr)),
  ),
);

const waitingCiPullRequests = computed<PrView[]>(() =>
  waitingPullRequests.value.filter(isWaitingOnCi),
);

const waitingOtherPullRequests = computed<PrView[]>(() =>
  waitingPullRequests.value.filter((pr) => !isWaitingOnCi(pr)),
);

const draftPullRequests = computed<PrView[]>(() =>
  filteredBasePulls.value.filter((pr) => pr.bucket === 'draft'),
);

const showWaitingRail = computed<boolean>(() => bucket.value === '' && view.value !== 'team');

const hasActiveFilters = computed<boolean>(() => {
  return (
    view.value !== 'all' ||
    bucket.value !== '' ||
    q.value.trim() !== '' ||
    repoSelection.value.mode !== 'all' ||
    drafts.value ||
    snoozed.value ||
    staleOnly.value ||
    (activityMap.value ? dependenciesOnly.value : groupByMission.value)
  );
});

const loadingPulls = computed(
  () =>
    clientState.value === 'initializing' ||
    (clientState.value === 'refreshing' && !!snapshot.value?.partial),
);
const queueLoadError = computed<string | null>(() =>
  clientState.value === 'offline' && snapshot.value === null
    ? (offlineNotice.value?.message ?? 'The snapshot request failed.')
    : null,
);

const focusedOrSelectedPr = computed<PrView | null>(() => {
  if (!activeKey.value) {
    return null;
  }
  return repoScopedPulls.value.find((p) => p.key === activeKey.value) ?? null;
});

const paletteCommands = computed<PaletteCommand[]>(() => {
  const commands: PaletteCommand[] = [];
  const activePr = focusedOrSelectedPr.value;

  if (activePr) {
    const shortKey = `${activePr.repo}#${activePr.number}`;
    commands.push({
      id: `active:inspect:${activePr.key}`,
      category: 'Active PR',
      title: `Inspect ${shortKey}`,
      subtitle: activePr.title,
      keywords: activePr.key,
      shortcut: 'Enter',
      run: () => onSelectPr(activePr),
    });
    if (activePr.merge.state === 'behind') {
      commands.push({
        id: `active:sync:${activePr.key}`,
        category: 'Active PR',
        title: `Sync ${shortKey} with ${activePr.baseRefName}`,
        subtitle: activePr.title,
        keywords: activePr.key,
        disabled: readOnly.value,
        run: () => {
          void syncPullRequest(activePr);
        },
      });
    }
    commands.push({
      id: `active:agent-prompt:${activePr.key}`,
      category: 'Active PR',
      title: `Copy agent prompt for ${shortKey}`,
      subtitle: activePr.title,
      keywords: activePr.key,
      run: () => {
        void onCopyAgentPrompt(activePr);
      },
    });
    if (activePr.ci.state === 'failing') {
      commands.push({
        id: `active:rerun:${activePr.key}`,
        category: 'Active PR',
        title: `Re-run CI on ${shortKey}`,
        subtitle: activePr.title,
        keywords: activePr.key,
        disabled: readOnly.value,
        run: () => {
          void rerunPullChecks(activePr);
        },
      });
    }
    if (!activePr.isDraft) {
      commands.push({
        id: `active:merge:${activePr.key}`,
        category: 'Active PR',
        title: `Squash and merge ${shortKey}`,
        subtitle: 'Opens confirmation dialog',
        keywords: activePr.key,
        disabled: readOnly.value,
        run: () => openMergeConfirm(activePr, 'squash'),
      });
    }
    commands.push({
      id: `active:draft:${activePr.key}`,
      category: 'Active PR',
      title: activePr.isDraft
        ? `Mark ${shortKey} ready for review`
        : `Convert ${shortKey} to draft`,
      keywords: activePr.key,
      disabled: readOnly.value,
      run: () => {
        void onToggleDraft(activePr, !activePr.isDraft);
      },
    });
    commands.push({
      id: `active:pin:${activePr.key}`,
      category: 'Active PR',
      title: isPrPinned(activePr) ? `Unpin ${shortKey}` : `Pin ${shortKey} to top`,
      keywords: activePr.key,
      shortcut: 'p',
      run: () => onTogglePin(activePr),
    });
    commands.push({
      id: `active:snooze:${activePr.key}`,
      category: 'Active PR',
      title: isPrSnoozed(activePr) ? `Unsnooze ${shortKey}` : `Snooze ${shortKey} until next push`,
      keywords: activePr.key,
      shortcut: 'z',
      run: () => {
        if (isPrSnoozed(activePr)) {
          onUnsnoozePr(activePr);
        } else {
          const cond: SnoozeCondition = activePr.headRefOid
            ? { kind: 'until-push', headRefOid: activePr.headRefOid }
            : {
                kind: 'until-time',
                untilIso: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
              };
          onSnoozePr(activePr, cond);
        }
      },
    });
    commands.push({
      id: `active:open:${activePr.key}`,
      category: 'Active PR',
      title: `Open ${shortKey} on GitHub`,
      keywords: activePr.key,
      shortcut: 'o',
      run: () => {
        window.open(activePr.url, '_blank', 'noopener,noreferrer');
      },
    });
  }

  for (const preset of BUILT_IN_PRESETS) {
    commands.push({
      id: `preset:${preset.id}`,
      category: 'Presets',
      title: preset.name,
      subtitle: preset.description,
      run: () => onApplyPreset(preset.filters),
    });
  }
  for (const preset of savedPresets.value) {
    commands.push({
      id: `preset:saved:${preset.id}`,
      category: 'Presets',
      title: preset.name,
      subtitle: 'Saved view',
      run: () => onApplyPreset(preset.filters),
    });
  }

  const visibleBehind = primaryQueuePulls.value.filter((pr) => pr.merge.state === 'behind');
  const visibleFailing = primaryQueuePulls.value.filter((pr) => pr.ci.state === 'failing');
  if (primaryQueuePulls.value.length > 0) {
    commands.push({
      id: 'bulk:select-all',
      category: 'Bulk Actions',
      title: `Select all visible PRs (${primaryQueuePulls.value.length})`,
      run: selectAllVisible,
    });
  }
  if (visibleBehind.length > 0) {
    commands.push({
      id: 'bulk:sync-visible',
      category: 'Bulk Actions',
      title: `Sync all behind PRs in view (${visibleBehind.length})`,
      disabled: readOnly.value,
      run: () => {
        void runBulkSync(visibleBehind);
      },
    });
  }
  if (visibleFailing.length > 0) {
    commands.push({
      id: 'bulk:rerun-visible',
      category: 'Bulk Actions',
      title: `Re-run all failing CI in view (${visibleFailing.length})`,
      disabled: readOnly.value,
      run: () => {
        void runBulkRerun(visibleFailing);
      },
    });
  }
  if (checkedKeys.value.size > 0) {
    commands.push({
      id: 'bulk:clear-selection',
      category: 'Bulk Actions',
      title: `Clear selection (${checkedKeys.value.size})`,
      run: clearBulkSelection,
    });
  }

  commands.push(
    {
      id: 'app:refresh',
      category: 'App',
      title: 'Force refresh from GitHub',
      shortcut: 'r',
      run: () => {
        void fetchSnapshot(true);
      },
    },
    {
      id: 'app:history',
      category: 'App',
      title: 'Open 7-day history',
      run: () => {
        openHistory();
      },
    },
    {
      id: 'app:theme',
      category: 'App',
      title: resolvedTheme.value === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
      run: toggleTheme,
    },
    {
      id: 'app:drafts',
      category: 'App',
      title: drafts.value ? 'Hide draft PRs' : 'Include draft PRs',
      run: () => {
        drafts.value = !drafts.value;
      },
    },
    {
      id: 'app:snoozed',
      category: 'App',
      title: snoozed.value ? 'Hide snoozed PRs' : 'Show snoozed PRs',
      run: () => {
        snoozed.value = !snoozed.value;
      },
    },
    {
      id: 'app:activity-map',
      category: 'App',
      title: activityMap.value ? 'Return to queue' : 'Show activity map',
      run: () => {
        activityMap.value = !activityMap.value;
      },
    },
    {
      id: 'app:missions',
      category: 'App',
      title: groupByMission.value ? 'Ungroup missions (flat queue)' : 'Group queue by mission',
      run: () => {
        activityMap.value = false;
        groupByMission.value = !groupByMission.value;
      },
    },
    {
      id: 'app:ship-radar',
      category: 'App',
      title: 'Open release status',
      subtitle: 'View merged PRs not yet shipped in a release or tag',
      run: openShipRadar,
    },
    ...(notificationMode.value !== 'unsupported' && notificationMode.value !== 'denied'
      ? [
          {
            id: 'app:notifications',
            category: 'App' as const,
            title:
              notificationMode.value === 'on'
                ? 'Disable desktop notifications'
                : 'Enable desktop notifications',
            run: () => {
              void toggleNotifications();
            },
          },
        ]
      : []),
    {
      id: 'app:reset-filters',
      category: 'App',
      title: 'Reset all filters',
      run: resetFilters,
    },
  );

  for (const pr of repoScopedPulls.value) {
    commands.push({
      id: `pr:${pr.key}`,
      category: 'Pull Requests',
      title: `${pr.repo}#${pr.number} · ${pr.title}`,
      subtitle: `${pr.owner} · @${pr.author} · ${pr.blockerSummary}`,
      keywords: `${pr.key} ${pr.headRefName} ${pr.labels.map((l) => l.name).join(' ')}`,
      run: () => onSelectPr(pr),
    });
  }

  return commands;
});

const activeKey = computed<string | null>(() => inspector.value.key ?? cursorKey.value);

const selectedPr = computed<PrView | null>(() => {
  if (!inspector.value.key) {
    return null;
  }
  return repoScopedPulls.value.find((p) => p.key === inspector.value.key) ?? null;
});

function onSelectBucket(next: BucketFilter): void {
  bucket.value = next;
  mobileSection.value = 'queue';
}

function onSelectPr(pr: PrView): void {
  cursorKey.value = pr.key;
  if (!isDesktop.value && inspector.value.key === pr.key) {
    closeInspector();
    return;
  }
  void openInspector(pr);
}

function onSelectPrByKey(prKey: string): void {
  const found = repoScopedPulls.value.find((p) => p.key === prKey);
  if (found) {
    onSelectPr(found);
  }
}

function focusPull(key: string, center = false): void {
  cursorKey.value = key;
  const trigger = document.querySelector<HTMLButtonElement>(`[data-pr-key="${CSS.escape(key)}"]`);
  trigger?.focus({ preventScroll: center });
  if (center) trigger?.scrollIntoView({ block: 'center' });
}

function isShortcutContext(): boolean {
  const active = document.activeElement;
  if (!active || active === document.body || !(active instanceof HTMLElement)) {
    return true;
  }
  if (
    active.dataset.prKey ||
    active.dataset.activityKey ||
    active.matches('.map-toggle, .dependencies-toggle')
  ) {
    return true;
  }
  return Boolean(active.closest('.action-queue'));
}

function focusedOrVisibleKey(): string | null {
  const focused =
    document.activeElement instanceof HTMLElement
      ? (document.activeElement.dataset.prKey ?? document.activeElement.dataset.activityKey)
      : undefined;
  if (focused) {
    return focused;
  }
  if (cursorKey.value && primaryQueuePulls.value.some((pr) => pr.key === cursorKey.value)) {
    return cursorKey.value;
  }
  return null;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

const PROTECTED_INSPECTOR_SELECTOR =
  '.inspector-dialog, .activity-map .row, .activity-map .snooze-picker, .pr-card, .ready-item, .waiting-item, .recent-changes-strip, .reviewer-load-panel, .filter-bar, .kpi-strip, .ship-radar-dialog, .merge-confirm-dialog, .mermaid-fullscreen-dialog, .command-palette-dialog, .card-actions-popover, .header-settings-popover, .shortcuts-popover, .merge-menu-popover, .label-picker-popover, .snooze-picker-popover, .reviewer-picker-popover, .preset-picker-popover, .bulk-action-bar, .refresh-btn, .read-only-btn, .toast-stack';
let lastPointerDownProtected = false;

function isProtectedInspectorTarget(target: EventTarget | null): boolean {
  const element =
    target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  return Boolean(element?.closest(PROTECTED_INSPECTOR_SELECTOR));
}

function onGlobalPointerdown(event: PointerEvent): void {
  lastPointerDownProtected = isProtectedInspectorTarget(event.target);
}

function onGlobalClick(event: MouseEvent): void {
  const startedInProtected = lastPointerDownProtected;
  lastPointerDownProtected = false;
  if (
    !isDesktop.value ||
    inspector.value.status === 'closed' ||
    paletteOpen.value ||
    shipRadarOpen.value ||
    mergeConfirm.value.status === 'open' ||
    mermaidFullscreen.value.status === 'open' ||
    startedInProtected
  ) {
    return;
  }
  if (!isProtectedInspectorTarget(event.target)) {
    closeInspector();
  }
}

function hasOpenPopover(): boolean {
  try {
    if (document.querySelector('[popover]:popover-open')) {
      return true;
    }
  } catch {
    // Selector unsupported in older/test DOM engines
  }
  return Boolean(document.querySelector('[popover].fallback-open'));
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    event.key.toLowerCase() === 'k' &&
    !shipRadarOpen.value &&
    mergeConfirm.value.status !== 'open' &&
    mermaidFullscreen.value.status !== 'open'
  ) {
    event.preventDefault();
    paletteOpen.value = !paletteOpen.value;
    return;
  }

  if (
    paletteOpen.value ||
    shipRadarOpen.value ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    mergeConfirm.value.status === 'open' ||
    mermaidFullscreen.value.status === 'open'
  ) {
    return;
  }

  if (event.key === 'Escape') {
    if (hasOpenPopover()) {
      return;
    }
    if (inspector.value.status !== 'closed') {
      closeInspector();
      return;
    }
    if (checkedKeys.value.size > 0) {
      clearBulkSelection();
      return;
    }
    if (event.target instanceof HTMLInputElement && event.target.id === 'pr-search') {
      if (q.value !== '') {
        q.value = '';
      } else {
        event.target.blur();
      }
      return;
    }
    return;
  }

  if (isEditableElement(event.target)) {
    return;
  }

  if (event.key === '?') {
    event.preventDefault();
    if (shortcutsOpen.value) {
      closeShortcuts(false);
    } else {
      openShortcuts();
    }
    return;
  }

  if (event.key === '/') {
    event.preventDefault();
    filterBarRef.value?.focusSearch({ suppressSlash: true });
    return;
  }

  if (event.key === 'Enter') {
    if (!isShortcutContext()) {
      return;
    }
    if (
      event.target instanceof HTMLElement &&
      event.target.closest('button, a, input, textarea, select, [contenteditable="true"]')
    ) {
      return;
    }
    const key = focusedOrVisibleKey();
    const targetPr = key ? repoScopedPulls.value.find((pr) => pr.key === key) : null;
    if (targetPr) {
      event.preventDefault();
      onSelectPr(targetPr);
    }
    return;
  }

  if (event.key === 'r') {
    event.preventDefault();
    void fetchSnapshot(true);
    return;
  }

  if (!isShortcutContext()) {
    return;
  }

  const queue = navigationPulls.value;
  if (event.key === 'j' || event.key === 'k') {
    if (queue.length === 0) {
      return;
    }
    event.preventDefault();
    const focusedKey =
      document.activeElement instanceof HTMLElement
        ? (document.activeElement.dataset.prKey ?? document.activeElement.dataset.activityKey)
        : undefined;
    const currentKey = focusedKey ?? cursorKey.value;
    const currentIdx = currentKey ? queue.findIndex((p) => p.key === currentKey) : -1;
    const nextIdx =
      event.key === 'j'
        ? currentIdx < 0
          ? 0
          : Math.min(queue.length - 1, currentIdx + 1)
        : currentIdx <= 0
          ? 0
          : currentIdx - 1;
    focusPull(queue[nextIdx]!.key);
    return;
  }

  if (event.key === 'o') {
    const key = focusedOrVisibleKey();
    const targetPr = key ? repoScopedPulls.value.find((p) => p.key === key) : null;
    if (targetPr) {
      event.preventDefault();
      window.open(targetPr.url, '_blank', 'noopener,noreferrer');
    }
    return;
  }

  if (event.key === 'p' || event.key === 'z' || event.key === 'x') {
    const key = focusedOrVisibleKey();
    const targetPr = key ? repoScopedPulls.value.find((p) => p.key === key) : null;
    if (!targetPr) {
      return;
    }
    event.preventDefault();
    if (event.key === 'x') {
      onToggleCheck(targetPr, event.shiftKey);
      return;
    }
    if (event.key === 'p') {
      onTogglePin(targetPr);
      return;
    }
    if (isPrSnoozed(targetPr)) {
      onUnsnoozePr(targetPr);
      return;
    }
    const trigger = document.querySelector<HTMLButtonElement>(
      `[data-snooze-trigger="${CSS.escape(targetPr.key)}"]`,
    );
    trigger?.click();
  }
}

let desktopQuery: MediaQueryList | null = null;
let headerResizeObserver: ResizeObserver | null = null;
let bulkBarResizeObserver: ResizeObserver | null = null;

function updateViewportMode(): void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }
  isDesktop.value = window.matchMedia('(min-width: 1024px)').matches;
}

function syncHeaderHeight(): void {
  const header = shellRef.value?.querySelector<HTMLElement>('.app-header');
  if (!header || !shellRef.value) {
    return;
  }
  document.documentElement.style.setProperty(
    '--app-header-height',
    `${Math.round(header.getBoundingClientRect().height)}px`,
  );
}

onMounted(() => {
  updateViewportMode();
  if (typeof window.matchMedia === 'function') {
    desktopQuery = window.matchMedia('(min-width: 1024px)');
    desktopQuery.addEventListener('change', updateViewportMode);
  }
  syncHeaderHeight();
  const header = shellRef.value?.querySelector<HTMLElement>('.app-header');
  if (header && typeof ResizeObserver === 'function') {
    headerResizeObserver = new ResizeObserver(syncHeaderHeight);
    headerResizeObserver.observe(header);
  }
  window.addEventListener('keydown', onGlobalKeydown);
  document.addEventListener('pointerdown', onGlobalPointerdown, { capture: true });
  document.addEventListener('click', onGlobalClick, { capture: true });
});

onUnmounted(() => {
  headerResizeObserver?.disconnect();
  bulkBarResizeObserver?.disconnect();
  detachShortcutsListeners();
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onGlobalKeydown);
  }
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', onGlobalPointerdown, { capture: true });
    document.removeEventListener('click', onGlobalClick, { capture: true });
  }
  if (desktopQuery) {
    desktopQuery.removeEventListener('change', updateViewportMode);
  }
});
</script>

<style scoped>
.dashboard-shell {
  block-size: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: clip;
}

.dashboard-shell > :deep(header),
.app-footer {
  flex: 0 0 auto;
}

.workspace-body {
  position: relative;
  flex: 1 1 auto;
  min-block-size: 0;
  inline-size: 100%;
  display: flex;
  overflow: clip;
}

.dashboard-main {
  container: dashboard-main / inline-size;
  flex: 1 1 auto;
  min-inline-size: 0;
  min-block-size: 0;
  inline-size: 100%;
  padding: 0.75rem 1.25rem 0;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  overflow: clip;
}

.dashboard-banners {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.dashboard-banners:not(:has(> *)) {
  display: none;
}

.mobile-section-switcher {
  display: none;
  flex: 0 0 auto;
  border-radius: 0.45rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  overflow: hidden;
}

.mobile-section-btn {
  flex: 1 1 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-block-size: max(2.2rem, var(--target-size, 2rem));
  padding: 0.3rem 0.45rem;
  border: 0;
  border-right: 1px solid var(--border-subtle);
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.78rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.mobile-section-btn:last-child {
  border-right: 0;
}

.mobile-section-btn.active {
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.mobile-section-count {
  padding: 0.04rem 0.34rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  background-color: var(--bg-surface-muted);
  color: var(--ink-secondary);
}

.mobile-section-btn.active .mobile-section-count {
  background-color: color-mix(in srgb, var(--accent-blue) 18%, transparent);
  color: var(--accent-blue);
}

.mobile-section-count.ready {
  background-color: var(--accent-emerald-bg);
  color: var(--accent-emerald);
}

.dashboard-grid {
  flex: 1 1 auto;
  min-block-size: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(18rem, 1fr);
  grid-template-rows: minmax(0, 1fr);
  align-items: stretch;
  gap: 1rem;
  overflow: clip;
}

.dashboard-grid.single-column {
  grid-template-columns: minmax(0, 1fr);
}

.dashboard-grid.single-column > :deep(.action-queue) {
  max-inline-size: 68rem;
}

@container dashboard-main (min-width: 82rem) {
  .dashboard-grid:not(.single-column) {
    grid-template-columns: minmax(0, 1fr) minmax(20rem, 32rem);
  }
}

.context-rail {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
  min-inline-size: 0;
  min-block-size: 0;
  padding-block-end: 0.75rem;
  padding-inline-end: 0.25rem;
}

.compact-kpis {
  flex: 0 0 auto;
}

.inspector-placeholder {
  display: none;
}

@media (min-width: 1600px) {
  .inspector-placeholder {
    flex: 0 0 clamp(30rem, 36vw, 56rem);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem;
    border-inline-start: 1px solid var(--border-subtle);
    background-color: color-mix(in srgb, var(--bg-surface) 45%, var(--bg-canvas));
  }

  .inspector-placeholder-inner {
    max-inline-size: 22rem;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
  }

  .inspector-placeholder-title {
    margin: 0;
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--ink-secondary);
  }

  .inspector-placeholder-hint {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--ink-muted);
  }

  .inspector-placeholder-keys {
    margin: 0.25rem 0 0;
    font-size: 0.74rem;
    color: var(--ink-muted);
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
  }

  .inspector-placeholder-keys kbd {
    padding: 0.06rem 0.32rem;
    border-radius: 0.25rem;
    border: 1px solid var(--border-subtle);
    background-color: var(--bg-surface-muted);
    color: var(--ink-secondary);
    font-family: var(--font-mono);
    font-size: 0.68rem;
  }
}

.app-footer {
  border-top: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  padding: 0.35rem 1.25rem;
}

.app-footer-inner {
  inline-size: 100%;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  font-size: 0.75rem;
  color: var(--ink-muted);
}

.footer-shortcuts-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}

.shortcuts-trigger-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-block-size: 1.6rem;
  padding: 0.1rem 0.45rem;
  border-radius: 0.3rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-secondary);
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
}

.shortcuts-trigger-btn:hover,
.shortcuts-trigger-btn.active {
  border-color: var(--border-strong);
  background-color: var(--bg-surface-hover);
  color: var(--ink-primary);
}

.footer-quick-hint {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.app-footer kbd {
  padding: 0.04rem 0.3rem;
  border-radius: 0.25rem;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.68rem;
}

.shortcuts-popover {
  margin: 0;
  padding: 0;
  inline-size: min(19rem, calc(100vw - 1rem));
  border-radius: 0.5rem;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.32);
  z-index: 60;
}

@supports (position-area: block-start) {
  .shortcuts-popover {
    position-area: block-start span-inline-end;
    position-try-fallbacks:
      flip-block,
      flip-inline,
      flip-block flip-inline;
    inset: auto;
    margin-block: 0.35rem;
  }
}

@supports not (position-area: block-start) {
  .shortcuts-popover {
    position: fixed;
    inset: auto;
  }
}

.shortcuts-popover:not(:popover-open):not(.fallback-open) {
  display: none;
}

.shortcuts-popover.fallback-open {
  display: block;
}

.shortcuts-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.5rem 0.65rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-surface-muted);
}

.shortcuts-title {
  font-size: 0.75rem;
  font-weight: 700;
}

.shortcuts-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 1.5rem;
  block-size: 1.5rem;
  border: 0;
  border-radius: 0.25rem;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
}

.shortcuts-close-btn:hover {
  background-color: var(--bg-surface-hover);
  color: var(--ink-primary);
}

.shortcuts-grid {
  margin: 0;
  padding: 0.5rem 0.7rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.shortcuts-grid > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.shortcuts-grid dt {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
}

.shortcuts-grid dd {
  margin: 0;
  font-size: 0.76rem;
  color: var(--ink-secondary);
}

.footer-summary {
  margin-inline-start: auto;
  color: var(--ink-secondary);
  font-size: 0.75rem;
  white-space: nowrap;
}

@media (max-width: 1023px) {
  .dashboard-shell {
    block-size: auto;
    min-block-size: 100dvh;
    overflow: visible;
  }

  .workspace-body {
    overflow: visible;
  }

  .dashboard-main {
    overflow: visible;
    padding: 0.75rem max(0.875rem, env(safe-area-inset-right, 0px))
      max(1.25rem, env(safe-area-inset-bottom, 0px)) max(0.875rem, env(safe-area-inset-left, 0px));
    scroll-padding-bottom: max(1.25rem, env(safe-area-inset-bottom, 0px));
  }

  .mobile-section-switcher {
    display: flex;
    position: sticky;
    top: var(--app-header-height, 7.5rem);
    z-index: 30;
  }

  .dashboard-grid {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    overflow: visible;
    padding-block-end: 0;
  }

  .dashboard-grid[data-mobile-section='queue'] > .context-rail {
    display: none;
  }

  .dashboard-grid[data-mobile-section='ready-waiting'] > :deep(.action-queue),
  .dashboard-grid[data-mobile-section='ready-waiting'] :deep(.rail-reviewers) {
    display: none;
  }

  .dashboard-grid[data-mobile-section='reviewers'] > :deep(.action-queue),
  .dashboard-grid[data-mobile-section='reviewers'] :deep(.rail-ready-waiting) {
    display: none;
  }

  .context-rail {
    overflow: visible;
    scrollbar-gutter: auto;
    padding-block-end: 0;
    padding-inline-end: 0;
  }

  .app-footer {
    display: none;
  }

  .dashboard-shell.has-bulk-bar .dashboard-main {
    padding-block-end: calc(var(--bulk-bar-height, 12rem) + 1rem);
  }

  .dashboard-shell.compact-inspector-open :deep(.bulk-action-bar) {
    display: none;
  }

  .dashboard-shell.has-bulk-bar :deep(.toast-stack) {
    inset-block-end: calc(var(--bulk-bar-height, 12rem) + 1.25rem);
  }
}

@media (max-width: 639px) {
  .compact-kpis :deep(.kpi-strip.is-header) {
    display: flex;
    gap: 0.4rem;
    overflow-x: auto;
    overscroll-behavior-inline: contain;
    scroll-snap-type: inline proximity;
    scrollbar-width: none;
    padding-block: 0.05rem;
  }

  .compact-kpis :deep(.kpi-strip.is-header::-webkit-scrollbar) {
    display: none;
  }

  .compact-kpis :deep(.kpi-strip.is-header .kpi-tile) {
    flex: 0 0 auto;
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    gap: 0.4rem;
    min-block-size: max(2.75rem, var(--target-size, 2.75rem));
    min-inline-size: max-content;
    padding: 0.35rem 0.65rem;
    scroll-snap-align: start;
  }

  .compact-kpis :deep(.kpi-strip.is-header .kpi-label) {
    font-size: 0.7rem;
    white-space: nowrap;
  }

  .compact-kpis :deep(.kpi-strip.is-header .kpi-main) {
    width: auto;
  }

  .compact-kpis :deep(.kpi-strip.is-header .kpi-health-col) {
    flex-direction: row;
    align-items: baseline;
  }

  .compact-kpis :deep(.kpi-strip.is-header .kpi-sub),
  .compact-kpis :deep(.kpi-strip.is-header .ci-bar) {
    display: none;
  }
}

@media (max-width: 599px) {
  .compact-kpis :deep(.kpi-strip.is-header) {
    mask-image: linear-gradient(to right, black calc(100% - 1.5rem), transparent);
  }
}

@media (max-width: 359px) {
  .mobile-section-btn {
    padding-inline: 0.35rem;
    gap: 0.25rem;
  }

  .mobile-section-count {
    padding-inline: 0.28rem;
  }
}

@media (pointer: coarse) {
  .footer-shortcuts-wrap {
    display: none;
  }
}
</style>
