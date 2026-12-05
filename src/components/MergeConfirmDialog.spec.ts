import { flushPromises } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import type { PrMergeState } from '@/composables/use-dashboard-state';
import MergeConfirmDialog from '@/components/MergeConfirmDialog.vue';
import { mountWithDeps } from '@/test/mount-with-deps';
import type { PrView } from '@/types/pr';

function makePr(overrides: Partial<PrView> = {}): PrView {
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
    bucket: 'ready',
    myAction: 'merge',
    blockers: [],
    ci: { state: 'passing', passing: 3, failing: [], pending: 0, hiddenCount: 0 },
    review: { decision: 'approved', approvals: ['ana'], changesRequested: [], pending: [] },
    merge: { state: 'clean', source: 'fresh', checkedAt: '2026-11-24T12:00:00.000Z' },
    autoMerge: false,
    autoMergeMethod: null,
    mergeQueue: null,
    size: { additions: 120, deletions: 40, files: 4 },
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-24T11:00:00.000Z',
    lastCommittedAt: '2026-11-24T10:00:00.000Z',
    ageDays: 4,
    idleDays: 0,
    blockerSummary: 'CI passing · mergeable · approved',
    ...overrides,
  };
}

describe('MergeConfirmDialog', () => {
  it('closes on Escape when idle', async () => {
    const wrapper = mountWithDeps(MergeConfirmDialog, {
      props: { open: true, pr: makePr(), initialMethod: 'squash' },
      attachTo: document.body,
    });
    await flushPromises();

    await wrapper.find('dialog').trigger('cancel');
    expect(wrapper.emitted('close')).toHaveLength(1);

    wrapper.unmount();
  });

  it('blocks merge controls and confirmation in read-only mode', async () => {
    const wrapper = mountWithDeps(MergeConfirmDialog, {
      props: { open: true, pr: makePr(), initialMethod: 'squash', readOnly: true },
      attachTo: document.body,
    });
    await flushPromises();

    const radios = wrapper.findAll('input[type="radio"]');
    expect(radios).toHaveLength(2);
    for (const radio of radios) {
      expect((radio.element as HTMLInputElement).disabled).toBe(true);
    }

    const submit = wrapper.find('.merge-submit-btn');
    expect(submit.attributes('aria-disabled')).toBe('true');
    await submit.trigger('click');
    expect(wrapper.emitted('confirm')).toBeUndefined();

    wrapper.unmount();
  });

  it('ignores Escape while merging and keeps the dialog open', async () => {
    const merging: PrMergeState = { status: 'merging', mergeMethod: 'squash' };
    const wrapper = mountWithDeps(MergeConfirmDialog, {
      props: { open: true, pr: makePr(), initialMethod: 'squash', mergeState: merging },
      attachTo: document.body,
    });
    await flushPromises();

    expect(wrapper.find('.merge-cancel-btn').attributes('disabled')).toBeDefined();

    await wrapper.find('dialog').trigger('cancel');
    expect(wrapper.emitted('close')).toBeUndefined();
    expect(wrapper.find('dialog').attributes('open')).toBeDefined();

    wrapper.unmount();
  });
});
