import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardApp from '@/components/DashboardApp.vue';
import { preloadPrHtmlSanitizer } from '@/utils/pr-html';
import {
  IDLE_PR_DRAFT_STATE,
  IDLE_PR_LABELS_STATE,
  IDLE_PR_MERGE_STATE,
  IDLE_PR_RERUN_STATE,
  IDLE_PR_REVIEW_SUBMIT_STATE,
  IDLE_PR_SYNC_STATE,
  IDLE_PR_TRIAGE_STATE,
  transitionPrDraftState,
  transitionPrLabelsState,
  transitionPrMergeState,
  transitionPrRerunState,
  transitionPrReviewSubmitState,
  transitionPrSyncState,
  transitionPrTriageState,
} from '@/composables/use-dashboard-state';
import {
  ALL_REPOS_SELECTION,
  NO_REPOS_SELECTION,
  parseFiltersFromSearch,
  serializeFiltersToSearch,
  toggleAllReposSelection,
  toggleRepoInSelection,
} from '@/composables/use-url-state';
import { mountWithDeps } from '@/test/mount-with-deps';
import type { PrDetailResponse, PrView, SnapshotResponse } from '@/types/pr';

function makePrView(overrides: Partial<PrView> = {}): PrView {
  return {
    key: 'acme/core-api#101',
    owner: 'acme',
    repo: 'core-api',
    repository: 'acme/core-api',
    number: 101,
    title: 'fix: stabilize retry loop',
    url: 'https://github.com/acme/core-api/pull/101',
    author: 'vampaz',
    baseRefName: 'main',
    headRefName: 'fix/retry-loop',
    headRefOid: 'oid-101',
    isDraft: false,
    labels: [],
    sources: ['authored'],
    bucket: 'needs-me',
    myAction: 'fix-ci',
    blockers: ['ci-failing'],
    ci: {
      state: 'failing',
      passing: 2,
      failing: [{ name: 'unit-tests', url: 'https://github.com/acme/core-api/actions/1' }],
      pending: 0,
      hiddenCount: 0,
    },
    review: {
      decision: 'required',
      approvals: [],
      changesRequested: [],
      pending: ['ana'],
    },
    merge: {
      state: 'clean',
      source: 'fresh',
      checkedAt: '2026-11-24T12:00:00.000Z',
    },
    autoMerge: false,
    autoMergeMethod: null,
    mergeQueue: null,
    size: { additions: 120, deletions: 40, files: 4 },
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-24T11:00:00.000Z',
    lastCommittedAt: '2026-11-24T10:00:00.000Z',
    ageDays: 4,
    idleDays: 0,
    blockerSummary: 'CI 1 failing · waiting on @ana',
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<SnapshotResponse> = {}): SnapshotResponse {
  const prs = [
    makePrView(),
    makePrView({
      key: 'acme/web-app#202',
      owner: 'acme',
      repo: 'web-app',
      repository: 'acme/web-app',
      number: 202,
      title: 'feat: dark theme tokens',
      url: 'https://github.com/acme/web-app/pull/202',
      bucket: 'ready',
      myAction: 'merge',
      blockers: [],
      ci: { state: 'passing', passing: 3, failing: [], pending: 0, hiddenCount: 0 },
      review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
      blockerSummary: 'CI passing ✓ · mergeable · Approved ✓',
    }),
    makePrView({
      key: 'acme/worker#303',
      owner: 'acme',
      repo: 'worker',
      repository: 'acme/worker',
      number: 303,
      title: 'chore: queue worker tuneup',
      url: 'https://github.com/acme/worker/pull/303',
      bucket: 'waiting',
      myAction: 'ping',
      blockers: ['review-required'],
      ci: { state: 'passing', passing: 1, failing: [], pending: 0, hiddenCount: 0 },
      idleDays: 5,
      blockerSummary: 'CI passing ✓ · waiting on @leo · 5d since update',
    }),
    makePrView({
      key: 'acme/docs#404',
      owner: 'acme',
      repo: 'docs',
      repository: 'acme/docs',
      number: 404,
      title: 'wip: architecture diagram',
      url: 'https://github.com/acme/docs/pull/404',
      isDraft: true,
      bucket: 'draft',
      myAction: 'none',
      blockers: ['draft'],
      ci: { state: 'none', passing: 0, failing: [], pending: 0, hiddenCount: 0 },
      blockerSummary: 'Draft · No CI checks · no review requested',
    }),
  ];

  return {
    fetchedAt: new Date().toISOString(),
    viewer: { login: 'vampaz' },
    state: 'ready',
    counts: { needsMe: 1, ready: 1, waiting: 1, draft: 1 },
    pullRequests: prs,
    rateLimit: {
      graphql: { remaining: 4950, limit: 5000, resetAt: '2026-11-24T13:00:00.000Z' },
      core: null,
    },
    warnings: [],
    ...overrides,
  };
}

function makeDetail(): PrDetailResponse {
  return {
    key: 'acme/core-api#101',
    owner: 'acme',
    repo: 'core-api',
    number: 101,
    title: 'fix: stabilize retry loop',
    url: 'https://github.com/acme/core-api/pull/101',
    baseRefName: 'main',
    headRefName: 'fix/retry-loop',
    isDraft: false,
    bodyExcerpt: 'Stabilizes backoff jitter on transient 502 responses.',
    bodyHtml: '<p>Stabilizes backoff jitter on transient 502 responses.</p>',
    checksTotalCount: 1,
    checks: [
      {
        name: 'unit-tests',
        kind: 'CheckRun',
        status: 'COMPLETED',
        conclusion: 'FAILURE',
        bucket: 'failing',
        url: 'https://github.com/acme/core-api/actions/1',
        description: null,
        startedAt: null,
        completedAt: null,
      },
    ],
    reviewers: [
      { login: 'ana', kind: 'user', state: 'PENDING', submittedAt: null, asCodeOwner: true },
    ],
    timeline: [
      {
        id: 'tl-1',
        kind: 'commit',
        actor: 'vampaz',
        createdAt: '2026-11-24T10:00:00.000Z',
        summary: 'abc1234: fix jitter clamp',
      },
    ],
    fetchedAt: '2026-11-24T12:00:00.000Z',
  };
}

describe('DashboardApp', () => {
  beforeAll(async () => {
    await preloadPrHtmlSanitizer();
  });

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    // Write-path tests run with read-only off; the read-only test clears the key itself.
    window.sessionStorage.setItem('ghcc:read-only', '0');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn<typeof window.matchMedia>().mockImplementation((query: string) => ({
        matches: query.includes('min-width: 1024px'),
        media: query,
        onchange: null,
        addListener: vi.fn<() => void>(),
        removeListener: vi.fn<() => void>(),
        addEventListener: vi.fn<() => void>(),
        removeEventListener: vi.fn<() => void>(),
        dispatchEvent: vi.fn<() => boolean>(() => false),
      })),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('orders Activity Map rows by last update without reordering the Action Queue', async () => {
    const pulls = [
      makePrView({ updatedAt: '2026-11-20T12:00:00Z' }),
      makePrView({ key: 'acme/core-api#102', number: 102, updatedAt: '2026-11-24T08:00:00Z' }),
      makePrView({ key: 'acme/core-api#103', number: 103, updatedAt: '2026-11-24T09:00:00Z' }),
    ];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        Response.json(
          input === '/api/presets' ? { presets: [] } : makeSnapshot({ pullRequests: pulls }),
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    const toggle = wrapper.get('[aria-label="Activity map"]');
    await toggle.trigger('click');
    expect(
      wrapper.findAll('.activity-map [data-pr-key]').map((row) => row.attributes('data-pr-key')),
    ).toEqual(['acme/core-api#103', 'acme/core-api#102', 'acme/core-api#101']);
    await toggle.trigger('click');
    expect(
      wrapper.findAll('.action-queue [data-pr-key]').map((row) => row.attributes('data-pr-key')),
    ).toEqual(['acme/core-api#101', 'acme/core-api#102', 'acme/core-api#103']);
    wrapper.unmount();
  });

  it('renders KPI counts, keeps drafts collapsed by default, and filters via KPI tiles + repo breakdown', async () => {
    const snap = makeSnapshot();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"snap-1"' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    // Drafts excluded by default; single Include drafts checkbox (no right-rail Drafts panel)
    expect(wrapper.find('#drafts-list').exists()).toBe(false);
    expect(wrapper.find('#include-drafts').exists()).toBe(true);
    expect((wrapper.find('#include-drafts').element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.find('#repo-filter').exists()).toBe(false);
    // Primary action queue shows all active PRs (needs-me + ready + waiting = 3 cards)
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(3);
    expect(wrapper.find('svg.carbon-icon use[href="/icons.svg#carbon-terminal"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('svg.carbon-icon use[href="/icons.svg#carbon-launch"]').exists()).toBe(
      true,
    );
    expect(
      wrapper.find('svg.carbon-icon use[href="/icons.svg#carbon-warning-filled"]').exists(),
    ).toBe(true);
    expect(wrapper.text()).toContain('vampaz');
    // Ship Radar lives in the top header rather than the filter bar
    expect(wrapper.find('.app-header .ship-radar-btn').exists()).toBe(true);
    expect(wrapper.find('.filter-bar .ship-radar-btn').exists()).toBe(false);
    // Healthy API quota lives inside the header Settings popover rather than cluttering the bar
    expect(wrapper.find('.rate-gauges.is-low').exists()).toBe(false);
    expect(wrapper.find('.header-settings-popover').text()).toContain('GQL 4950/5000');
    // Footer exposes compact Shortcuts popover trigger
    expect(wrapper.find('.shortcuts-trigger-btn').exists()).toBe(true);
    await wrapper.find('.shortcuts-trigger-btn').trigger('click');
    expect(wrapper.find('.shortcuts-trigger-btn').attributes('aria-expanded')).toBe('true');
    await wrapper.find('.shortcuts-trigger-btn').trigger('click');
    expect(wrapper.find('.shortcuts-trigger-btn').attributes('aria-expanded')).toBe('false');

    // KPI strip separates CI-running waits from review and other waits
    const kpiTiles = wrapper.findAll('.kpi-tile');
    expect(kpiTiles.map((tile) => tile.find('.kpi-label').text())).toEqual([
      'Needs You',
      'Ready to Merge',
      'Waiting on CI',
      'Waiting on Others',
      'CI Health',
    ]);
    // Worker #303 is waiting with passing CI, so it belongs to Waiting on Others.
    expect(kpiTiles[2]!.find('.kpi-value').text()).toBe('0');
    expect(kpiTiles[3]!.find('.kpi-value').text()).toBe('1');

    // Click READY KPI tile -> filters action queue to ready PR with human-readable chip and hides WaitingPanel
    await kpiTiles[1]!.trigger('click');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);
    expect(wrapper.find('.action-queue').text()).toContain('acme/web-app#202');
    expect(wrapper.find('.bucket-chip').text()).toContain('Ready to Merge');
    expect(wrapper.find('#waiting-heading').exists()).toBe(false);
    expect(window.location.search).toContain('bucket=ready');

    // Clear bucket filter via chip -> restores WaitingPanel
    await wrapper.find('.bucket-chip').trigger('click');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(3);
    expect(wrapper.find('#waiting-heading').exists()).toBe(true);

    // Click WAITING KPI tile -> hides right-rail WaitingPanel to avoid duplication
    await kpiTiles[3]!.trigger('click');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);
    expect(wrapper.find('.action-queue .tag[data-tone="stale"]').text()).toBe('stale');
    expect(wrapper.find('#waiting-heading').exists()).toBe(false);
    await wrapper.find('.bucket-chip').trigger('click');
    expect(wrapper.find('#waiting-heading').exists()).toBe(true);
    expect(wrapper.findAll('.action-queue .tag[data-tone="stale"]')).toHaveLength(1);

    // Filter repositories via the top-bar dropdown: all start checked, unchecking one filters it out and updates KPIs
    await wrapper.find('.repo-picker-trigger').trigger('click');
    const toggleAll = wrapper.find<HTMLInputElement>('#toggle-all-repos');
    expect(toggleAll.element.checked).toBe(true);
    expect(toggleAll.element.indeterminate).toBe(false);

    const webAppCheckbox = wrapper
      .findAll('.repo-row')
      .find((row) => row.text().includes('web-app'))!
      .find<HTMLInputElement>('input[type="checkbox"]');
    await webAppCheckbox.setValue(false);
    expect(window.location.search).toContain('repos=');
    expect(wrapper.find('.repo-picker-trigger').text()).toContain('3 repos');
    expect(toggleAll.element.checked).toBe(false);
    expect(toggleAll.element.indeterminate).toBe(true);
    // Scoped KPI: Ready to Merge updates from 1 to 0 when acme/web-app is unchecked
    expect(wrapper.findAll('.kpi-tile')[1]!.find('.kpi-value').text()).toBe('0');
    await toggleAll.setValue(true);
    expect(toggleAll.element.checked).toBe(true);
    expect(toggleAll.element.indeterminate).toBe(false);

    // Toggle Include drafts checkbox -> includes draft PR in Action Queue & updates URL
    await wrapper.find('#include-drafts').setValue(true);
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(4);
    expect(wrapper.find('.action-queue').text()).toContain('acme/docs#404');
    expect(window.location.search).toContain('drafts=1');

    // Clear resets Include drafts back to unchecked
    await wrapper.find('.clear-btn').trigger('click');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(3);
    expect((wrapper.find('#include-drafts').element as HTMLInputElement).checked).toBe(false);

    wrapper.unmount();
  });

  it('renders rate-limited warning strip while retaining cached PRs and opens inspector detail', async () => {
    const snap = makeSnapshot({
      state: 'rate-limited',
      warnings: [{ code: 'rate-limited', message: 'GitHub rate limit reached.' }],
    });
    const detail = makeDetail();

    const detail2: PrDetailResponse = {
      ...detail,
      key: 'acme/web-app#202',
      repo: 'web-app',
      number: 202,
      title: 'feat: dark theme tokens',
      bodyExcerpt: 'Adds light-dark CSS custom properties.',
      bodyHtml: '<p>Adds light-dark CSS custom properties.</p>',
    };

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/web-app/202')) {
        return new Response(JSON.stringify(detail2), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('/api/pull/')) {
        return new Response(JSON.stringify(detail), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"snap-rl"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    expect(wrapper.find('.warning-strip').text()).toContain('Rate Limited');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(3);

    // Click first PR card to open non-modal inspector drawer
    const triggers = wrapper.findAll('.pr-card-trigger');
    await triggers[0]!.trigger('click');
    await flushPromises();

    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');
    // CI-failing PR #101 defaults to the Checks tab; ready PR #202 defaults to Overview
    expect(wrapper.find('.inspector-dialog .inspector-tab[aria-selected="true"]').text()).toContain(
      'Checks',
    );
    expect(wrapper.find('.inspector-dialog').text()).toContain('Stabilizes backoff jitter');
    expect(wrapper.find('.inspector-dialog').text()).toContain('abc1234: fix jitter clamp');

    // Switch directly to second PR while drawer is open -> updates drawer in place and defaults to Overview
    await triggers[1]!.trigger('click');
    await flushPromises();
    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');
    expect(wrapper.find('.inspector-dialog .inspector-tab[aria-selected="true"]').text()).toContain(
      'Overview',
    );
    expect(wrapper.find('.inspector-dialog').text()).toContain('feat: dark theme tokens');
    expect(wrapper.find('.inspector-dialog').text()).toContain(
      'Adds light-dark CSS custom properties.',
    );

    // Clicking inside the open inspector keeps it open
    await wrapper.find('.inspector-dialog .summary-callout').trigger('click');
    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');

    // Clicking a Waiting on Others PR item keeps the inspector open and switches to it
    await wrapper.find('.waiting-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');

    // Clicking outside both the inspector and PR cards (e.g. header / KPI area) closes the drawer
    await wrapper.find('.app-footer').trigger('click');
    expect(wrapper.find('.inspector-dialog').classes()).not.toContain('open');

    // Re-open and verify Escape closes the desktop right sidebar and restores focus to the PR card
    await triggers[0]!.trigger('click');
    await flushPromises();
    const drawer = wrapper.find('.inspector-dialog');
    expect(drawer.classes()).toContain('open');
    expect(drawer.attributes('role')).toBe('dialog');
    expect(drawer.attributes('aria-modal')).toBe('false');
    expect(document.activeElement?.id).toBe('inspector-title');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(drawer.classes()).not.toContain('open');
    expect(document.activeElement?.getAttribute('data-pr-key')).toBe('acme/core-api#101');

    wrapper.unmount();
  });

  it('supports keyboard j/k/o navigation and renders inline inspector on narrow viewports', async () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn<typeof window.matchMedia>().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn<() => void>(),
        removeListener: vi.fn<() => void>(),
        addEventListener: vi.fn<() => void>(),
        removeEventListener: vi.fn<() => void>(),
        dispatchEvent: vi.fn<() => boolean>(() => false),
      })),
    });

    const snap = makeSnapshot();
    const detail = makeDetail();
    const openSpy = vi.fn<typeof window.open>();
    vi.stubGlobal('open', openSpy);
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.startsWith('/api/pull/')) {
          return new Response(JSON.stringify(detail), { status: 200 });
        }
        return new Response(JSON.stringify(snap), { status: 200 });
      }),
    );

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
    await flushPromises();
    expect(document.activeElement?.getAttribute('data-pr-key')).toBe('acme/core-api#101');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
    await flushPromises();
    expect(document.activeElement?.getAttribute('data-pr-key')).toBe('acme/web-app#202');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o' }));
    expect(openSpy).toHaveBeenCalledWith(
      'https://github.com/acme/web-app/pull/202',
      '_blank',
      'noopener,noreferrer',
    );

    // Narrow viewport renders inline inspector inside card
    await wrapper.find('.pr-card-trigger').trigger('click');
    await flushPromises();
    expect(wrapper.find('.inspector-inline').exists()).toBe(true);
    expect(wrapper.find('.inspector-dialog').exists()).toBe(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(wrapper.find('.inspector-inline').exists()).toBe(false);

    // Narrow viewport exposes mobile section switcher for Queue, Ready & Wait, and Reviewers
    const sectionBtns = wrapper.findAll('.mobile-section-btn');
    expect(sectionBtns).toHaveLength(3);
    expect(wrapper.find('.dashboard-grid').attributes('data-mobile-section')).toBe('queue');

    await sectionBtns[1]!.trigger('click');
    expect(wrapper.find('.dashboard-grid').attributes('data-mobile-section')).toBe('ready-waiting');

    await sectionBtns[2]!.trigger('click');
    expect(wrapper.find('.dashboard-grid').attributes('data-mobile-section')).toBe('reviewers');

    // Selecting a KPI bucket automatically returns mobile view to queue
    await wrapper.findAll('.kpi-tile')[0]!.trigger('click');
    expect(wrapper.find('.dashboard-grid').attributes('data-mobile-section')).toBe('queue');

    wrapper.unmount();
  });

  it('focuses search on / without mutating input value and handles Escape clear/blur', async () => {
    const snap = makeSnapshot();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(snap), { status: 200 })),
    );

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const search = wrapper.find<HTMLInputElement>('#pr-search');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));
    await flushPromises();
    expect(document.activeElement).toBe(search.element);
    expect(search.element.value).toBe('');

    // Synthetic '/' arrival immediately after focus is suppressed
    search.element.value = '/';
    search.element.dispatchEvent(new Event('input', { bubbles: true }));
    await flushPromises();
    expect(search.element.value).toBe('');

    // Normal typing (including '/') works afterward
    await search.setValue('dark');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);

    // First Escape inside #pr-search clears text
    search.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
    expect(search.element.value).toBe('');
    expect(document.activeElement).toBe(search.element);

    // Second Escape when empty blurs #pr-search
    search.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
    expect(document.activeElement).not.toBe(search.element);

    wrapper.unmount();
  });

  it('keeps active filters when Escape is pressed with nothing else open', async () => {
    const snap = makeSnapshot();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(snap), { status: 200 })),
    );

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const search = wrapper.find<HTMLInputElement>('#pr-search');
    await search.setValue('dark');
    await flushPromises();
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);

    // Global Escape no longer clears filters; it only closes panels, selection, or search
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(search.element.value).toBe('dark');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);

    wrapper.unmount();
  });

  it('displays sub-day oldest waiting age in KPI tile instead of 0d', async () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const snap = makeSnapshot({
      pullRequests: [
        makePrView({
          key: 'acme/worker#305',
          owner: 'acme',
          repo: 'worker',
          repository: 'acme/worker',
          number: 305,
          bucket: 'waiting',
          idleDays: 0,
          lastCommittedAt: twoHoursAgo,
        }),
      ],
      counts: { needsMe: 0, ready: 0, waiting: 1, draft: 0 },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(snap), { status: 200 })),
    );

    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    const waitingTile = wrapper.findAll('.kpi-tile')[3]!;
    expect(waitingTile.text()).toContain('oldest 2h');
    expect(waitingTile.text()).not.toContain('oldest 0d');

    wrapper.unmount();
  });

  it('splits approved CI-pending waits from review waits in the KPI strip and rail', async () => {
    const pendingCiPr = makePrView({
      key: 'acme/core-api#601',
      number: 601,
      title: 'feat: pending checks',
      bucket: 'waiting',
      myAction: 'none',
      blockers: ['ci-pending'],
      ci: { state: 'pending', passing: 3, failing: [], pending: 2, hiddenCount: 0 },
      review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
      merge: { state: 'blocked', source: 'fresh' },
      blockerSummary: 'CI 2 pending · blocked by branch rule · Approved ✓',
    });
    const reviewWaitPr = makePrView({
      key: 'acme/core-api#602',
      number: 602,
      title: 'feat: awaiting review',
      bucket: 'waiting',
      myAction: 'ping',
      blockers: ['review-required'],
      ci: { state: 'passing', passing: 4, failing: [], pending: 0, hiddenCount: 0 },
      review: { decision: 'required', approvals: [], changesRequested: [], pending: ['ana'] },
      merge: { state: 'blocked', source: 'fresh' },
      blockerSummary: 'CI passing ✓ · blocked by review',
    });
    const snap = makeSnapshot({
      pullRequests: [pendingCiPr, reviewWaitPr],
      counts: { needsMe: 0, ready: 0, waiting: 2, draft: 0 },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(snap), { status: 200 })),
    );

    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    const tiles = wrapper.findAll('.kpi-tile');
    expect(tiles[2]!.find('.kpi-label').text()).toBe('Waiting on CI');
    expect(tiles[2]!.find('.kpi-value').text()).toBe('1');
    expect(tiles[3]!.find('.kpi-label').text()).toBe('Waiting on Others');
    expect(tiles[3]!.find('.kpi-value').text()).toBe('1');

    const railSections = wrapper.findAll('.context-rail > section');
    expect(railSections[1]!.find('h2').text()).toBe('Waiting on CI');
    expect(railSections[1]!.findAll('.waiting-item')).toHaveLength(1);
    expect(railSections[1]!.text()).toContain('core-api#601');
    expect(railSections[1]!.text()).not.toContain('core-api#602');
    expect(railSections[2]!.find('h2').text()).toBe('Waiting on Others');
    expect(railSections[2]!.findAll('.waiting-item')).toHaveLength(1);
    expect(railSections[2]!.text()).toContain('core-api#602');
    expect(railSections[2]!.text()).not.toContain('core-api#601');

    wrapper.unmount();
  });

  it('starts in read-only mode, disables git write controls, and re-enables them from the header toggle', async () => {
    window.sessionStorage.removeItem('ghcc:read-only');
    const behindPr = makePrView({
      key: 'acme/core-api#101',
      headRefOid: 'a'.repeat(40),
      baseRefName: 'master',
      merge: { state: 'behind', source: 'fresh', checkedAt: '2026-11-24T12:00:00.000Z' },
      blockers: ['behind-base'],
      blockerSummary: 'behind base',
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify(
          makeSnapshot({
            pullRequests: [behindPr],
            counts: { needsMe: 1, ready: 0, waiting: 0, draft: 0 },
          }),
        ),
        { status: 200, headers: { 'content-type': 'application/json', etag: '"ro-1"' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    const syncBtn = wrapper.find('.action-queue .sync-btn');
    expect(syncBtn.exists()).toBe(true);
    expect(syncBtn.attributes('aria-disabled')).toBe('true');

    const toggle = wrapper.find('.read-only-btn');
    expect(toggle.attributes('aria-pressed')).toBe('true');
    await toggle.trigger('click');
    await flushPromises();

    expect(toggle.attributes('aria-pressed')).toBe('false');
    expect(wrapper.find('.action-queue .sync-btn').attributes('aria-disabled')).toBeUndefined();

    wrapper.unmount();
  });

  it('shows Sync buttons only for behind-base PRs, sends update-branch, and handles success and error states', async () => {
    vi.useFakeTimers();
    try {
      const behindSha = 'b'.repeat(40);
      const updatedSha = 'c'.repeat(40);

      // Verify explicit FSM transitions directly
      const syncing = transitionPrSyncState(IDLE_PR_SYNC_STATE, {
        type: 'SYNC_REQUEST',
        headRefOid: behindSha,
      });
      expect(syncing).toEqual({ status: 'syncing', headRefOid: behindSha });
      const failed = transitionPrSyncState(syncing, {
        type: 'SYNC_FAILED',
        headRefOid: behindSha,
        error: 'Merge conflict',
      });
      expect(failed).toEqual({ status: 'error', headRefOid: behindSha, error: 'Merge conflict' });
      const retrying = transitionPrSyncState(failed, {
        type: 'SYNC_REQUEST',
        headRefOid: behindSha,
      });
      expect(retrying).toEqual({ status: 'syncing', headRefOid: behindSha });
      const accepted = transitionPrSyncState(retrying, {
        type: 'SYNC_ACCEPTED',
        headRefOid: behindSha,
        message: 'Updating pull request branch.',
      });
      expect(accepted).toEqual({
        status: 'synced',
        headRefOid: behindSha,
        message: 'Updating pull request branch.',
      });

      const behindActionPr = makePrView({
        key: 'acme/core-api#101',
        headRefOid: behindSha,
        baseRefName: 'master',
        merge: { state: 'behind', source: 'fresh', checkedAt: '2026-11-24T12:00:00.000Z' },
        blockers: ['ci-failing', 'behind-base'],
        blockerSummary: 'CI 1 failing · behind base',
      });
      const behindWaitingPr = makePrView({
        key: 'acme/worker#303',
        owner: 'acme',
        repo: 'worker',
        repository: 'acme/worker',
        number: 303,
        headRefOid: 'd'.repeat(40),
        baseRefName: 'main',
        bucket: 'waiting',
        myAction: 'rebase',
        blockers: ['behind-base'],
        ci: { state: 'passing', passing: 1, failing: [], pending: 0, hiddenCount: 0 },
        review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
        merge: { state: 'behind', source: 'fresh', checkedAt: '2026-11-24T12:00:00.000Z' },
        blockerSummary: 'CI passing ✓ · behind base · Approved ✓',
      });
      const cleanPr = makePrView({
        key: 'acme/web-app#202',
        owner: 'acme',
        repo: 'web-app',
        repository: 'acme/web-app',
        number: 202,
        bucket: 'ready',
        myAction: 'merge',
        blockers: [],
        ci: { state: 'passing', passing: 3, failing: [], pending: 0, hiddenCount: 0 },
        review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
        merge: { state: 'clean', source: 'fresh', checkedAt: '2026-11-24T12:00:00.000Z' },
      });

      let syncedCard = false;
      const updateCalls: Array<{ url: string; body: string }> = [];

      const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/pull/acme/core-api/101/update-branch') {
          updateCalls.push({ url, body: String(init?.body ?? '') });
          syncedCard = true;
          return new Response(
            JSON.stringify({ ok: true, message: 'Updating pull request branch.' }),
            { status: 202, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url === '/api/pull/acme/worker/303/update-branch') {
          updateCalls.push({ url, body: String(init?.body ?? '') });
          return new Response(JSON.stringify({ error: 'Merge conflict with main' }), {
            status: 422,
            headers: { 'content-type': 'application/json' },
          });
        }
        const currentActionPr = syncedCard
          ? {
              ...behindActionPr,
              headRefOid: updatedSha,
              merge: { state: 'clean' as const, source: 'fresh' as const },
              blockers: ['ci-failing' as const],
            }
          : behindActionPr;
        return new Response(
          JSON.stringify(
            makeSnapshot({
              pullRequests: [currentActionPr, cleanPr, behindWaitingPr],
              counts: { needsMe: 1, ready: 1, waiting: 1, draft: 0 },
            }),
          ),
          {
            status: 200,
            headers: { 'content-type': 'application/json', etag: syncedCard ? '"s2"' : '"s1"' },
          },
        );
      });
      vi.stubGlobal('fetch', fetchMock);

      const wrapper = mountWithDeps(DashboardApp);
      await flushPromises();

      // Action queue has 2 sync buttons (behindActionPr + behindWaitingPr), not on clean PR
      expect(wrapper.findAll('.action-queue .sync-btn')).toHaveLength(2);
      // Waiting panel shows 'behind' reason and 1 sync button
      expect(wrapper.find('.waiting-who').text()).toBe('behind');
      expect(wrapper.findAll('.waiting-sync-btn')).toHaveLength(1);

      // Click Sync on action queue card
      const cardSyncBtn = wrapper.find('.action-queue .sync-btn');
      expect(cardSyncBtn.attributes('aria-label')).toBe('Sync acme/core-api#101 with master');
      await cardSyncBtn.trigger('click');
      await flushPromises();

      expect(updateCalls[0]).toEqual({
        url: '/api/pull/acme/core-api/101/update-branch',
        body: JSON.stringify({ expectedHeadSha: behindSha }),
      });
      expect(cardSyncBtn.text()).toContain('Synced');
      expect(cardSyncBtn.attributes('aria-disabled')).toBe('true');

      // Duplicate click while synced does not fire another request
      await cardSyncBtn.trigger('click');
      await flushPromises();
      expect(updateCalls).toHaveLength(1);

      // Advance timer -> follow-up snapshot refresh removes Sync button on #101 once no longer behind
      await vi.advanceTimersByTimeAsync(2_100);
      await flushPromises();
      expect(wrapper.findAll('.action-queue .sync-btn')).toHaveLength(1);

      // Click Sync on waiting panel PR -> surfaces 422 error alert inline
      const waitingSyncBtn = wrapper.find('.waiting-sync-btn');
      await waitingSyncBtn.trigger('click');
      await flushPromises();
      expect(wrapper.find('.waiting-sync-error').text()).toContain('Merge conflict with main');
      expect(waitingSyncBtn.attributes('aria-disabled')).toBeUndefined();

      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('excludes drafts from CI Health counts and ci-failing filter, and shows active-only counts in the repository dropdown', async () => {
    const draftFailing = makePrView({
      key: 'acme/core-api#199',
      number: 199,
      isDraft: true,
      bucket: 'draft',
      myAction: 'none',
      blockers: ['draft', 'ci-failing'],
      ci: {
        state: 'failing',
        passing: 0,
        failing: [{ name: 'wip-lint', url: 'https://github.com/acme/core-api/actions/9' }],
        pending: 0,
        hiddenCount: 0,
      },
    });
    const baseSnap = makeSnapshot();
    const snap = makeSnapshot({
      pullRequests: [...baseSnap.pullRequests, draftFailing],
      counts: { ...baseSnap.counts, draft: 2 },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(snap), { status: 200 })),
    );

    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    // CI Health excludes draftFailing -> only 1 failing active PR (#101)
    const ciTile = wrapper.findAll('.kpi-tile')[4]!;
    expect(ciTile.text()).toContain('1 fail');

    await ciTile.trigger('click');
    expect(wrapper.find('.bucket-chip').text()).toContain('CI Health · Failing');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);
    expect(wrapper.find('.action-queue').text()).toContain('acme/core-api#101');
    expect(wrapper.find('.action-queue').text()).not.toContain('acme/core-api#199');

    // Repository dropdown shows active count (1) + explicit draft note (+1 draft) for acme/core-api when drafts excluded
    await wrapper.find('.repo-picker-trigger').trigger('click');
    const coreRepoRow = wrapper.findAll('.repo-row').find((row) => row.text().includes('core-api'));
    expect(coreRepoRow?.text()).toContain('1');
    expect(coreRepoRow?.text()).toContain('+1 draft');

    // Checking Include drafts includes draftFailing in CI Health, ci-failing queue, and repo counts
    await wrapper.find('#include-drafts').setValue(true);
    expect(ciTile.text()).toContain('2 fail');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(2);
    expect(wrapper.find('.action-queue').text()).toContain('acme/core-api#199');
    expect(coreRepoRow?.text()).toContain('2');
    expect(coreRepoRow?.text()).not.toContain('+1 draft');

    wrapper.unmount();
  });

  it('shows teammates repo PRs in All and Team tabs (with author badge) and finds them via search without duplicating Waiting on Others', async () => {
    const myColorPr = makePrView({
      key: 'acme/docs#79',
      owner: 'acme',
      repo: 'docs',
      repository: 'acme/docs',
      number: 79,
      title: 'docs: align audit status colours',
      author: 'vampaz',
      sources: ['authored', 'repo'],
      bucket: 'ready',
      myAction: 'merge',
      blockers: [],
      ci: { state: 'passing', passing: 2, failing: [], pending: 0, hiddenCount: 0 },
    });
    const teamColorPr = makePrView({
      key: 'acme/frontend#5579',
      owner: 'acme',
      repo: 'frontend',
      repository: 'acme/frontend',
      number: 5579,
      title: 'feat: unify status colours across numbers',
      author: 'sh1ndz',
      sources: ['repo'],
      bucket: 'waiting',
      myAction: 'none',
      blockers: ['ci-pending'],
      ci: { state: 'pending', passing: 4, failing: [], pending: 2, hiddenCount: 0 },
      review: { decision: 'approved', approvals: ['vampaz'], changesRequested: [], pending: [] },
      blockerSummary: 'CI 2 pending · Approved ✓',
    });
    const myWaitingPr = makePrView({
      key: 'acme/frontend#5657',
      owner: 'acme',
      repo: 'frontend',
      repository: 'acme/frontend',
      number: 5657,
      title: 'chore: queue worker tuneup',
      author: 'vampaz',
      sources: ['authored', 'repo'],
      bucket: 'waiting',
      myAction: 'ping',
      blockers: ['review-required'],
      ci: { state: 'passing', passing: 1, failing: [], pending: 0, hiddenCount: 0 },
    });

    const snap = makeSnapshot({
      pullRequests: [myColorPr, myWaitingPr, teamColorPr],
      counts: { needsMe: 0, ready: 1, waiting: 2, draft: 0 },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(snap), { status: 200 })),
    );

    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    // Under All: main queue shows all 3 active PRs (myColorPr, myWaitingPr, and teamColorPr with @sh1ndz tag)
    const allCards = wrapper.findAll('.action-queue .pr-card');
    expect(allCards).toHaveLength(3);
    expect(wrapper.find('.action-queue').text()).toContain('acme/docs#79');
    expect(wrapper.find('.action-queue').text()).toContain('acme/frontend#5657');
    expect(wrapper.find('.action-queue').text()).toContain('acme/frontend#5579');
    expect(wrapper.find('.action-queue').text()).toContain('@sh1ndz');
    // Right rail Waiting on Others shows only myWaitingPr (no duplicate #5579)
    expect(wrapper.findAll('.waiting-item')).toHaveLength(1);
    expect(wrapper.find('.waiting-list').text()).toContain('#5657');
    expect(wrapper.find('.waiting-list').text()).not.toContain('#5579');

    // Searching 'colo' finds both #79 and #5579 in the main queue
    await wrapper.find('#pr-search').setValue('colo');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(2);
    await wrapper.find('#pr-search').setValue('');

    // Clicking Team tab shows only teammates' PRs and hides right-rail Waiting on Others
    const teamBtn = wrapper.findAll('.seg-btn').find((b) => b.text() === 'Team');
    expect(teamBtn).toBeTruthy();
    await teamBtn!.trigger('click');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);
    expect(wrapper.find('.action-queue').text()).toContain('acme/frontend#5579');
    expect(wrapper.find('#waiting-heading').exists()).toBe(false);

    // Clicking Mine tab shows authored PRs (including authored waiting PR #5657) and excludes teamColorPr
    const mineBtn = wrapper.findAll('.seg-btn').find((b) => b.text() === 'Mine');
    await mineBtn!.trigger('click');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(2);
    expect(wrapper.find('.action-queue').text()).toContain('acme/docs#79');
    expect(wrapper.find('.action-queue').text()).toContain('acme/frontend#5657');
    expect(wrapper.find('#waiting-heading').exists()).toBe(true);

    wrapper.unmount();
  });

  it('supports multi-repository checkbox filtering, header toggle-all, and URL serialization', async () => {
    const allRepos = ['acme/core-api', 'acme/web-app', 'acme/worker', 'acme/docs'];

    // Pure selection FSM & URL helpers
    const withoutCore = toggleRepoInSelection(ALL_REPOS_SELECTION, 'acme/core-api', allRepos);
    expect(withoutCore).toEqual({
      mode: 'subset',
      repos: ['acme/docs', 'acme/web-app', 'acme/worker'],
    });
    expect(toggleAllReposSelection(withoutCore, allRepos)).toEqual(ALL_REPOS_SELECTION);
    expect(toggleAllReposSelection(ALL_REPOS_SELECTION, allRepos)).toEqual(NO_REPOS_SELECTION);
    expect(toggleRepoInSelection(NO_REPOS_SELECTION, 'acme/web-app', allRepos)).toEqual({
      mode: 'subset',
      repos: ['acme/web-app'],
    });
    expect(parseFiltersFromSearch('?repos=none').repoSelection).toEqual(NO_REPOS_SELECTION);
    expect(parseFiltersFromSearch('?repo=acme/web-app').repoSelection).toEqual({
      mode: 'subset',
      repos: ['acme/web-app'],
    });
    expect(
      serializeFiltersToSearch({
        view: 'all',
        bucket: '',
        q: '',
        repoSelection: { mode: 'subset', repos: ['acme/web-app', 'acme/core-api'] },
        drafts: false,
        snoozed: false,
        staleOnly: false,
      }),
    ).toBe('?repos=acme%2Fcore-api%2Cacme%2Fweb-app');
    expect(parseFiltersFromSearch('?snoozed=1&stale=1')).toMatchObject({
      snoozed: true,
      staleOnly: true,
    });

    const snap = makeSnapshot();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(snap), { status: 200 })),
    );

    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    await wrapper.find('.repo-picker-trigger').trigger('click');
    const toggleAll = wrapper.find<HTMLInputElement>('#toggle-all-repos');
    expect(toggleAll.element.checked).toBe(true);

    // Uncheck all via header toggle -> 0 PRs shown, 'No repos' trigger, ?repos=none
    await toggleAll.setValue(false);
    expect(toggleAll.element.checked).toBe(false);
    expect(toggleAll.element.indeterminate).toBe(false);
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(0);
    expect(wrapper.find('.repo-picker-trigger').text()).toContain('No repos');
    expect(window.location.search).toContain('repos=none');

    // Check only core-api and web-app -> shows both PRs and '2 repos' trigger
    const coreCheck = wrapper
      .findAll('.repo-row')
      .find((r) => r.text().includes('core-api'))!
      .find<HTMLInputElement>('input[type="checkbox"]');
    const webCheck = wrapper
      .findAll('.repo-row')
      .find((r) => r.text().includes('web-app'))!
      .find<HTMLInputElement>('input[type="checkbox"]');

    await coreCheck.setValue(true);
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);
    expect(wrapper.find('.repo-picker-trigger').text()).toContain('core-api');
    expect(toggleAll.element.indeterminate).toBe(true);

    await webCheck.setValue(true);
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(2);
    expect(wrapper.find('.repo-picker-trigger').text()).toContain('2 repos');

    // Clicking header toggle while indeterminate restores all repos
    await toggleAll.setValue(true);
    expect(toggleAll.element.checked).toBe(true);
    expect(toggleAll.element.indeterminate).toBe(false);
    expect(wrapper.find('.repo-picker-trigger').text()).toContain('All repos');
    expect(window.location.search).toBe('');

    wrapper.unmount();
  });

  it('renders Ready/Draft toggle on every PR, updates via API, suppresses no-op clicks, and surfaces errors', async () => {
    // Verify explicit draft FSM transitions
    const updating = transitionPrDraftState(IDLE_PR_DRAFT_STATE, {
      type: 'TOGGLE_REQUEST',
      targetDraft: true,
    });
    expect(updating).toEqual({ status: 'updating', targetDraft: true });
    const failed = transitionPrDraftState(updating, {
      type: 'TOGGLE_FAILED',
      targetDraft: true,
      error: 'Forbidden',
    });
    expect(failed).toEqual({ status: 'error', targetDraft: true, error: 'Forbidden' });
    const retrying = transitionPrDraftState(failed, {
      type: 'TOGGLE_REQUEST',
      targetDraft: true,
    });
    expect(retrying).toEqual({ status: 'updating', targetDraft: true });
    expect(transitionPrDraftState(retrying, { type: 'TOGGLE_SUCCEEDED' })).toEqual(
      IDLE_PR_DRAFT_STATE,
    );

    let coreIsDraft = false;
    let docsIsDraft = true;
    const draftCalls: Array<{ url: string; body: string }> = [];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/pull/acme/core-api/101/draft') {
        const body = String(init?.body ?? '');
        draftCalls.push({ url, body });
        const parsed = JSON.parse(body) as { draft: boolean };
        coreIsDraft = parsed.draft;
        return new Response(JSON.stringify({ ok: true, isDraft: coreIsDraft }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/pull/acme/docs/404/draft') {
        const body = String(init?.body ?? '');
        draftCalls.push({ url, body });
        const parsed = JSON.parse(body) as { draft: boolean };
        docsIsDraft = parsed.draft;
        return new Response(JSON.stringify({ ok: true, isDraft: docsIsDraft }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/pull/acme/worker/303/draft') {
        draftCalls.push({ url, body: String(init?.body ?? '') });
        return new Response(JSON.stringify({ error: 'Insufficient permissions' }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('/api/pull/')) {
        return new Response(JSON.stringify({ ...makeDetail(), isDraft: coreIsDraft }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      const base = makeSnapshot();
      const prs = base.pullRequests.map((p) => {
        if (p.key === 'acme/core-api#101') {
          return {
            ...p,
            isDraft: coreIsDraft,
            bucket: coreIsDraft ? ('draft' as const) : ('needs-me' as const),
          };
        }
        if (p.key === 'acme/docs#404') {
          return {
            ...p,
            isDraft: docsIsDraft,
            bucket: docsIsDraft ? ('draft' as const) : ('ready' as const),
          };
        }
        return p;
      });
      return new Response(
        JSON.stringify({
          ...base,
          pullRequests: prs,
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
            etag: `"s-${coreIsDraft}-${docsIsDraft}"`,
          },
        },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp);
    await flushPromises();

    // Include drafts so both ready and draft PRs are visible in Action Queue
    await wrapper.find('#include-drafts').setValue(true);
    // Secondary Draft controls live inside the card overflow menu; drafts show a direct Mark ready CTA
    expect(wrapper.findAll('.action-queue .card-more-btn')).toHaveLength(4);
    expect(wrapper.findAll('.action-queue .mark-ready-btn')).toHaveLength(1);
    expect(wrapper.findAll('.waiting-item .draft-toggle')).toHaveLength(1);

    // Open inspector for #101 -> inspector shows Ready/Draft toggle and suppresses no-op clicks
    await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('.inspector-dialog .draft-toggle').exists()).toBe(true);
    const readyBtn101 = wrapper.find(
      '.inspector-dialog button[aria-label="Ready — acme/core-api#101"]',
    );
    expect(readyBtn101.attributes('aria-pressed')).toBe('true');
    await readyBtn101.trigger('click');
    await flushPromises();
    expect(draftCalls).toHaveLength(0);

    // Open More actions on #101 and click Convert to draft -> posts { draft: true }
    await wrapper.find('button[aria-label="More actions — acme/core-api#101"]').trigger('click');
    const draftBtn101 = wrapper.find(
      '.action-queue button[aria-label="Draft — acme/core-api#101"]',
    );
    await draftBtn101.trigger('click');
    await flushPromises();
    expect(draftCalls[0]).toEqual({
      url: '/api/pull/acme/core-api/101/draft',
      body: JSON.stringify({ draft: true }),
    });
    expect(
      wrapper.find('.action-queue button[aria-label="Ready — acme/core-api#101"]').exists(),
    ).toBe(true);

    // Click Mark ready on draft PR #404 -> posts { draft: false } and marks it ready
    const readyBtn404 = wrapper.find('.action-queue button[aria-label="Ready — acme/docs#404"]');
    await readyBtn404.trigger('click');
    await flushPromises();
    expect(draftCalls[1]).toEqual({
      url: '/api/pull/acme/docs/404/draft',
      body: JSON.stringify({ draft: false }),
    });
    expect(wrapper.find('.action-queue button[aria-label="Draft — acme/docs#404"]').exists()).toBe(
      true,
    );

    // Error on WaitingPanel PR #303 surfaces inline alert without changing state
    const waitingDraftBtn = wrapper.find(
      '.waiting-item button[aria-label="Draft — acme/worker#303"]',
    );
    await waitingDraftBtn.trigger('click');
    await flushPromises();
    expect(wrapper.find('.waiting-sync-error').text()).toContain('Insufficient permissions');
    expect(
      wrapper
        .find('.waiting-item button[aria-label="Ready — acme/worker#303"]')
        .attributes('aria-pressed'),
    ).toBe('true');

    wrapper.unmount();
  });

  it('supports GitHub-style Squash/Merge split button, confirmation dialog with bypass warning, and error handling', async () => {
    // Verify explicit merge FSM transitions
    const merging = transitionPrMergeState(IDLE_PR_MERGE_STATE, {
      type: 'MERGE_REQUEST',
      mergeMethod: 'squash',
    });
    expect(merging).toEqual({ status: 'merging', mergeMethod: 'squash' });
    const failed = transitionPrMergeState(merging, {
      type: 'MERGE_FAILED',
      mergeMethod: 'squash',
      error: 'Head branch was modified',
    });
    expect(failed).toEqual({
      status: 'error',
      mergeMethod: 'squash',
      error: 'Head branch was modified',
    });
    const retrying = transitionPrMergeState(failed, {
      type: 'MERGE_REQUEST',
      mergeMethod: 'merge',
    });
    expect(
      transitionPrMergeState(retrying, {
        type: 'MERGE_SUCCEEDED',
        mergeMethod: 'merge',
        sha: 'a'.repeat(40),
        message: 'Pull Request successfully merged',
      }),
    ).toEqual({
      status: 'merged',
      mergeMethod: 'merge',
      sha: 'a'.repeat(40),
      message: 'Pull Request successfully merged',
    });

    const headSha101 = 'a'.repeat(40);
    const headSha202 = 'b'.repeat(40);
    let merged101 = false;
    const openSpy = vi.fn<typeof window.open>();
    vi.stubGlobal('open', openSpy);
    const mergeCalls: Array<{ url: string; body: Record<string, unknown> }> = [];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/pull/acme/core-api/101/merge') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        mergeCalls.push({ url, body });
        merged101 = true;
        return new Response(
          JSON.stringify({
            ok: true,
            merged: true,
            sha: '9'.repeat(40),
            message: 'Pull Request successfully merged',
            mergeMethod: body.mergeMethod ?? 'squash',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url === '/api/pull/acme/web-app/202/merge') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        mergeCalls.push({ url, body });
        return new Response(JSON.stringify({ error: 'Protected branch hook declined' }), {
          status: 405,
          headers: { 'content-type': 'application/json' },
        });
      }

      const base = makeSnapshot();
      const prs = base.pullRequests
        .map((p) => {
          if (p.key === 'acme/core-api#101') {
            return { ...p, headRefOid: headSha101 };
          }
          if (p.key === 'acme/web-app#202') {
            return { ...p, headRefOid: headSha202 };
          }
          return p;
        })
        .filter((p) => !(merged101 && p.key === 'acme/core-api#101'));

      return new Response(JSON.stringify({ ...base, pullRequests: prs }), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: merged101 ? '"m2"' : '"m1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Only ready-to-merge PR (#202) renders an inline Squash split button; failing/waiting PRs expose bypass merge inside More actions, and drafts never show merge
    await wrapper.find('#include-drafts').setValue(true);
    expect(wrapper.findAll('.action-queue .merge-split')).toHaveLength(1);
    expect(wrapper.find('button[aria-label="Squash — acme/docs#404"]').exists()).toBe(false);

    // Explicit CI summary replaces cryptic +N count on PR cards
    expect(wrapper.find('.action-queue').text()).toContain('1 fail / 3');
    expect(wrapper.find('.action-queue').text()).toContain('3/3 pass');
    expect(wrapper.find('.action-queue').text()).toContain('No CI');

    // Open More actions on failing-CI PR #101 -> click bypass Squash to open confirmation dialog with bypass notice
    await wrapper.find('button[aria-label="More actions — acme/core-api#101"]').trigger('click');
    await wrapper.find('button[aria-label="Squash — acme/core-api#101"]').trigger('click');
    await flushPromises();
    const dialog = wrapper.find('.merge-confirm-dialog');
    expect(dialog.attributes('open')).toBeDefined();
    expect(dialog.text()).toContain('Bypass notice');
    expect(dialog.text()).toContain('CI checks are failing');
    expect(dialog.find('.merge-submit-btn').text()).toBe('Confirm squash and merge');

    // Confirm squash and merge -> sends POST with squash + expectedHeadSha and removes PR
    await dialog.find('.merge-submit-btn').trigger('click');
    await flushPromises();
    expect(mergeCalls[0]).toEqual({
      url: '/api/pull/acme/core-api/101/merge',
      body: { mergeMethod: 'squash', expectedHeadSha: headSha101 },
    });
    expect(wrapper.find('[data-pr-key="acme/core-api#101"]').exists()).toBe(false);

    // Merge success keeps a follow-up affordance: open the merged PR on GitHub
    const mergeToast = wrapper.find('.toast-stack');
    expect(mergeToast.text()).toContain('Merged acme/core-api#101.');
    expect(mergeToast.find('.toast-action-btn').text()).toBe('View on GitHub');
    await mergeToast.find('.toast-action-btn').trigger('click');
    expect(openSpy).toHaveBeenCalledWith(
      'https://github.com/acme/core-api/pull/101',
      '_blank',
      'noopener,noreferrer',
    );

    // Switch #202 split button dropdown to "Create a merge commit" -> label updates to Merge
    await wrapper
      .find('button[aria-label="Select merge method for acme/web-app#202"]')
      .trigger('click');
    await flushPromises();
    const regularMergeItem = wrapper
      .findAll('[role="menuitemradio"]')
      .find((item) => item.text().includes('Create a merge commit'));
    expect(regularMergeItem).toBeTruthy();
    await regularMergeItem!.trigger('click');
    await flushPromises();

    const mergeBtn202 = wrapper.find('button[aria-label="Merge — acme/web-app#202"]');
    expect(mergeBtn202.text()).toContain('Merge');
    await mergeBtn202.trigger('click');
    await flushPromises();
    expect(dialog.find('.merge-submit-btn').text()).toBe('Confirm merge');

    // Confirming #202 hits mocked 405 error -> surfaces error inline inside dialog
    await dialog.find('.merge-submit-btn').trigger('click');
    await flushPromises();
    expect(mergeCalls[1]).toEqual({
      url: '/api/pull/acme/web-app/202/merge',
      body: { mergeMethod: 'merge', expectedHeadSha: headSha202 },
    });
    expect(dialog.find('.merge-dialog-error').text()).toContain('Protected branch hook declined');

    wrapper.unmount();
  });

  it('opens GitHub-style label picker on each PR card, filters repo labels, toggles labels via API, and renders colored pills', async () => {
    // Verify explicit PR labels FSM transitions
    const saving = transitionPrLabelsState(IDLE_PR_LABELS_STATE, {
      type: 'SAVE_REQUEST',
      pendingLabels: ['backend'],
    });
    expect(saving).toEqual({ status: 'saving', pendingLabels: ['backend'] });
    const failed = transitionPrLabelsState(saving, {
      type: 'SAVE_FAILED',
      error: 'Forbidden',
    });
    expect(failed).toEqual({ status: 'error', error: 'Forbidden' });
    const retrying = transitionPrLabelsState(failed, {
      type: 'SAVE_REQUEST',
      pendingLabels: ['backend'],
    });
    expect(transitionPrLabelsState(retrying, { type: 'SAVE_SUCCEEDED' })).toEqual(
      IDLE_PR_LABELS_STATE,
    );

    let labels101 = [{ name: 'bug', color: 'd73a4a', description: 'Something is broken' }];
    const repoLabels = [
      { name: 'backend', color: '0e8a16', description: 'Backend services' },
      { name: 'bug', color: 'd73a4a', description: 'Something is broken' },
      { name: 'frontend', color: '1d76db', description: 'Frontend UI' },
    ];
    const postCalls: Array<{ url: string; body: Record<string, unknown> }> = [];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/repo/acme/core-api/labels') {
        return new Response(JSON.stringify({ repository: 'acme/core-api', labels: repoLabels }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/pull/acme/core-api/101/labels') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { labels: string[] };
        postCalls.push({ url, body });
        labels101 = repoLabels.filter((l) => body.labels.includes(l.name));
        return new Response(JSON.stringify({ ok: true, labels: labels101 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const base = makeSnapshot();
      const prs = base.pullRequests.map((p) => {
        if (p.key === 'acme/core-api#101') {
          return { ...p, labels: labels101 };
        }
        if (p.key === 'acme/worker#303') {
          return {
            ...p,
            labels: [{ name: 'deploy:staging', color: '5319e7', description: 'Staging deploy' }],
          };
        }
        return p;
      });
      return new Response(JSON.stringify({ ...base, pullRequests: prs }), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: `"lbl-${labels101.length}"` },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Existing labels render on both Action Queue card #101 and WaitingPanel row #303
    expect(wrapper.find('.action-queue .pr-labels-row .pr-label-pill').text()).toBe('bug');
    expect(wrapper.find('.waiting-item .waiting-labels .pr-label-pill').text()).toBe(
      'deploy:staging',
    );

    // Open label picker on #101 -> loads repo labels, shows Active labels strip, and lists all 3
    await wrapper.find('button[aria-label="Labels — acme/core-api#101"]').trigger('click');
    await flushPromises();
    const firstCard = wrapper.findAll('.action-queue .pr-card')[0]!;
    expect(firstCard.findAll('[role="menuitemcheckbox"]')).toHaveLength(3);
    expect(firstCard.findAll('.picker-active-pill').map((p) => p.text())).toEqual(['bug']);

    // Filter labels by typing "back" -> narrows menu to backend while keeping Active labels visible
    const filterInput = firstCard.find<HTMLInputElement>('.picker-search');
    await filterInput.setValue('back');
    const filteredItems = firstCard.findAll('[role="menuitemcheckbox"]');
    expect(filteredItems).toHaveLength(1);
    expect(filteredItems[0]!.text()).toContain('backend');
    expect(firstCard.findAll('.picker-active-pill').map((p) => p.text())).toEqual(['bug']);

    // Click backend -> posts ['bug', 'backend'] and updates both card pills and Active labels strip
    await filteredItems[0]!.trigger('click');
    await flushPromises();
    expect(postCalls[0]).toEqual({
      url: '/api/pull/acme/core-api/101/labels',
      body: { labels: ['bug', 'backend'] },
    });
    expect(firstCard.findAll('.pr-labels-row .pr-label-pill').map((p) => p.text())).toEqual([
      'backend',
      'bug',
    ]);
    expect(firstCard.findAll('.picker-active-pill').map((p) => p.text())).toEqual([
      'backend',
      'bug',
    ]);

    // Click Active label pill for "bug" -> removes it via POST
    await firstCard.find('button[aria-label="Remove label bug"]').trigger('click');
    await flushPromises();
    expect(postCalls[1]).toEqual({
      url: '/api/pull/acme/core-api/101/labels',
      body: { labels: ['backend'] },
    });
    expect(firstCard.findAll('.pr-labels-row .pr-label-pill').map((p) => p.text())).toEqual([
      'backend',
    ]);
    expect(firstCard.findAll('.picker-active-pill').map((p) => p.text())).toEqual(['backend']);

    // Searching by label name in main dashboard search matches #101
    await wrapper.find('#pr-search').setValue('backend');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);

    wrapper.unmount();
  });

  it('groups PR inspector checks into expandable suite sections with status counts and Expand/Collapse all', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/pull/acme/core-api/101') {
        return new Response(
          JSON.stringify({
            key: 'acme/core-api#101',
            bodyExcerpt: null,
            checksTotalCount: 6,
            checks: [
              {
                name: 'Vercel – preview',
                kind: 'StatusContext',
                status: 'SUCCESS',
                conclusion: 'SUCCESS',
                bucket: 'passing',
                url: 'https://vercel.test/preview',
                description: null,
                startedAt: null,
                completedAt: null,
              },
              {
                name: 'Vercel – staging',
                kind: 'StatusContext',
                status: 'SUCCESS',
                conclusion: 'SUCCESS',
                bucket: 'passing',
                url: 'https://vercel.test/staging',
                description: null,
                startedAt: null,
                completedAt: null,
              },
              {
                name: 'coverage (2)',
                kind: 'CheckRun',
                status: 'COMPLETED',
                conclusion: 'FAILURE',
                bucket: 'failing',
                url: 'https://ci.test/cov-2',
                description: null,
                startedAt: null,
                completedAt: null,
              },
              {
                name: 'coverage (1)',
                kind: 'CheckRun',
                status: 'IN_PROGRESS',
                conclusion: null,
                bucket: 'pending',
                url: 'https://ci.test/cov-1',
                description: null,
                startedAt: null,
                completedAt: null,
              },
              {
                name: 'owned-elements',
                kind: 'CheckRun',
                status: 'IN_PROGRESS',
                conclusion: null,
                bucket: 'pending',
                url: 'https://ci.test/owned',
                description: null,
                startedAt: null,
                completedAt: null,
              },
              {
                name: 'cancel-previous',
                kind: 'CheckRun',
                status: 'COMPLETED',
                conclusion: 'SUCCESS',
                bucket: 'passing',
                url: 'https://ci.test/cancel',
                description: null,
                startedAt: null,
                completedAt: null,
              },
            ],
            reviewers: [],
            timeline: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"chk-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Open inspector for #101
    await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
    await flushPromises();

    const groups = wrapper.findAll('.check-group');
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.find('.check-group-label').text())).toEqual([
      'coverage',
      'Other',
      'Vercel',
    ]);

    // coverage (failing) and Other (pending) are expanded; Vercel (all passing) is collapsed
    expect(groups[0]!.attributes('open')).toBeDefined();
    expect(groups[1]!.attributes('open')).toBeDefined();
    expect(groups[2]!.attributes('open')).toBeUndefined();

    // Status counts render on summaries
    expect(groups[0]!.find('.check-group-counts').text()).toContain('1 fail');
    expect(groups[0]!.find('.check-group-counts').text()).toContain('1 pend');
    expect(groups[2]!.find('.check-group-counts').text()).toContain('2 pass');

    // Expand all opens every group, then Collapse all closes every group
    const toggleAllBtn = wrapper.find('.checks-toggle-all-btn');
    expect(toggleAllBtn.text()).toBe('Expand all');
    expect(toggleAllBtn.attributes('aria-expanded')).toBe('false');

    await toggleAllBtn.trigger('click');
    expect(toggleAllBtn.text()).toBe('Collapse all');
    expect(toggleAllBtn.attributes('aria-expanded')).toBe('true');
    for (const g of wrapper.findAll('.check-group')) {
      expect(g.attributes('open')).toBeDefined();
    }

    await toggleAllBtn.trigger('click');
    expect(toggleAllBtn.text()).toBe('Expand all');
    expect(toggleAllBtn.attributes('aria-expanded')).toBe('false');
    for (const g of wrapper.findAll('.check-group')) {
      expect(g.attributes('open')).toBeUndefined();
    }

    wrapper.unmount();
  });

  it('expires inspector detail cache after 30s and refreshes open inspector on manual refresh', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-11-24T12:00:00.000Z'));
      let detailFetchCount = 0;

      const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/pull/acme/core-api/101') {
          detailFetchCount++;
          const detail = makeDetail();
          return new Response(
            JSON.stringify({
              ...detail,
              bodyExcerpt: `Detail revision ${detailFetchCount}`,
              bodyHtml: `<p>Detail revision ${detailFetchCount}</p>`,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify(makeSnapshot()), {
          status: 200,
          headers: { 'content-type': 'application/json', etag: `"snap-${detailFetchCount}"` },
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
      await flushPromises();

      // Open inspector -> fetches detail #1
      await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
      await flushPromises();
      expect(detailFetchCount).toBe(1);
      expect(wrapper.find('.inspector-dialog').text()).toContain('Detail revision 1');

      // Close and reopen within 30s -> uses fresh client cache (still 1 fetch)
      await wrapper.find('.inspector-dialog button.drawer-btn').trigger('click');
      await vi.advanceTimersByTimeAsync(10_000);
      await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
      await flushPromises();
      expect(detailFetchCount).toBe(1);

      // Manual refresh while inspector is open -> clears cache and reloads open inspector in place
      await wrapper.find('.refresh-btn').trigger('click');
      await flushPromises();
      expect(detailFetchCount).toBe(2);
      expect(wrapper.find('.inspector-dialog').text()).toContain('Detail revision 2');

      // Close, wait past 30s detail TTL, and reopen -> fetches detail #3 even on same headRefOid
      await wrapper.find('.inspector-dialog button.drawer-btn').trigger('click');
      await vi.advanceTimersByTimeAsync(31_000);
      await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
      await flushPromises();
      expect(detailFetchCount).toBe(3);
      expect(wrapper.find('.inspector-dialog').text()).toContain('Detail revision 3');

      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('pauses interval polling while tab is hidden and catches up on visibilitychange', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-11-24T12:00:00.000Z'));
      let visibilityState: DocumentVisibilityState = 'visible';
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => visibilityState,
      });

      let snapshotCalls = 0;
      const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/presets') {
          return new Response(JSON.stringify({ presets: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        snapshotCalls++;
        return new Response(
          JSON.stringify(makeSnapshot({ fetchedAt: new Date(Date.now()).toISOString() })),
          {
            status: 200,
            headers: { 'content-type': 'application/json', etag: `"vis-${snapshotCalls}"` },
          },
        );
      });
      vi.stubGlobal('fetch', fetchMock);

      const wrapper = mountWithDeps(DashboardApp);
      await flushPromises();
      expect(snapshotCalls).toBe(1);

      // Hide tab and advance 2 minutes -> background interval ticks are skipped
      visibilityState = 'hidden';
      await vi.advanceTimersByTimeAsync(120_000);
      await flushPromises();
      expect(snapshotCalls).toBe(1);

      // Return to tab -> immediately triggers catch-up snapshot fetch
      visibilityState = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      await flushPromises();
      expect(snapshotCalls).toBe(2);

      // Quick tab switch (< 60s) -> does not spam snapshot fetches
      visibilityState = 'hidden';
      await vi.advanceTimersByTimeAsync(10_000);
      visibilityState = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      await flushPromises();
      expect(snapshotCalls).toBe(2);

      wrapper.unmount();
    } finally {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      vi.useRealTimers();
    }
  });

  it('updates an open merge confirmation when file overlaps arrive after the initial PRs', async () => {
    const final = Promise.withResolvers<Response>();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (input === '/api/presets') return Response.json({ presets: [] });
      if (input === '/api/snapshot?wait=1') return final.promise;
      return Response.json(makeSnapshot({ partial: true }), {
        headers: { etag: '"preview"', 'x-ghcc-refreshing': '1' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();
    await wrapper.find('button[aria-label="Squash — acme/web-app#202"]').trigger('click');
    await flushPromises();
    const dialog = wrapper.find('.merge-confirm-dialog');
    expect(dialog.text()).toContain('Dependency and file overlap checks are still loading');
    const snapshot = makeSnapshot();
    snapshot.pullRequests[1]!.overlaps = [
      {
        prKey: 'acme/web-app#77',
        number: 77,
        author: 'leo',
        isDraft: false,
        title: 'Update styles',
        sharedCount: 1,
        sharedFiles: ['tokens.css'],
      },
    ];
    final.resolve(Response.json(snapshot));
    await flushPromises();
    expect(dialog.text()).toContain('tokens.css');
    expect(dialog.text()).not.toContain('still loading');
    wrapper.unmount();
  });

  it('shows refreshing state and immediately follows x-ghcc-refreshing with ?wait=1, and aligns next poll to fetchedAt', async () => {
    vi.useFakeTimers();
    try {
      const baseNow = Date.parse('2026-11-24T12:00:45.000Z');
      vi.setSystemTime(baseNow);

      const requestedUrls: string[] = [];
      let resolveWait!: (res: Response) => void;

      const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/presets') {
          return new Response(JSON.stringify({ presets: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        requestedUrls.push(url);
        if (requestedUrls.length === 1) {
          // Warm-start cached response from 5m ago while server refreshes in background
          return new Response(
            JSON.stringify(makeSnapshot({ fetchedAt: '2026-11-24T11:55:45.000Z' })),
            {
              status: 200,
              headers: {
                'content-type': 'application/json',
                etag: '"warm-1"',
                'x-ghcc-refreshing': '1',
              },
            },
          );
        }
        if (url === '/api/snapshot?wait=1') {
          return await new Promise<Response>((resolve) => {
            resolveWait = resolve;
          });
        }
        return new Response(
          JSON.stringify(makeSnapshot({ fetchedAt: new Date(Date.now()).toISOString() })),
          {
            status: 200,
            headers: { 'content-type': 'application/json', etag: `"poll-${requestedUrls.length}"` },
          },
        );
      });
      vi.stubGlobal('fetch', fetchMock);

      const wrapper = mountWithDeps(DashboardApp);
      await flushPromises();

      // Cached PRs rendered immediately while header visibly indicates server refresh in progress
      expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(3);
      expect(wrapper.find('.freshness-pill').attributes('data-state')).toBe('refreshing');
      expect(wrapper.find('.freshness-pill progress.loading-spinner').exists()).toBe(true);
      expect(wrapper.find('.freshness-pill').text()).toContain('Refreshing…');
      expect(requestedUrls).toEqual(['/api/snapshot', '/api/snapshot?wait=1']);

      // Server finishes background refresh -> returns a snapshot fetched 45s ago (aligning next poll to 15s)
      resolveWait(
        new Response(JSON.stringify(makeSnapshot({ fetchedAt: '2026-11-24T12:00:00.000Z' })), {
          status: 200,
          headers: { 'content-type': 'application/json', etag: '"fresh-2"' },
        }),
      );
      await flushPromises();

      expect(wrapper.find('.freshness-pill').attributes('data-state')).toBe('just-updated');
      expect(wrapper.find('.freshness-pill').text()).toContain('Updated 45s ago');
      expect(wrapper.find('.freshness-pill').text()).toContain('next in 15s');

      // Advancing 15s triggers the aligned poll (instead of waiting a blind 60s)
      await vi.advanceTimersByTimeAsync(15_000);
      await flushPromises();
      expect(requestedUrls).toEqual(['/api/snapshot', '/api/snapshot?wait=1', '/api/snapshot']);
      expect(wrapper.find('.freshness-pill').text()).toContain('Updated just now');

      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens Mermaid fullscreen modal from the inspector without closing the inspector drawer', async () => {
    const detail = makeDetail();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/pull/acme/core-api/101') {
        return new Response(
          JSON.stringify({
            ...detail,
            bodyHtml:
              '<h2>Summary</h2><pre class="pr-mermaid-source"><code>flowchart LR\n  A --&gt; B</code></pre>',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"mermaid-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');
    const fullscreenBtn = wrapper.find('.inspector-dialog .mermaid-fullscreen-btn');
    expect(fullscreenBtn.exists()).toBe(true);

    await fullscreenBtn.trigger('click');
    await flushPromises();

    const fsDialog = wrapper.find('dialog.mermaid-fullscreen-dialog');
    expect(fsDialog.exists()).toBe(true);
    expect(fsDialog.attributes('open')).toBeDefined();
    expect(fsDialog.find('.mermaid-fs-title').text()).toContain('acme/core-api#101');

    // Global Escape while fullscreen modal is open must not close the right inspector
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');

    // Closing the fullscreen modal keeps the right inspector open
    await fsDialog.find('.mermaid-fs-close').trigger('click');
    await flushPromises();
    expect(fsDialog.attributes('open')).toBeUndefined();
    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');

    wrapper.unmount();
  });

  it('shows a Ready to Merge rail section before Waiting on Others with authored and teammate ready PRs', async () => {
    const base = makeSnapshot();
    const teammateReady = makePrView({
      key: 'acme/web-app#510',
      repo: 'web-app',
      repository: 'acme/web-app',
      number: 510,
      title: 'feat: teammate ready change',
      author: 'leo',
      sources: ['repo'],
      bucket: 'waiting',
      myAction: 'none',
      blockers: [],
      ci: { state: 'passing', passing: 4, failing: [], pending: 0, hiddenCount: 0 },
      review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
      merge: { state: 'clean', source: 'fresh' },
      blockerSummary: 'CI passing ✓ · Approved ✓',
    });
    const teammateBlocked = makePrView({
      key: 'acme/web-app#511',
      repo: 'web-app',
      repository: 'acme/web-app',
      number: 511,
      title: 'fix: teammate pending review',
      author: 'mia',
      sources: ['repo'],
      bucket: 'waiting',
      myAction: 'none',
      blockers: ['review-required'],
      ci: { state: 'passing', passing: 4, failing: [], pending: 0, hiddenCount: 0 },
      review: { decision: 'required', approvals: [], changesRequested: [], pending: ['ana'] },
      merge: { state: 'blocked', source: 'fresh' },
      blockerSummary: 'CI passing ✓ · blocked by review',
    });

    const snap: SnapshotResponse = {
      ...base,
      pullRequests: [...base.pullRequests, teammateReady, teammateBlocked],
    };

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/pull/')) {
        return new Response(JSON.stringify(makeDetail()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"ready-rail-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Ready to Merge KPI tile matches right-rail Ready to Merge count (both include teammate ready PR #510)
    const readyTile = wrapper.findAll('.kpi-tile')[1]!;
    expect(readyTile.find('.kpi-value').text()).toBe('2');
    expect(readyTile.find('.kpi-sub').text()).toBe('1 yours · 1 team');

    // Unfiltered Action Queue visually splits Needs Your Action above Other Open Pull Requests
    expect(wrapper.find('#queue-priority-heading').text()).toBe('Needs Your Action');
    expect(wrapper.find('#queue-other-heading').text()).toBe('Other Open Pull Requests');

    // Clicking Ready to Merge KPI tile filters Action Queue to those exact 2 ready PRs
    await readyTile.trigger('click');
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(2);
    expect(wrapper.find('.action-queue').text()).toContain('#202');
    expect(wrapper.find('.action-queue').text()).toContain('#510');
    await readyTile.trigger('click');

    // Ready to Merge appears before the split waiting sections inside .context-rail
    const railSections = wrapper.findAll('.context-rail > section');
    expect(railSections.length).toBeGreaterThanOrEqual(3);
    expect(railSections[0]!.find('h2').text()).toBe('Ready to Merge');
    expect(railSections[1]!.find('h2').text()).toBe('Waiting on CI');
    expect(railSections[2]!.find('h2').text()).toBe('Waiting on Others');

    // Includes both authored ready (#202) and teammate ready (#510), excludes failing (#101), waiting (#303), draft (#404), and teammate blocked (#511)
    const readyItems = wrapper.findAll('.ready-item');
    expect(readyItems).toHaveLength(2);
    expect(readyItems.map((item) => item.text()).join(' | ')).toContain('#202');
    expect(readyItems.map((item) => item.text()).join(' | ')).toContain('#510');
    expect(readyItems.map((item) => item.text()).join(' | ')).not.toContain('#511');
    expect(readyItems.map((item) => item.text()).join(' | ')).not.toContain('#303');

    // Clicking a Ready to Merge item opens the inspector drawer and keeps it open
    await readyItems[1]!.find('.ready-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');

    // Clicking Squash inside Ready to Merge opens MergeConfirmDialog
    await readyItems[0]!.find('button[aria-label="Squash — acme/web-app#202"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('.merge-confirm-dialog').attributes('open')).toBeDefined();

    // Switching to Mine tab scopes Ready to Merge to authored PRs only
    const mineBtn = wrapper.findAll('.seg-btn').find((b) => b.text() === 'Mine');
    await mineBtn!.trigger('click');
    expect(wrapper.findAll('.ready-item')).toHaveLength(1);
    expect(wrapper.find('.ready-item').text()).toContain('#202');

    wrapper.unmount();
  });

  it('supports Re-run CI on failing PR cards and per-job Re-run in the inspector with explicit FSM', async () => {
    const headSha = 'a'.repeat(40);
    const rerunning = transitionPrRerunState(IDLE_PR_RERUN_STATE, {
      type: 'RERUN_REQUEST',
      headRefOid: headSha,
      jobId: null,
    });
    expect(rerunning).toEqual({ status: 'rerunning', headRefOid: headSha, jobId: null });

    const failed = transitionPrRerunState(rerunning, {
      type: 'RERUN_FAILED',
      headRefOid: headSha,
      jobId: null,
      error: 'Missing Actions permission',
    });
    expect(failed).toEqual({
      status: 'error',
      headRefOid: headSha,
      jobId: null,
      error: 'Missing Actions permission',
    });

    const retryingJob = transitionPrRerunState(failed, {
      type: 'RERUN_REQUEST',
      headRefOid: headSha,
      jobId: 55501,
    });
    const queuedJob = transitionPrRerunState(retryingJob, {
      type: 'RERUN_ACCEPTED',
      headRefOid: headSha,
      jobId: 55501,
      message: 'Re-run requested for failed job.',
    });
    expect(queuedJob).toEqual({
      status: 'queued',
      headRefOid: headSha,
      jobId: 55501,
      message: 'Re-run requested for failed job.',
    });
    expect(transitionPrRerunState(queuedJob, { type: 'RESET' })).toEqual(IDLE_PR_RERUN_STATE);

    const rerunCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    let failNextRerun = false;

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/pull/acme/core-api/101/rerun-failed') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        rerunCalls.push({ url, body });
        if (failNextRerun) {
          return new Response(
            JSON.stringify({ error: 'Requires Actions write permission on your GitHub token' }),
            { status: 403, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            scope: body.jobId ? 'job' : 'all',
            rerunCount: 1,
            runIds: body.jobId ? [] : [9001],
            ...(body.jobId ? { jobId: body.jobId } : {}),
            message: body.jobId
              ? 'Re-run requested for failed job.'
              : 'Re-run requested for 1 failed workflow run.',
          }),
          { status: 202, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url === '/api/pull/acme/core-api/101') {
        const detail: PrDetailResponse = {
          ...makeDetail(),
          checksTotalCount: 3,
          checks: [
            {
              name: 'unit-tests',
              kind: 'CheckRun',
              status: 'COMPLETED',
              conclusion: 'FAILURE',
              bucket: 'failing',
              url: 'https://github.com/acme/core-api/actions/runs/9001',
              description: null,
              startedAt: '2026-11-24T10:00:00.000Z',
              completedAt: '2026-11-24T10:05:00.000Z',
              checkRunId: 55501,
              workflowRunId: 9001,
            },
            {
              name: 'external-ci',
              kind: 'CheckRun',
              status: 'COMPLETED',
              conclusion: 'FAILURE',
              bucket: 'failing',
              url: 'https://ci.example.com/1',
              description: null,
              startedAt: '2026-11-24T10:00:00.000Z',
              completedAt: '2026-11-24T10:05:00.000Z',
              checkRunId: 55502,
              workflowRunId: null,
            },
            {
              name: 'lint',
              kind: 'CheckRun',
              status: 'COMPLETED',
              conclusion: 'SUCCESS',
              bucket: 'passing',
              url: 'https://github.com/acme/core-api/actions/runs/9001',
              description: null,
              startedAt: '2026-11-24T10:00:00.000Z',
              completedAt: '2026-11-24T10:02:00.000Z',
              checkRunId: 55503,
              workflowRunId: 9001,
            },
          ],
        };
        return new Response(JSON.stringify(detail), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      const base = makeSnapshot();
      const prs = base.pullRequests.map((p) =>
        p.key === 'acme/core-api#101' ? { ...p, headRefOid: headSha } : p,
      );
      return new Response(JSON.stringify({ ...base, pullRequests: prs }), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"rerun-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Only failing-CI PR #101 shows Re-run CI button on card
    expect(wrapper.findAll('.action-queue .rerun-btn')).toHaveLength(1);
    const cardRerunBtn = wrapper.find('.action-queue .rerun-btn');
    expect(cardRerunBtn.text()).toContain('Re-run CI');

    // Open inspector for #101 -> shows Checks header Re-run failed + per-job Re-run ONLY on Actions check (55501)
    await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
    await flushPromises();
    const inspector = wrapper.find('.inspector-dialog');
    expect(inspector.find('.checks-rerun-btn').text()).toContain('Re-run CI');
    const perJobButtons = inspector.findAll('.check-rerun-btn');
    expect(perJobButtons).toHaveLength(1);
    expect(perJobButtons[0]!.attributes('aria-label')).toBe('Re-run unit-tests');

    // Trigger per-job rerun -> sends { jobId: 55501 } and shows status note
    await perJobButtons[0]!.trigger('click');
    await flushPromises();
    expect(rerunCalls[0]).toEqual({
      url: '/api/pull/acme/core-api/101/rerun-failed',
      body: { jobId: 55501 },
    });
    expect(inspector.find('.rerun-status-note').text()).toContain(
      'Re-run requested for failed job.',
    );

    // Trigger card PR-wide Re-run CI -> sends { expectedHeadSha } and transitions card button to Queued
    await cardRerunBtn.trigger('click');
    await flushPromises();
    expect(rerunCalls[1]).toEqual({
      url: '/api/pull/acme/core-api/101/rerun-failed',
      body: { expectedHeadSha: headSha },
    });
    expect(cardRerunBtn.text()).toContain('Queued');
    expect(cardRerunBtn.attributes('aria-disabled')).toBe('true');

    // Error state on per-job rerun surfaces inline alert
    failNextRerun = true;
    await perJobButtons[0]!.trigger('click');
    await flushPromises();
    expect(wrapper.find('.pr-card .sync-error').text()).toContain('Actions write permission');

    wrapper.unmount();
  });

  it('loads inline CI failure logs and annotations on demand when expanding a failing check', async () => {
    let summaryFetchCount = 0;
    let failFirstSummary = true;

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url === '/api/pull/acme/core-api/101/checks/55501/summary?actions=1') {
        summaryFetchCount++;
        if (failFirstSummary) {
          failFirstSummary = false;
          return new Response(JSON.stringify({ error: 'Temporary GitHub 502' }), {
            status: 502,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            checkRunId: 55501,
            name: 'unit-tests',
            title: '1 spec failed',
            summary: 'Retry test timed out',
            annotations: [
              {
                path: 'src/retry.spec.ts',
                startLine: 18,
                endLine: 18,
                level: 'failure',
                title: 'Timeout',
                message: 'Exceeded 5000ms',
              },
            ],
            failedStep: 'Run npm run test',
            logExcerpt: 'FAIL src/retry.spec.ts\n##[error]Process completed with exit code 1.',
            logTruncated: true,
            logUnavailableReason: null,
            detailsUrl: 'https://github.com/acme/core-api/runs/55501',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url === '/api/pull/acme/core-api/101') {
        const detail: PrDetailResponse = {
          ...makeDetail(),
          checksTotalCount: 2,
          checks: [
            {
              name: 'unit-tests',
              kind: 'CheckRun',
              status: 'COMPLETED',
              conclusion: 'FAILURE',
              bucket: 'failing',
              url: 'https://github.com/acme/core-api/actions/runs/9001',
              description: null,
              startedAt: '2026-11-24T10:00:00.000Z',
              completedAt: '2026-11-24T10:05:00.000Z',
              checkRunId: 55501,
              workflowRunId: 9001,
            },
            {
              name: 'lint',
              kind: 'CheckRun',
              status: 'COMPLETED',
              conclusion: 'SUCCESS',
              bucket: 'passing',
              url: 'https://github.com/acme/core-api/actions/runs/9001',
              description: null,
              startedAt: '2026-11-24T10:00:00.000Z',
              completedAt: '2026-11-24T10:02:00.000Z',
              checkRunId: 55502,
              workflowRunId: 9001,
            },
          ],
        };
        return new Response(JSON.stringify(detail), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"summary-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Opening inspector does NOT eagerly fetch check summary
    await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
    await flushPromises();
    expect(summaryFetchCount).toBe(0);

    const inspector = wrapper.find('.inspector-dialog');
    const logsBtn = inspector.find('.check-logs-btn');
    expect(logsBtn.text()).toContain('Logs');

    // Expanding triggers on-demand fetch -> first attempt fails and renders Retry
    await logsBtn.trigger('click');
    await flushPromises();
    expect(summaryFetchCount).toBe(1);
    expect(inspector.find('.check-summary-error').text()).toContain('Temporary GitHub 502');

    // Clicking Retry loads annotations, failed step, and log excerpt
    await inspector.find('.check-summary-retry-btn').trigger('click');
    await flushPromises();
    expect(summaryFetchCount).toBe(2);
    expect(inspector.find('.check-failed-step').text()).toContain('Run npm run test');
    expect(inspector.find('.check-annotation-path').text()).toContain('src/retry.spec.ts:18');
    expect(inspector.find('.check-log-pre').text()).toContain('FAIL src/retry.spec.ts');

    // Collapse & re-expand uses client state without re-fetching
    await logsBtn.trigger('click');
    expect(inspector.find('.check-summary-panel').exists()).toBe(false);
    await logsBtn.trigger('click');
    await flushPromises();
    expect(summaryFetchCount).toBe(2);
    expect(inspector.find('.check-log-pre').text()).toContain('FAIL src/retry.spec.ts');

    wrapper.unmount();
  });

  it('supports pinning PRs to top, snoozing PRs out of NEEDS YOU into Inbox Zero, and revealing snoozed PRs', async () => {
    const saving = transitionPrTriageState(IDLE_PR_TRIAGE_STATE, {
      type: 'TRIAGE_REQUEST',
      action: 'pin',
    });
    expect(saving).toEqual({ status: 'saving', action: 'pin' });
    const failed = transitionPrTriageState(saving, {
      type: 'TRIAGE_FAILED',
      error: 'Disk write failed',
    });
    expect(failed).toEqual({ status: 'error', error: 'Disk write failed' });
    expect(
      transitionPrTriageState(
        transitionPrTriageState(failed, { type: 'TRIAGE_REQUEST', action: 'snooze' }),
        { type: 'TRIAGE_SUCCEEDED' },
      ),
    ).toEqual(IDLE_PR_TRIAGE_STATE);

    const triageCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/triage')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        triageCalls.push({ url, body });
        if (body.action === 'pin') {
          return new Response(
            JSON.stringify({
              ok: true,
              key: 'acme/web-app#202',
              triage: { pinned: true, pinnedAt: '2026-11-24T12:00:00.000Z', isSnoozed: false },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (body.action === 'snooze') {
          return new Response(
            JSON.stringify({
              ok: true,
              key: 'acme/core-api#101',
              triage: {
                pinned: false,
                isSnoozed: true,
                snoozedAt: '2026-11-24T12:00:00.000Z',
                snoozeCondition: body.condition,
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            key: 'acme/core-api#101',
            triage: { pinned: false, isSnoozed: false },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"triage-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Initially #101 is first, #202 is second
    expect(wrapper.findAll('.action-queue .pr-card-trigger')[0]!.attributes('data-pr-key')).toBe(
      'acme/core-api#101',
    );

    // Pin #202 -> floats to index 0 with pinned badge
    await wrapper.find('button[aria-label="Pin — acme/web-app#202"]').trigger('click');
    await flushPromises();
    expect(triageCalls[0]).toEqual({
      url: '/api/pull/acme/web-app/202/triage',
      body: { action: 'pin' },
    });
    expect(wrapper.findAll('.action-queue .pr-card-trigger')[0]!.attributes('data-pr-key')).toBe(
      'acme/web-app#202',
    );
    expect(wrapper.find('.pr-card.pinned').text()).toContain('pinned');

    // Snooze #101 (Needs You) -> closes parent More actions menu before opening Snooze popover,
    // then hides PR from queue and drops NEEDS YOU to 0 with +1 snoozed
    const card101 = wrapper
      .findAll('.action-queue .pr-card')
      .find((card) => card.find('[data-pr-key="acme/core-api#101"]').exists())!;
    const moreBtn101 = card101.find('.card-more-btn');
    await moreBtn101.trigger('click');
    expect(moreBtn101.attributes('aria-expanded')).toBe('true');
    await card101.find('button[aria-label="Snooze — acme/core-api#101"]').trigger('click');
    await flushPromises();
    expect(moreBtn101.attributes('aria-expanded')).toBe('false');
    const nextPushOption = card101
      .findAll('.snooze-picker-popover .picker-item')
      .find((item) => item.text().includes('Until next push'));
    expect(nextPushOption).toBeTruthy();
    await nextPushOption!.trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-pr-key="acme/core-api#101"]').exists()).toBe(false);
    const needsYouTile = wrapper.findAll('.kpi-tile')[0]!;
    expect(needsYouTile.find('.kpi-value').text()).toBe('0');
    expect(needsYouTile.text()).toContain('+1 snoozed');

    // Click NEEDS YOU tile -> shows Inbox Zero with Show 1 snoozed action
    await needsYouTile.trigger('click');
    await flushPromises();
    expect(wrapper.find('.empty-state.inbox-zero').text()).toContain('Inbox Zero');
    const showSnoozedBtn = wrapper
      .findAll('.empty-action-btn')
      .find((b) => b.text().includes('Show 1 snoozed'));
    expect(showSnoozedBtn).toBeTruthy();

    // Reveal snoozed PRs -> #101 reappears with snoozed badge
    await showSnoozedBtn!.trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-pr-key="acme/core-api#101"]').exists()).toBe(true);
    expect(wrapper.find('.pr-card.snoozed').text()).toContain('snoozed · next push');

    wrapper.unmount();
  });

  it('shows an undo toast after snoozing a PR and restores it on undo', async () => {
    const triageCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/triage')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        triageCalls.push({ url, body });
        if (body.action === 'snooze') {
          return new Response(
            JSON.stringify({
              ok: true,
              key: 'acme/core-api#101',
              triage: {
                pinned: false,
                isSnoozed: true,
                snoozedAt: '2026-11-24T12:00:00.000Z',
                snoozeCondition: body.condition,
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            key: 'acme/core-api#101',
            triage: { pinned: false, isSnoozed: false },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"undo-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Snooze #101 via the card menu -> Until next push
    const card101 = wrapper
      .findAll('.action-queue .pr-card')
      .find((card) => card.find('[data-pr-key="acme/core-api#101"]').exists())!;
    await card101.find('.card-more-btn').trigger('click');
    await card101.find('button[aria-label="Snooze — acme/core-api#101"]').trigger('click');
    await flushPromises();
    const nextPushOption = card101
      .findAll('.snooze-picker-popover .picker-item')
      .find((item) => item.text().includes('Until next push'));
    expect(nextPushOption).toBeTruthy();
    await nextPushOption!.trigger('click');
    await flushPromises();

    // The toast offers Undo and the PR leaves the queue
    const toast = wrapper.find('.toast-stack');
    expect(toast.text()).toContain('Snoozed acme/core-api#101.');
    expect(toast.find('.toast-action-btn').text()).toBe('Undo');
    expect(wrapper.find('[data-pr-key="acme/core-api#101"]').exists()).toBe(false);

    // Undo unsnoozes with the same triage round trip and re-lists the PR
    await toast.find('.toast-action-btn').trigger('click');
    await flushPromises();
    expect(triageCalls[0]!.body.action).toBe('snooze');
    expect(triageCalls[0]!.body.condition).toMatchObject({
      kind: 'until-push',
      headRefOid: 'oid-101',
    });
    expect(triageCalls[1]!.body.action).toBe('unsnooze');
    expect(wrapper.find('[data-pr-key="acme/core-api#101"]').exists()).toBe(true);
    expect(wrapper.find('.toast-stack .toast').exists()).toBe(false);

    wrapper.unmount();
  });

  it('supports unresolved thread badges, inline reply/resolve, and two-step quick review in inspector', async () => {
    const submitting = transitionPrReviewSubmitState(IDLE_PR_REVIEW_SUBMIT_STATE, {
      type: 'SUBMIT_REQUEST',
      event: 'APPROVE',
    });
    expect(submitting).toEqual({ status: 'submitting', event: 'APPROVE' });
    const submitted = transitionPrReviewSubmitState(submitting, {
      type: 'SUBMIT_SUCCEEDED',
      event: 'APPROVE',
      message: 'Approved pull request.',
    });
    expect(submitted).toEqual({
      status: 'submitted',
      event: 'APPROVE',
      message: 'Approved pull request.',
    });

    const reviewPosts: Array<Record<string, unknown>> = [];
    const replyPosts: Array<Record<string, unknown>> = [];
    const resolvePosts: Array<Record<string, unknown>> = [];

    const teammatePr = makePrView({
      key: 'acme/web-app#505',
      repo: 'web-app',
      repository: 'acme/web-app',
      number: 505,
      title: 'feat: teammate review target',
      author: 'ana',
      sources: ['review-requested'],
      bucket: 'needs-me',
      myAction: 'review',
      unresolvedThreadCount: 1,
    });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url === '/api/pull/acme/web-app/505/review') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        reviewPosts.push(body);
        return new Response(JSON.stringify({ ok: true, event: body.event, state: 'APPROVED' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (url === '/api/pull/acme/web-app/505/threads/PRRT_1/reply') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        replyPosts.push(body);
        return new Response(
          JSON.stringify({
            ok: true,
            threadId: 'PRRT_1',
            comment: {
              id: 'PRRC_2',
              author: 'vampaz',
              bodyExcerpt: String(body.body),
              bodyHtml: `<p>${String(body.body)}</p>`,
              createdAt: '2026-11-24T12:00:00.000Z',
              url: null,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url === '/api/pull/acme/web-app/505/threads/PRRT_1/resolve') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        resolvePosts.push(body);
        return new Response(
          JSON.stringify({ ok: true, threadId: 'PRRT_1', isResolved: Boolean(body.resolved) }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url === '/api/pull/acme/web-app/505') {
        const detail: PrDetailResponse = {
          ...makeDetail(),
          key: 'acme/web-app#505',
          repo: 'web-app',
          number: 505,
          title: teammatePr.title,
          reviewThreads: [
            {
              id: 'PRRT_1',
              isResolved: false,
              isOutdated: false,
              path: 'src/auth.ts',
              line: 42,
              originalLine: 42,
              comments: [
                {
                  id: 'PRRC_1',
                  author: 'leo',
                  bodyExcerpt: 'Should we validate expiry here?',
                  bodyHtml: '<p>Should we validate expiry here?</p>',
                  createdAt: '2026-11-24T10:00:00.000Z',
                  url: 'https://github.com/acme/web-app/pull/505#discussion_r1',
                },
              ],
            },
          ],
        };
        return new Response(JSON.stringify(detail), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (url === '/api/pull/acme/core-api/101') {
        return new Response(JSON.stringify(makeDetail()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      const base = makeSnapshot();
      return new Response(
        JSON.stringify({ ...base, pullRequests: [teammatePr, ...base.pullRequests] }),
        { status: 200, headers: { 'content-type': 'application/json', etag: '"rev-1"' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Card shows "1 unresolved" badge
    const card505 = wrapper.find('[data-pr-key="acme/web-app#505"]');
    expect(card505.text()).toContain('1 unresolved');

    // Own PR #101 hides Approve / Request changes, keeps Comment
    await wrapper.find('[data-pr-key="acme/core-api#101"]').trigger('click');
    await flushPromises();
    const inspector = wrapper.find('.inspector-dialog');
    expect(inspector.find('.qr-approve-btn').exists()).toBe(false);
    expect(inspector.find('.qr-changes-btn').exists()).toBe(false);
    expect(inspector.find('.quick-review-triggers').text()).toContain('Comment');

    // Open teammate PR #505 -> Approve uses inline two-step confirmation
    await card505.trigger('click');
    await flushPromises();
    await inspector.find('.qr-approve-btn').trigger('click');
    expect(reviewPosts).toHaveLength(0);
    await inspector.find('.qr-submit-approve').trigger('click');
    await flushPromises();
    expect(reviewPosts).toEqual([{ event: 'APPROVE' }]);

    // Reply and resolve thread PRRT_1
    const replyBtn = inspector.findAll('.thread-action-btn').find((b) => b.text() === 'Reply')!;
    await replyBtn.trigger('click');
    await inspector.find('#reply-PRRT_1').setValue('Good catch, handled.');
    await inspector.find('.thread-reply-form .qr-submit-btn').trigger('click');
    await flushPromises();
    expect(replyPosts).toEqual([{ body: 'Good catch, handled.' }]);

    const resolveBtn = inspector.findAll('.thread-action-btn').find((b) => b.text() === 'Resolve')!;
    await resolveBtn.trigger('click');
    await flushPromises();
    expect(resolvePosts).toEqual([{ resolved: true }]);
    expect(card505.text()).not.toContain('1 unresolved');

    wrapper.unmount();
  });

  it('supports Cmd+K command palette, multi-select bulk actions (excluding merge), and saved presets', async () => {
    const savedPresetStore: Array<{
      id: string;
      name: string;
      filters: Record<string, unknown>;
      createdAt: string;
    }> = [];
    const pinKeys: string[] = [];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/presets' && method === 'GET') {
        return new Response(JSON.stringify({ presets: savedPresetStore }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/presets' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          name: string;
          filters: Record<string, unknown>;
        };
        const preset = {
          id: `preset-${savedPresetStore.length + 1}`,
          name: body.name,
          filters: body.filters,
          createdAt: '2026-11-24T12:00:00.000Z',
        };
        savedPresetStore.push(preset);
        return new Response(JSON.stringify({ preset, presets: [...savedPresetStore] }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/triage') && method === 'POST') {
        const match = /^\/api\/pull\/([^/]+)\/([^/]+)\/(\d+)\/triage$/.exec(url);
        const key = `${match![1]}/${match![2]}#${match![3]}`;
        pinKeys.push(key);
        return new Response(
          JSON.stringify({
            ok: true,
            key,
            triage: { pinned: true, pinnedAt: '2026-11-24T12:00:00.000Z', isSnoozed: false },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"palette-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Open Command Palette via Meta+K and apply built-in "Stale > 3d" preset
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
    await flushPromises();
    const palette = wrapper.find('.command-palette-dialog');
    expect(palette.attributes('open')).toBeDefined();

    await palette.find('.palette-input').setValue('Stale');
    await flushPromises();
    const staleOption = palette.findAll('.palette-option')[0]!;
    expect(staleOption.text()).toContain('Stale > 3d');
    await staleOption.trigger('click');
    await flushPromises();

    // Only #303 (idleDays: 5) matches Stale > 3d
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);
    expect(wrapper.find('.action-queue .pr-card').text()).toContain('acme/worker#303');

    // Save current Stale > 3d view as a named preset
    await wrapper.find('.preset-trigger').trigger('click');
    await flushPromises();
    await wrapper.find('.save-preset-input').setValue('My Stale Watch');
    await wrapper.find('.save-preset-form').trigger('submit');
    await flushPromises();
    expect(savedPresetStore).toHaveLength(1);
    expect(wrapper.find('.preset-picker-popover').text()).toContain('My Stale Watch');

    // Clear filters -> select two PRs -> BulkActionBar appears with NO bulk merge button
    await wrapper.find('.clear-btn').trigger('click');
    await flushPromises();
    const checkboxes = wrapper.findAll('.pr-select-checkbox');
    await checkboxes[0]!.trigger('click');
    await checkboxes[1]!.trigger('click');
    await flushPromises();

    const bulkBar = wrapper.find('.bulk-action-bar');
    expect(bulkBar.exists()).toBe(true);
    expect(bulkBar.text()).toContain('2 selected');
    expect(bulkBar.text()).not.toContain('Merge');
    expect(bulkBar.text()).not.toContain('Squash');

    // Bulk Pin runs on both selected PRs and completes cleanly
    const bulkPinBtn = bulkBar.findAll('.bulk-btn').find((b) => b.text().includes('Pin'))!;
    await bulkPinBtn.trigger('click');
    await flushPromises();
    expect(pinKeys).toHaveLength(2);
    expect(wrapper.find('.bulk-done-row').text()).toContain('2 succeeded');

    wrapper.unmount();
  });

  it('shows a pre-flight eligibility summary for mixed bulk selections', async () => {
    const snap = makeSnapshot();
    snap.pullRequests[0] = {
      ...snap.pullRequests[0]!,
      merge: { state: 'behind', source: 'fresh', checkedAt: '2026-11-24T12:00:00.000Z' },
    };
    const syncCalls: string[] = [];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      if (url.endsWith('/update-branch') && method === 'POST') {
        const match = /^\/api\/pull\/([^/]+)\/([^/]+)\/(\d+)\/update-branch$/.exec(url);
        syncCalls.push(`${match![1]}/${match![2]}#${match![3]}`);
        return new Response(
          JSON.stringify({ ok: true, message: 'Updating pull request branch.' }),
          {
            status: 202,
            headers: { 'content-type': 'application/json' },
          },
        );
      }

      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"preflight-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Select #101 (behind) and #202 (clean): only one PR is eligible for sync
    await wrapper
      .find('.pr-select-checkbox[aria-label="Select acme/core-api#101 for bulk action"]')
      .trigger('click');
    await wrapper
      .find('.pr-select-checkbox[aria-label="Select acme/web-app#202 for bulk action"]')
      .trigger('click');
    await flushPromises();

    const bulkBar = wrapper.find('.bulk-action-bar');
    const syncBtn = bulkBar.findAll('.bulk-btn').find((b) => b.text().includes('Sync behind'))!;
    expect(syncBtn.text()).toContain('Sync behind (1)');
    await syncBtn.trigger('click');
    await flushPromises();

    // The pre-flight summary replaces the selection row before anything runs
    const preflightRow = bulkBar.find('.bulk-preflight-row');
    expect(preflightRow.exists()).toBe(true);
    expect(preflightRow.text()).toMatch(/Sync behind/);
    expect(preflightRow.text()).toMatch(/1\s+of\s+2\s+selected/);
    expect(preflightRow.text()).toMatch(/1 already up to date/);
    expect(syncCalls).toHaveLength(0);

    // Cancel returns to the selection row without running
    const cancelBtn = preflightRow.findAll('.bulk-btn').find((b) => b.text().includes('Cancel'))!;
    await cancelBtn.trigger('click');
    await flushPromises();
    expect(bulkBar.find('.bulk-preflight-row').exists()).toBe(false);
    expect(bulkBar.text()).toContain('2 selected');

    // Starting it syncs only the eligible PR
    await bulkBar
      .findAll('.bulk-btn')
      .find((b) => b.text().includes('Sync behind'))!
      .trigger('click');
    await flushPromises();
    const startBtn = bulkBar
      .find('.bulk-preflight-row')
      .findAll('.bulk-btn')
      .find((b) => b.text().includes('Start'))!;
    await startBtn.trigger('click');
    await flushPromises();
    expect(syncCalls).toEqual(['acme/core-api#101']);
    expect(bulkBar.find('.bulk-done-row').text()).toContain('1 succeeded');

    wrapper.unmount();
  });

  it('lists every failed bulk item and retries them', async () => {
    let fail202 = true;
    const triageCalls: string[] = [];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      if (url.endsWith('/triage') && method === 'POST') {
        const match = /^\/api\/pull\/([^/]+)\/([^/]+)\/(\d+)\/triage$/.exec(url);
        const key = `${match![1]}/${match![2]}#${match![3]}`;
        triageCalls.push(key);
        if (key === 'acme/web-app#202' && fail202) {
          return new Response(JSON.stringify({ error: 'GitHub rate limit exceeded' }), {
            status: 429,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            ok: true,
            key,
            triage: { pinned: true, pinnedAt: '2026-11-24T12:00:00.000Z', isSnoozed: false },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"bulk-fail-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Pin both selected PRs; #202 fails with a rate limit while #101 succeeds
    await wrapper
      .find('.pr-select-checkbox[aria-label="Select acme/core-api#101 for bulk action"]')
      .trigger('click');
    await wrapper
      .find('.pr-select-checkbox[aria-label="Select acme/web-app#202 for bulk action"]')
      .trigger('click');
    await flushPromises();

    const bulkBar = wrapper.find('.bulk-action-bar');
    await bulkBar
      .findAll('.bulk-btn')
      .find((b) => b.text().includes('Pin'))!
      .trigger('click');
    await flushPromises();

    const doneRow = bulkBar.find('.bulk-done-row');
    expect(doneRow.text()).toContain('1 succeeded');
    expect(doneRow.text()).toContain('1 failed');

    // The full failure list is expandable instead of first-error-only
    expect(doneRow.find('.bulk-failure-list').exists()).toBe(false);
    await doneRow
      .findAll('button')
      .find((b) => b.text().includes('Show 1 failure'))!
      .trigger('click');
    await flushPromises();
    const failureList = doneRow.find('.bulk-failure-list');
    expect(failureList.text()).toContain('acme/web-app#202');
    expect(failureList.text()).toContain('GitHub rate limit exceeded');

    // Retry re-runs only the failed PR, which now succeeds
    fail202 = false;
    await doneRow
      .findAll('button')
      .find((b) => b.text().includes('Retry failed'))!
      .trigger('click');
    await flushPromises();
    expect(triageCalls).toHaveLength(3);
    expect(triageCalls.filter((key) => key === 'acme/web-app#202')).toHaveLength(2);
    expect(triageCalls.filter((key) => key === 'acme/core-api#101')).toHaveLength(1);
    expect(bulkBar.find('.bulk-done-row').text()).toContain('1 succeeded');
    expect(bulkBar.find('.bulk-done-row').text()).not.toContain('failed');

    wrapper.unmount();
  });

  it('blocks bulk pre-flight Start after read-only is enabled', async () => {
    const snap = makeSnapshot();
    snap.pullRequests[0] = {
      ...snap.pullRequests[0]!,
      merge: { state: 'behind', source: 'fresh', checkedAt: '2026-11-24T12:00:00.000Z' },
    };
    const syncCalls: string[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/update-branch') && (init?.method ?? 'GET') === 'POST') {
        syncCalls.push(url);
        return new Response(JSON.stringify({ ok: true }), { status: 202 });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"preflight-readonly-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    await wrapper
      .find('.pr-select-checkbox[aria-label="Select acme/core-api#101 for bulk action"]')
      .trigger('click');
    await wrapper
      .find('.pr-select-checkbox[aria-label="Select acme/web-app#202 for bulk action"]')
      .trigger('click');
    await flushPromises();

    const bulkBar = wrapper.find('.bulk-action-bar');
    await bulkBar
      .findAll('.bulk-btn')
      .find((b) => b.text().includes('Sync behind'))!
      .trigger('click');
    await flushPromises();
    expect(bulkBar.find('.bulk-preflight-row').exists()).toBe(true);

    await wrapper.find('.read-only-btn').trigger('click');
    await flushPromises();

    const start = bulkBar
      .find('.bulk-preflight-row')
      .findAll('.bulk-btn')
      .find((b) => b.text().includes('Start'))!;
    expect(start.attributes('disabled')).toBeDefined();
    await start.trigger('click');
    await flushPromises();
    expect(syncCalls).toHaveLength(0);

    wrapper.unmount();
  });

  it('blocks retry failed after read-only is enabled', async () => {
    let fail202 = true;
    const triageCalls: string[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/triage') && (init?.method ?? 'GET') === 'POST') {
        const match = /^\/api\/pull\/([^/]+)\/([^/]+)\/(\d+)\/triage$/.exec(url);
        const key = `${match![1]}/${match![2]}#${match![3]}`;
        triageCalls.push(key);
        if (key === 'acme/web-app#202' && fail202) {
          return new Response(JSON.stringify({ error: 'GitHub rate limit exceeded' }), {
            status: 429,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            ok: true,
            key,
            triage: { pinned: true, pinnedAt: '2026-11-24T12:00:00.000Z', isSnoozed: false },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"bulk-readonly-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    await wrapper
      .find('.pr-select-checkbox[aria-label="Select acme/core-api#101 for bulk action"]')
      .trigger('click');
    await wrapper
      .find('.pr-select-checkbox[aria-label="Select acme/web-app#202 for bulk action"]')
      .trigger('click');
    await flushPromises();

    const bulkBar = wrapper.find('.bulk-action-bar');
    await bulkBar
      .findAll('.bulk-btn')
      .find((b) => b.text().includes('Pin'))!
      .trigger('click');
    await flushPromises();
    expect(bulkBar.find('.bulk-done-row').text()).toContain('1 failed');
    expect(triageCalls).toHaveLength(2);

    await wrapper.find('.read-only-btn').trigger('click');
    await flushPromises();

    const retry = bulkBar
      .find('.bulk-done-row')
      .findAll('button')
      .find((b) => b.text().includes('Retry failed'))!;
    expect(retry.attributes('disabled')).toBeDefined();
    await retry.trigger('click');
    await flushPromises();
    expect(triageCalls).toHaveLength(2);

    // Retrying while writable still works once read-only is disabled again.
    fail202 = false;
    await wrapper.find('.read-only-btn').trigger('click');
    await flushPromises();
    await retry.trigger('click');
    await flushPromises();
    expect(triageCalls.filter((key) => key === 'acme/web-app#202')).toHaveLength(2);

    wrapper.unmount();
  });

  it('opens the inspector when clicking anywhere on a PR card surface without double-triggering on buttons', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/pull/acme/core-api/101') {
        return new Response(JSON.stringify(makeDetail()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"card-click-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const firstCard = wrapper.find('.action-queue .pr-card');
    expect(wrapper.find('.inspector-dialog').classes()).not.toContain('open');

    // Clicking the checkbox does NOT open the inspector
    await firstCard.find('.pr-select-checkbox').trigger('click');
    await flushPromises();
    expect(wrapper.find('.inspector-dialog').classes()).not.toContain('open');

    // Clicking non-button card surface (e.g. spacer in action bar) DOES open the inspector
    await firstCard.find('.pr-actions-spacer').trigger('click');
    await flushPromises();
    expect(wrapper.find('.inspector-dialog').classes()).toContain('open');
    expect(wrapper.find('.inspector-dialog').text()).toContain('acme/core-api#101');

    wrapper.unmount();
  });

  it('displays shared CI outage banner, badges affected cards, filters affected PRs, supports dismiss, and resurfaces when the affected set changes', async () => {
    const snap = makeSnapshot({
      ciOutages: [
        {
          id: 'acme/core-api::e2e-suite',
          repository: 'acme/core-api',
          checkName: 'e2e-suite',
          affectedCount: 3,
          affectedPrKeys: ['acme/core-api#101', 'acme/core-api#102', 'acme/core-api#103'],
          authors: ['vampaz', 'ana', 'leo'],
          sampleUrl: 'https://github.com/acme/core-api/runs/1',
        },
      ],
    });
    // Ensure #101's failing check matches e2e-suite
    snap.pullRequests[0]!.ci.failing = [
      { name: 'e2e-suite', url: 'https://github.com/acme/core-api/runs/1' },
    ];
    const snapExpanded = makeSnapshot({
      ciOutages: [
        {
          id: 'acme/core-api::e2e-suite',
          repository: 'acme/core-api',
          checkName: 'e2e-suite',
          affectedCount: 4,
          affectedPrKeys: [
            'acme/core-api#101',
            'acme/core-api#102',
            'acme/core-api#103',
            'acme/web-app#202',
          ],
          authors: ['vampaz', 'ana', 'leo'],
          sampleUrl: 'https://github.com/acme/core-api/runs/1',
        },
      ],
    });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/refresh') {
        return new Response(JSON.stringify(snapExpanded), {
          status: 200,
          headers: { 'content-type': 'application/json', etag: '"outage-2"' },
        });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"outage-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const banner = wrapper.find('.outage-strip');
    expect(banner.exists()).toBe(true);
    expect(banner.text()).toContain('e2e-suite');
    expect(banner.text()).toContain('acme/core-api');

    // Affected card shows 'shared CI' badge
    expect(wrapper.find('.action-queue .pr-card').text()).toContain('shared CI');

    // Clicking 'Filter affected' filters queue to matching failing PRs
    await banner.find('.outage-action-btn.primary').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.action-queue .pr-card')).toHaveLength(1);
    expect(wrapper.find('.action-queue .pr-card').text()).toContain('acme/core-api#101');

    // Dismissing hides the visible row but keeps a muted dismissed note with Show
    await banner.find('.outage-dismiss-btn').trigger('click');
    await flushPromises();
    const dismissedNote = wrapper.find('.outage-row-dismissed');
    expect(dismissedNote.exists()).toBe(true);
    expect(dismissedNote.text()).toContain('Dismissed');
    expect(dismissedNote.text()).toContain('3');
    expect(wrapper.find('.outage-dismiss-btn').exists()).toBe(false);

    // Show restores the outage row and removes the dismissed note
    await dismissedNote.find('.outage-action-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.outage-row-dismissed').exists()).toBe(false);
    expect(wrapper.find('.outage-strip').text()).toContain('e2e-suite');

    // Dismiss again, then a refresh whose affected-PR set changed resurfaces the
    // outage: the new signature key no longer matches the dismissed one.
    await wrapper.find('.outage-dismiss-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.outage-row-dismissed').exists()).toBe(true);

    await wrapper.find('.refresh-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.outage-row-dismissed').exists()).toBe(false);
    expect(wrapper.find('.outage-strip').text()).toContain('e2e-suite');

    wrapper.unmount();
  });

  it('shows a failed queue state with Retry when the first snapshot load fails, and recovers', async () => {
    const snap = makeSnapshot();
    let snapshotCalls = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('/api/refresh')) {
        return new Response(JSON.stringify(snap), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      snapshotCalls += 1;
      if (snapshotCalls === 1) {
        return new Response(JSON.stringify({ error: 'boom' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const failed = wrapper.find('.queue-failed');
    expect(failed.exists()).toBe(true);
    expect(failed.text()).toContain("Couldn't load the action queue.");
    expect(failed.text()).toContain('ghcc server error (HTTP 500).');
    expect(wrapper.find('.warning-strip').text()).toContain('Server Error');
    expect(wrapper.find('.action-queue .pr-card').exists()).toBe(false);

    await failed.find('.empty-action-btn').trigger('click');
    await flushPromises();

    expect(wrapper.find('.queue-failed').exists()).toBe(false);
    expect(wrapper.findAll('.action-queue .pr-card').length).toBeGreaterThan(0);
    expect(wrapper.find('.warning-strip').exists()).toBe(false);

    wrapper.unmount();
  });

  it('labels a 429 snapshot response as rate limited in the warning strip', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'rate limited' }), {
        status: 429,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    expect(wrapper.find('.warning-strip').text()).toContain('Rate Limited');
    expect(wrapper.find('.queue-failed').text()).toContain('GitHub rate limit reached');

    wrapper.unmount();
  });

  it('badges flaky CI on PR cards and individual flaky checks inside the inspector', async () => {
    const snap = makeSnapshot({
      flakyChecks: [
        {
          repository: 'acme/core-api',
          checkName: 'ci / unit',
          flakeCount: 3,
          lastFlakedAt: '2026-11-27T11:00:00Z',
        },
      ],
    });
    snap.pullRequests[0]!.ci.flakyChecks = ['ci / unit'];

    const detail = {
      ...makeDetail(),
      checks: [
        {
          name: 'ci / unit',
          kind: 'CheckRun' as const,
          status: 'COMPLETED',
          conclusion: 'FAILURE',
          bucket: 'failing' as const,
          url: 'https://github.com/acme/core-api/runs/42',
          description: null,
          startedAt: null,
          completedAt: null,
          checkRunId: 42,
          workflowRunId: 7,
        },
      ],
    };

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/pull/acme/core-api/101') {
        return new Response(JSON.stringify(detail), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"flaky-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const firstCard = wrapper.find('.action-queue .pr-card');
    expect(firstCard.text()).toContain('flaky CI');

    await firstCard.find('.pr-card-trigger').trigger('click');
    await flushPromises();

    const inspector = wrapper.find('.inspector-dialog');
    expect(inspector.text()).toContain('flaky · 3×');

    wrapper.unmount();
  });

  it('groups related cross-repo PRs by mission, links siblings in inspector, and warns on merge order', async () => {
    const baseSnap = makeSnapshot();
    const prFe = {
      ...baseSnap.pullRequests[0]!,
      key: 'acme/frontend#101',
      repo: 'frontend',
      repository: 'acme/frontend',
      title: 'fix: sso ui [SEC-16]',
      bucket: 'ready' as const,
      mission: {
        id: 'ticket:SEC-16',
        label: 'SEC-16',
        ticketKeys: ['SEC-16'],
        peerCount: 1,
        mergeOrder: 1,
        mergeTotal: 2,
      },
    };
    const prBe = {
      ...baseSnap.pullRequests[1]!,
      key: 'acme/backend#202',
      repo: 'backend',
      repository: 'acme/backend',
      title: 'fix: sso api [SEC-16]',
      mission: {
        id: 'ticket:SEC-16',
        label: 'SEC-16',
        ticketKeys: ['SEC-16'],
        peerCount: 1,
        blockedByKeys: ['acme/frontend#101'],
        mergeOrder: 2,
        mergeTotal: 2,
      },
    };
    const snap = makeSnapshot({
      pullRequests: [prFe, prBe, baseSnap.pullRequests[2]!],
      missions: [
        {
          id: 'ticket:SEC-16',
          label: 'SEC-16',
          ticketKeys: ['SEC-16'],
          prKeys: ['acme/frontend#101', 'acme/backend#202'],
          repositories: ['acme/backend', 'acme/frontend'],
          readyCount: 1,
          totalCount: 2,
          hasStack: false,
          hasCrossRepo: true,
          dependencyNotes: ['#202 waits on #101 (Depends on FE)'],
        },
      ],
    });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('/api/pull/')) {
        return new Response(JSON.stringify(makeDetail()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"mission-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Toggle Missions grouping
    const missionBtn = wrapper.find('.mission-toggle-btn');
    expect(missionBtn.exists()).toBe(true);
    expect(missionBtn.text()).toContain('Group by mission');
    await missionBtn.trigger('click');
    await flushPromises();

    const missionGroup = wrapper.find('.mission-group-card');
    expect(missionGroup.exists()).toBe(true);
    expect(missionGroup.text()).toContain('SEC-16');
    expect(missionGroup.text()).toContain('cross-repo');
    expect(missionGroup.text()).toContain('#202 waits on #101');

    // Clicking #202 opens inspector with Mission siblings list
    const beCard = missionGroup.findAll('.pr-card')[1]!;
    await beCard.find('.pr-card-trigger').trigger('click');
    await flushPromises();

    const inspector = wrapper.find('.inspector-dialog');
    expect(inspector.find('.mission-detail-section').exists()).toBe(true);
    expect(inspector.findAll('.mission-sibling-btn')).toHaveLength(2);

    // Opening MergeConfirmDialog on #202 warns that #101 is still open
    await beCard.find('.merge-main-btn').trigger('click');
    await flushPromises();
    const mergeDialog = wrapper.find('.merge-confirm-dialog');
    expect(mergeDialog.text()).toContain('Dependency order notice');
    expect(mergeDialog.text()).toContain('acme/frontend#101');

    await mergeDialog.find('.merge-cancel-btn').trigger('click');
    await flushPromises();

    // Unselecting acme/backend scopes the mission group and siblings to visible repositories
    await wrapper.find('.repo-picker-trigger').trigger('click');
    const backendRow = wrapper.findAll('.repo-row').find((row) => row.text().includes('backend'))!;
    await backendRow.find('input[type="checkbox"]').setValue(false);
    await flushPromises();

    const scopedGroup = wrapper.find('.mission-group-card');
    expect(scopedGroup.findAll('.pr-card')).toHaveLength(1);
    expect(scopedGroup.text()).toContain('acme/frontend#101');
    expect(scopedGroup.text()).not.toContain('acme/backend#202');
    expect(scopedGroup.text()).toContain('1/1 ready');

    await scopedGroup.find('.pr-card-trigger').trigger('click');
    await flushPromises();
    expect(wrapper.find('.inspector-dialog').text()).toContain('acme/frontend#101');
    expect(wrapper.find('.mission-detail-section').exists()).toBe(false);

    wrapper.unmount();
  });

  it('surfaces blast-radius file overlaps on cards, in the inspector, and in MergeConfirmDialog', async () => {
    const snap = makeSnapshot();
    snap.pullRequests[0]!.overlaps = [
      {
        prKey: 'acme/web-app#202',
        number: 202,
        title: 'feat: dark theme tokens',
        author: 'vampaz',
        isDraft: false,
        sharedFiles: ['src/auth.ts', 'src/session.ts'],
        sharedCount: 2,
      },
    ];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('/api/pull/')) {
        return new Response(JSON.stringify(makeDetail()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"overlap-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const firstCard = wrapper.find('.action-queue .pr-card');
    expect(firstCard.text()).toContain('1 overlap');

    await firstCard.find('.pr-card-trigger').trigger('click');
    await flushPromises();
    const inspector = wrapper.find('.inspector-dialog');
    expect(inspector.find('.overlap-detail-section').exists()).toBe(true);
    expect(inspector.text()).toContain('src/auth.ts');
    expect(inspector.text()).toContain('#202');

    await firstCard.find('button[aria-label="More actions — acme/core-api#101"]').trigger('click');
    await firstCard.find('button[aria-label="Squash — acme/core-api#101"]').trigger('click');
    await flushPromises();
    const mergeDialog = wrapper.find('.merge-confirm-dialog');
    expect(mergeDialog.text()).toContain('File overlaps');
    expect(mergeDialog.text()).toContain('src/auth.ts');

    wrapper.unmount();
  });

  it('scopes recent changes, CI outages, and commands to selected repositories', async () => {
    const outages = [
      {
        id: 'acme/core-api::unit-tests',
        repository: 'acme/core-api',
        checkName: 'unit-tests',
        affectedCount: 3,
        affectedPrKeys: ['acme/core-api#101', 'acme/core-api#105', 'acme/core-api#109'],
        authors: ['ana', 'leo', 'vampaz'],
        sampleUrl: 'https://github.com/acme/core-api/actions/1',
      },
      {
        id: 'acme/web-app::e2e-suite',
        repository: 'acme/web-app',
        checkName: 'e2e-suite',
        affectedCount: 3,
        affectedPrKeys: ['acme/web-app#202', 'acme/web-app#203', 'acme/web-app#204'],
        authors: ['ana', 'leo', 'vampaz'],
        sampleUrl: null,
      },
    ];
    const snap1 = makeSnapshot({ fetchedAt: '2026-11-29T10:00:00Z', ciOutages: outages });
    const snap2 = makeSnapshot({
      fetchedAt: '2026-11-29T10:01:00Z',
      ciOutages: outages,
      pullRequests: snap1.pullRequests.map((pr) =>
        pr.key === 'acme/web-app#202'
          ? {
              ...pr,
              bucket: 'needs-me' as const,
              blockers: ['ci-failing' as const],
              ci: {
                state: 'failing' as const,
                passing: 2,
                failing: [{ name: 'e2e', url: 'https://github.com/acme/web-app/actions/2' }],
                pending: 0,
                hiddenCount: 0,
              },
            }
          : pr,
      ),
    });

    let call = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), { status: 200 });
      }
      if (url === '/api/refresh') {
        return new Response(JSON.stringify(snap2), {
          status: 200,
          headers: { 'content-type': 'application/json', etag: '"scope-2"' },
        });
      }
      call++;
      return new Response(JSON.stringify(call === 1 ? snap1 : snap2), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: `"scope-${call}"` },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const outageStrip = wrapper.find('.outage-strip');
    expect(outageStrip.text()).toContain('acme/core-api');
    expect(outageStrip.text()).toContain('acme/web-app');

    await wrapper.find('.refresh-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.recent-changes-strip').text()).toContain('CI failed on acme/web-app#202');

    // Unchecking acme/web-app hides its outage and its recent change everywhere
    await wrapper.find('.repo-picker-trigger').trigger('click');
    const webAppRow = wrapper.findAll('.repo-row').find((row) => row.text().includes('web-app'))!;
    await webAppRow.find('input[type="checkbox"]').setValue(false);
    await flushPromises();

    expect(wrapper.find('.outage-strip').text()).toContain('acme/core-api');
    expect(wrapper.find('.outage-strip').text()).not.toContain('acme/web-app');
    expect(wrapper.find('.recent-changes-strip').exists()).toBe(false);

    await wrapper.find('.palette-trigger-btn').trigger('click');
    await flushPromises();
    const palette = wrapper.find('.command-palette-dialog');
    expect(palette.text()).toContain('core-api#101');
    expect(palette.text()).not.toContain('web-app#202');

    wrapper.unmount();
  });

  it('tracks what just changed across consecutive snapshots and clears cleanly', async () => {
    const snap1 = makeSnapshot({ fetchedAt: '2026-11-29T10:00:00Z' });
    const snap2 = makeSnapshot({
      fetchedAt: '2026-11-29T10:01:00Z',
      pullRequests: snap1.pullRequests.map((pr) => {
        if (pr.key === 'acme/core-api#101') {
          return {
            ...pr,
            bucket: 'ready' as const,
            blockers: [],
            ci: { state: 'passing' as const, passing: 3, failing: [], pending: 0, hiddenCount: 0 },
            review: {
              decision: 'approved' as const,
              approvals: ['ana'],
              changesRequested: [],
              pending: [],
            },
            merge: { state: 'clean' as const, source: 'fresh' as const },
          };
        }
        if (pr.key === 'acme/web-app#202') {
          return {
            ...pr,
            bucket: 'needs-me' as const,
            blockers: ['ci-failing' as const],
            ci: {
              state: 'failing' as const,
              passing: 2,
              failing: [{ name: 'e2e', url: 'https://github.com/acme/web-app/actions/2' }],
              pending: 0,
              hiddenCount: 0,
            },
          };
        }
        return pr;
      }),
    });

    let call = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/refresh') {
        call++;
        return new Response(JSON.stringify(snap2), {
          status: 200,
          headers: { 'content-type': 'application/json', etag: '"diff-2"' },
        });
      }
      call++;
      return new Response(JSON.stringify(call === 1 ? snap1 : snap2), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: `"diff-${call}"` },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();
    expect(wrapper.find('.recent-changes-strip').exists()).toBe(false);

    // Force refresh receives updated snapshot -> surfaces "What just changed"
    await wrapper.find('.refresh-btn').trigger('click');
    await flushPromises();

    const strip = wrapper.find('.recent-changes-strip');
    expect(strip.exists()).toBe(true);
    expect(strip.text()).toContain('What just changed');
    expect(strip.text()).toContain('acme/core-api#101 is now ready to merge');
    expect(strip.text()).toContain('CI failed on acme/web-app#202');

    const changeBadges = wrapper.findAll('.action-queue .tag[title^="Changed in latest poll:"]');
    const readyBadge = changeBadges.find((b) => b.text().trim() === 'now ready');
    const ciRedBadge = changeBadges.find((b) => b.text().trim() === 'CI failed');
    expect(readyBadge?.attributes('data-tone')).toBe('ok');
    expect(ciRedBadge?.attributes('data-tone')).toBe('red');

    await strip.find('.changes-clear-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.recent-changes-strip').exists()).toBe(false);

    wrapper.unmount();
  });

  it('arms and disarms GitHub auto-merge with two-step inline confirmation in the inspector', async () => {
    const autoMergeCalls: Array<{ enabled: boolean }> = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/pull/acme/core-api/101') {
        return new Response(JSON.stringify(makeDetail()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/pull/acme/core-api/101/auto-merge' && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body)) as { enabled: boolean };
        autoMergeCalls.push(parsed);
        return new Response(
          JSON.stringify({
            ok: true,
            autoMerge: parsed.enabled,
            autoMergeMethod: parsed.enabled ? 'SQUASH' : null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"automerge-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    await wrapper.find('.action-queue .pr-card .pr-card-trigger').trigger('click');
    await flushPromises();

    const inspector = wrapper.find('.inspector-dialog');
    await inspector.find('.auto-merge-btn').trigger('click');
    await flushPromises();
    expect(autoMergeCalls).toHaveLength(0);
    expect(inspector.find('.auto-merge-btn.confirm').exists()).toBe(true);

    await inspector.find('.auto-merge-btn.confirm').trigger('click');
    await flushPromises();
    expect(autoMergeCalls).toEqual([{ enabled: true, mergeMethod: 'squash' }]);
    expect(inspector.find('.auto-merge-btn.armed').text()).toContain('Disarm auto-merge');

    await inspector.find('.auto-merge-btn.armed').trigger('click');
    await flushPromises();
    expect(autoMergeCalls).toHaveLength(2);
    expect(autoMergeCalls[1]!.enabled).toBe(false);

    wrapper.unmount();
  });

  it('shows Reviewer Load bottleneck panel and filters PRs when clicking a reviewer', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"load-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const loadPanel = wrapper.find('.reviewer-load-panel');
    expect(loadPanel.exists()).toBe(true);
    expect(loadPanel.text()).toContain('Reviewer Load');
    expect(loadPanel.text()).toContain('@ana');

    await loadPanel
      .findAll('.load-btn')
      .find((b) => b.text().includes('@ana'))!
      .trigger('click');
    await flushPromises();

    expect(wrapper.findAll('.action-queue .pr-card').length).toBeGreaterThanOrEqual(1);
    expect(wrapper.find('.action-queue .pr-card').text()).toContain('acme/core-api#101');
    expect(wrapper.find('.action-queue').text()).not.toContain('acme/web-app#202');

    wrapper.unmount();
  });

  it('scopes Reviewer Load entries and counts to active repository filters', async () => {
    const base = makeSnapshot();
    const snapshot = makeSnapshot({
      pullRequests: [
        makePrView({
          key: 'acme/core-api#101',
          repository: 'acme/core-api',
          repo: 'core-api',
          review: {
            decision: 'required',
            approvals: [],
            changesRequested: [],
            pending: ['ana', 'bob'],
          },
        }),
        makePrView({
          key: 'acme/worker#303',
          repository: 'acme/worker',
          repo: 'worker',
          number: 303,
          bucket: 'waiting',
          review: {
            decision: 'required',
            approvals: [],
            changesRequested: [],
            pending: ['ana', 'leo'],
          },
        }),
        base.pullRequests[1]!,
      ],
    });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(snapshot), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"load-repo-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // All repos selected: @ana (2 pending), @bob (1 pending), @leo (1 pending)
    let loadPanel = wrapper.find('.reviewer-load-panel');
    expect(loadPanel.exists()).toBe(true);
    expect(loadPanel.find('.rail-count').text()).toBe('3');
    expect(loadPanel.text()).toContain('@ana');
    expect(loadPanel.text()).toContain('2 pending');
    expect(loadPanel.text()).toContain('@bob');
    expect(loadPanel.text()).toContain('@leo');

    // Uncheck acme/worker -> @leo disappears and @ana drops to 1 pending
    await wrapper.find('.repo-picker-trigger').trigger('click');
    const workerCheck = wrapper
      .findAll('.repo-row')
      .find((r) => r.text().includes('worker'))!
      .find<HTMLInputElement>('input[type="checkbox"]');
    await workerCheck.setValue(false);
    await flushPromises();

    loadPanel = wrapper.find('.reviewer-load-panel');
    expect(loadPanel.exists()).toBe(true);
    expect(loadPanel.find('.rail-count').text()).toBe('2');
    expect(loadPanel.text()).toContain('@ana');
    expect(loadPanel.text()).toContain('1 pending');
    expect(loadPanel.text()).toContain('@bob');
    expect(loadPanel.text()).not.toContain('@leo');
    expect(loadPanel.text()).not.toContain('2 pending');

    // Clicking @ana still keeps @bob visible so the user can switch reviewers within the filtered repos
    await loadPanel
      .findAll('.load-btn')
      .find((b) => b.text().includes('@ana'))!
      .trigger('click');
    await flushPromises();
    expect(wrapper.find('.reviewer-load-panel').text()).toContain('@bob');

    // Clicking toggleAll while indeterminate restores all repos -> @leo returns and @ana is 2 pending
    const toggleAll = wrapper.find<HTMLInputElement>('#toggle-all-repos');
    await toggleAll.setValue(true);
    await flushPromises();
    expect(wrapper.find('.reviewer-load-panel .rail-count').text()).toBe('3');
    expect(wrapper.find('.reviewer-load-panel').text()).toContain('@leo');
    expect(wrapper.find('.reviewer-load-panel').text()).toContain('2 pending');

    // Unchecking all repos -> Reviewer Load panel hides (0 reviewers)
    await toggleAll.setValue(false);
    await flushPromises();
    expect(wrapper.find('.reviewer-load-panel').exists()).toBe(false);

    wrapper.unmount();
  });

  it('opens Ship / Deploy Radar dialog and renders unshipped merged PRs with risk labels', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('/api/ship-radar')) {
        return new Response(
          JSON.stringify({
            fetchedAt: '2026-11-29T10:55:00Z',
            repositories: [
              {
                repository: 'acme/core-api',
                defaultBranch: 'master',
                latestShip: {
                  kind: 'release',
                  name: 'v3.2.0',
                  shippedAt: '2026-11-27T10:00:00Z',
                  url: 'https://github.com/acme/core-api/releases/tag/v3.2.0',
                },
                unshippedPulls: [
                  {
                    number: 99,
                    title: 'feat: migrate billing schema',
                    url: 'https://github.com/acme/core-api/pull/99',
                    author: 'alice',
                    mergedAt: '2026-11-28T15:00:00Z',
                    labels: [{ name: 'Has migration', color: 'f97316' }],
                    riskLabels: ['Has migration'],
                  },
                ],
                unshippedCount: 1,
                riskCount: 1,
                mode: 'since-release',
              },
              {
                repository: 'acme/web-app',
                defaultBranch: 'main',
                latestShip: null,
                unshippedPulls: [],
                unshippedCount: 0,
                riskCount: 0,
                mode: 'window',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(makeSnapshot()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"radar-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    // Unselecting acme/web-app hides its release card from the radar
    await wrapper.find('.repo-picker-trigger').trigger('click');
    const webAppRow = wrapper.findAll('.repo-row').find((row) => row.text().includes('web-app'))!;
    await webAppRow.find('input[type="checkbox"]').setValue(false);
    await flushPromises();

    await wrapper.find('.ship-radar-btn').trigger('click');
    await flushPromises();

    const dialog = wrapper.find('.ship-radar-dialog');
    expect(dialog.attributes('open')).toBeDefined();
    expect(dialog.text()).toContain('Release status');
    expect(dialog.text()).toContain('v3.2.0');
    expect(dialog.text()).toContain('1 unshipped');
    expect(dialog.text()).toContain('Has migration');
    expect(dialog.text()).not.toContain('acme/web-app');

    wrapper.unmount();
  });

  it('caps card tags at four and summarises the rest in an overflow badge', async () => {
    const snap = makeSnapshot();
    snap.pullRequests[0] = {
      ...snap.pullRequests[0]!,
      sources: ['authored', 'review-requested'],
      myAction: 'review',
      unresolvedThreadCount: 3,
      idleDays: 8,
      overlaps: [
        {
          prKey: 'acme/web-app#202',
          number: 202,
          title: 'feat: dark theme tokens',
          author: 'vampaz',
          isDraft: false,
          sharedFiles: ['src/auth.ts'],
          sharedCount: 1,
        },
      ],
      ci: { ...snap.pullRequests[0]!.ci, flakyChecks: ['e2e-suite'] },
      mission: {
        id: 'SEC-16',
        label: 'SEC-16',
        ticketKeys: ['SEC-16'],
        peerCount: 1,
        mergeOrder: 1,
        mergeTotal: 2,
      },
    };

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return new Response(JSON.stringify({ presets: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"tag-cap-1"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = mountWithDeps(DashboardApp, { attachTo: document.body });
    await flushPromises();

    const card = wrapper.find('.action-queue .pr-card');
    const tags = card.findAll('.pr-tags > .tag');
    expect(tags).toHaveLength(5);
    expect(card.find('.pr-tags').text()).toContain('3 unresolved');
    expect(card.find('.pr-tags').text()).toContain('1 overlap');
    expect(card.find('.pr-tags').text()).toContain('flaky CI');
    expect(card.find('.tag-overflow').text()).toMatch(/^\+\d+$/);
    expect(card.find('.tag-overflow').attributes('title')).toContain('stale');

    wrapper.unmount();
  });
});
