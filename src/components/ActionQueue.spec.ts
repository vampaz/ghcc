import { describe, expect, it } from 'vitest';

import ActionQueue from '@/components/ActionQueue.vue';
import type { BucketFilter } from '@/composables/use-url-state';
import { mountWithDeps } from '@/test/mount-with-deps';
import type { PrView } from '@/types/pr';

const baseProps = {
  pullRequests: [] as PrView[],
  selectedKey: null,
  nowMs: Date.parse('2026-12-05T12:00:00.000Z'),
  activeBucket: '' as BucketFilter,
  hasFilters: false,
};

describe('ActionQueue', () => {
  it('renders skeleton cards while loading', () => {
    const wrapper = mountWithDeps(ActionQueue, { props: { ...baseProps, isLoading: true } });
    expect(wrapper.find('.queue-skeleton').exists()).toBe(true);
    expect(wrapper.findAll('.skeleton-card')).toHaveLength(3);
    expect(wrapper.find('.queue-failed').exists()).toBe(false);
    expect(wrapper.find('.empty-state').exists()).toBe(false);

    wrapper.unmount();
  });

  it('renders a failed state with Retry and emits retry', () => {
    const wrapper = mountWithDeps(ActionQueue, {
      props: { ...baseProps, isLoading: false, loadError: 'ghcc server error (HTTP 500).' },
    });
    const failed = wrapper.find('.queue-failed');
    expect(failed.exists()).toBe(true);
    expect(failed.text()).toContain("Couldn't load the action queue.");
    expect(failed.text()).toContain('ghcc server error (HTTP 500).');

    failed.find('.empty-action-btn').trigger('click');
    expect(wrapper.emitted('retry')).toHaveLength(1);

    wrapper.unmount();
  });

  it('prefers the failed state over the empty state', () => {
    const wrapper = mountWithDeps(ActionQueue, {
      props: { ...baseProps, isLoading: false, loadError: 'boom' },
    });
    expect(wrapper.find('.queue-failed').exists()).toBe(true);
    expect(wrapper.find('.inbox-zero').exists()).toBe(false);

    wrapper.unmount();
  });
});
