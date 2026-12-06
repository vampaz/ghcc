import { flushPromises } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import ReviewerPicker from '@/components/ReviewerPicker.vue';
import { mountWithDeps } from '@/test/mount-with-deps';
import type { PrView } from '@/types/pr';

const pr = {
  key: 'acme/app#1',
  author: 'vampaz',
  labels: [],
  review: { pending: [] },
} as unknown as PrView;

describe('ReviewerPicker', () => {
  it('adds teams through addTeams and users through addUsers', async () => {
    const wrapper = mountWithDeps(ReviewerPicker, {
      props: {
        pr,
        currentReviewers: [],
        repoReviewersState: {
          status: 'ready',
          fetchedAtMs: 0,
          reviewers: [
            { login: 'platform-team', name: 'Platform', kind: 'team' },
            { login: 'ana', name: 'Ana', kind: 'user' },
          ],
        },
      },
    });

    await wrapper.find('.reviewer-picker-trigger').trigger('click');
    await flushPromises();

    const items = wrapper.findAll('.picker-item');
    expect(items).toHaveLength(2);
    const teamItem = items.find((item) => item.text().includes('platform-team'))!;
    const userItem = items.find((item) => item.text().includes('@ana'))!;
    expect(teamItem.text()).toContain('team');

    await teamItem.trigger('click');
    expect(wrapper.emitted('update-reviewers')?.[0]).toEqual([pr, { addTeams: ['platform-team'] }]);

    await userItem.trigger('click');
    expect(wrapper.emitted('update-reviewers')?.[1]).toEqual([pr, { addUsers: ['ana'] }]);

    wrapper.unmount();
  });

  it('removes a pending team through removeTeams', async () => {
    const wrapper = mountWithDeps(ReviewerPicker, {
      props: {
        pr,
        currentReviewers: [
          {
            login: 'platform-team',
            kind: 'team',
            state: 'PENDING',
            submittedAt: null,
            asCodeOwner: false,
          },
        ],
        repoReviewersState: {
          status: 'ready',
          fetchedAtMs: 0,
          reviewers: [{ login: 'platform-team', name: 'Platform', kind: 'team' }],
        },
      },
    });

    await wrapper.find('.reviewer-picker-trigger').trigger('click');
    await flushPromises();
    await wrapper.find('.picker-item').trigger('click');

    expect(wrapper.emitted('update-reviewers')?.[0]).toEqual([
      pr,
      { removeTeams: ['platform-team'] },
    ]);
    wrapper.unmount();
  });
});
