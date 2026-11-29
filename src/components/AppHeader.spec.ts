import { describe, expect, it } from 'vitest';
import AppHeader from '@/components/AppHeader.vue';
import { mountWithDeps } from '@/test/mount-with-deps';

describe('AppHeader', () => {
  it('closes the settings popover when launching Ship Radar or Commands from mobile menu actions', async () => {
    const wrapper = mountWithDeps(AppHeader, {
      props: {
        viewerLogin: 'vampaz',
        fetchedAt: '2026-11-24T11:59:00.000Z',
        nowMs: Date.parse('2026-11-24T12:00:00.000Z'),
        isStale: false,
        clientState: 'live',
        pollIntervalMs: 60000,
        resolvedTheme: 'dark',
      },
    });

    const trigger = wrapper.find('.settings-trigger-btn');
    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    expect(wrapper.find('.settings-account-mobile').text()).toBe('@vampaz');

    const mobileBtns = wrapper.findAll('.mobile-menu-btn');
    expect(mobileBtns).toHaveLength(2);

    await mobileBtns[0]!.trigger('click');
    expect(wrapper.emitted('openShipRadar')).toHaveLength(1);
    expect(trigger.attributes('aria-expanded')).toBe('false');

    await trigger.trigger('click');
    await mobileBtns[1]!.trigger('click');
    expect(wrapper.emitted('openPalette')).toHaveLength(1);
    expect(trigger.attributes('aria-expanded')).toBe('false');

    wrapper.unmount();
  });
});
