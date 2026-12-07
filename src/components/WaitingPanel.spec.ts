import { describe, expect, it } from 'vitest';
import WaitingPanel from '@/components/WaitingPanel.vue';
import { mountWithDeps } from '@/test/mount-with-deps';
import type { PrView } from '@/types/pr';

function makeWaitingPr(overrides: Partial<PrView> = {}): PrView {
  return {
    key: 'acme/web-app#202',
    owner: 'acme',
    repo: 'web-app',
    repository: 'acme/web-app',
    number: 202,
    title: 'feat: dark theme tokens',
    url: 'https://github.com/acme/web-app/pull/202',
    author: 'ana',
    baseRefName: 'main',
    headRefName: 'feat/theme',
    headRefOid: '2222222222222222222222222222222222222222',
    isDraft: false,
    labels: [],
    sources: ['review-requested'],
    bucket: 'waiting',
    myAction: 'review',
    blockers: ['review-required', 'behind-base'],
    ci: { state: 'passing', passing: 5, failing: [], pending: 0, hiddenCount: 0 },
    review: { decision: 'required', approvals: [], changesRequested: [], pending: ['ana'] },
    merge: { state: 'behind', source: 'fresh' },
    autoMerge: false,
    autoMergeMethod: null,
    mergeQueue: null,
    size: { additions: 30, deletions: 4, files: 2 },
    createdAt: '2026-11-23T09:00:00.000Z',
    updatedAt: '2026-11-24T11:00:00.000Z',
    lastCommittedAt: '2026-11-24T10:30:00.000Z',
    ageDays: 1,
    idleDays: 0,
    blockerSummary: 'review req · behind base',
    ...overrides,
  };
}

const NOW_MS = Date.parse('2026-11-24T12:00:00.000Z');

describe('WaitingPanel', () => {
  it('renders a custom group title, heading id, and empty copy', () => {
    const wrapper = mountWithDeps(WaitingPanel, {
      props: {
        pullRequests: [],
        selectedKey: null,
        nowMs: NOW_MS,
        title: 'Waiting on CI',
        headingId: 'waiting-ci-heading',
        emptyText: 'No pull requests waiting on CI.',
      },
    });

    expect(wrapper.find('#waiting-ci-heading').text()).toBe('Waiting on CI');
    expect(wrapper.find('.rail-empty').text()).toBe('No pull requests waiting on CI.');
    wrapper.unmount();
  });

  it('renders waiting PRs with a sync button for behind-base PRs', () => {
    const wrapper = mountWithDeps(WaitingPanel, {
      props: {
        pullRequests: [makeWaitingPr()],
        selectedKey: null,
        nowMs: NOW_MS,
      },
    });

    expect(wrapper.find('#waiting-heading').text()).toBe('Waiting on Others');
    expect(wrapper.find('.waiting-sync-btn').exists()).toBe(true);
    wrapper.unmount();
  });

  it('emits sync and toggle-draft when writable', async () => {
    const wrapper = mountWithDeps(WaitingPanel, {
      props: {
        pullRequests: [makeWaitingPr()],
        selectedKey: null,
        nowMs: NOW_MS,
      },
    });

    await wrapper.find('.waiting-sync-btn').trigger('click');
    expect(wrapper.emitted('sync')).toHaveLength(1);

    // The second DraftToggle button converts to draft (targetDraft differs from isDraft).
    const draftButtons = wrapper.findAll('.draft-toggle-btn');
    await draftButtons[1]!.trigger('click');
    const toggleEvents = wrapper.emitted('toggle-draft');
    expect(toggleEvents).toHaveLength(1);
    expect(toggleEvents![0]).toEqual([expect.objectContaining({ key: 'acme/web-app#202' }), true]);

    wrapper.unmount();
  });

  it('disables sync and draft toggles in read-only mode without emitting', async () => {
    const wrapper = mountWithDeps(WaitingPanel, {
      props: {
        pullRequests: [makeWaitingPr()],
        selectedKey: null,
        nowMs: NOW_MS,
        readOnly: true,
      },
    });

    const syncButton = wrapper.find('.waiting-sync-btn');
    expect(syncButton.attributes('aria-disabled')).toBe('true');
    await syncButton.trigger('click');
    expect(wrapper.emitted('sync')).toBeUndefined();

    const draftButtons = wrapper.findAll('.draft-toggle-btn');
    expect(draftButtons).toHaveLength(2);
    for (const button of draftButtons) {
      expect(button.attributes('aria-disabled')).toBe('true');
    }
    await draftButtons[1]!.trigger('click');
    expect(wrapper.emitted('toggle-draft')).toBeUndefined();

    wrapper.unmount();
  });

  it('still selects PRs in read-only mode', async () => {
    const wrapper = mountWithDeps(WaitingPanel, {
      props: {
        pullRequests: [makeWaitingPr()],
        selectedKey: null,
        nowMs: NOW_MS,
        readOnly: true,
      },
    });

    await wrapper.find('.waiting-btn').trigger('click');
    const selectEvents = wrapper.emitted('select');
    expect(selectEvents).toHaveLength(1);
    expect(selectEvents![0]).toEqual([expect.objectContaining({ key: 'acme/web-app#202' })]);

    wrapper.unmount();
  });
});
