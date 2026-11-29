import { describe, expect, it } from 'vitest';
import FilterBar from '@/components/FilterBar.vue';
import { mountWithDeps } from '@/test/mount-with-deps';

describe('FilterBar', () => {
  it('toggles mobile secondary filters and shows active secondary filter count badge', async () => {
    const wrapper = mountWithDeps(FilterBar, {
      props: {
        view: 'all',
        bucket: '',
        q: '',
        repoSelection: { mode: 'subset', repos: ['acme/web-app'] },
        pullRequests: [],
        drafts: true,
        draftCount: 2,
        snoozed: false,
        snoozedCount: 0,
        staleOnly: false,
        groupByMission: true,
        missionCount: 3,
      },
    });

    const toggle = wrapper.find('.mobile-filters-toggle');
    expect(toggle.exists()).toBe(true);
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(toggle.find('.mobile-filters-badge').text()).toBe('3');
    expect(wrapper.find('#mobile-secondary-filters').classes()).not.toContain('open');

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(wrapper.find('#mobile-secondary-filters').classes()).toContain('open');

    wrapper.unmount();
  });
});
