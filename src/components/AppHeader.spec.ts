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

  it('shows the Install app control in settings and disables it when install is unavailable', async () => {
    const baseProps = {
      viewerLogin: 'vampaz',
      fetchedAt: '2026-11-24T11:59:00.000Z',
      nowMs: Date.parse('2026-11-24T12:00:00.000Z'),
      isStale: false,
      clientState: 'live' as const,
      pollIntervalMs: 60000,
      resolvedTheme: 'dark' as const,
    };

    const hiddenWrapper = mountWithDeps(AppHeader, {
      props: { ...baseProps, canInstallApp: false },
    });
    const hiddenInstall = hiddenWrapper.find('[aria-label="Install ghcc as an app"]');
    expect(hiddenInstall.exists()).toBe(true);
    expect(hiddenInstall.attributes('aria-disabled')).toBe('true');
    hiddenWrapper.unmount();

    const visibleWrapper = mountWithDeps(AppHeader, {
      props: { ...baseProps, canInstallApp: true },
    });
    const installBtn = visibleWrapper.find('[aria-label="Install ghcc as an app"]');
    expect(installBtn.exists()).toBe(true);
    await installBtn.trigger('click');
    expect(visibleWrapper.emitted('installApp')).toHaveLength(1);
    visibleWrapper.unmount();
  });

  it('emits toggleReadOnly and reflects the pressed state from the readOnly prop', async () => {
    const baseProps = {
      viewerLogin: 'vampaz',
      fetchedAt: '2026-11-24T11:59:00.000Z',
      nowMs: Date.parse('2026-11-24T12:00:00.000Z'),
      isStale: false,
      clientState: 'live' as const,
      pollIntervalMs: 60000,
      resolvedTheme: 'dark' as const,
    };

    const onWrapper = mountWithDeps(AppHeader, {
      props: { ...baseProps, readOnly: true },
    });
    const onToggle = onWrapper.find('.read-only-btn');
    expect(onToggle.attributes('aria-pressed')).toBe('true');
    expect(onToggle.classes()).toContain('active');
    expect(onToggle.find('.read-only-label').text()).toBe('Read-only');
    await onToggle.trigger('click');
    expect(onWrapper.emitted('toggleReadOnly')).toHaveLength(1);
    onWrapper.unmount();

    const offWrapper = mountWithDeps(AppHeader, {
      props: { ...baseProps, readOnly: false },
    });
    const offToggle = offWrapper.find('.read-only-btn');
    expect(offToggle.attributes('aria-pressed')).toBe('false');
    expect(offToggle.classes()).not.toContain('active');
    expect(offToggle.find('.read-only-label').text()).toBe('Writes on');
    offWrapper.unmount();
  });

  it('renders the favicon dog icon in the header brand mark', () => {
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

    const icon = wrapper.find('.brand-mark img.brand-icon');
    expect(icon.exists()).toBe(true);
    expect(icon.attributes('src')).toMatch(/^(\/favicon\.svg|data:image\/svg\+xml,)/);
    expect(icon.attributes('alt')).toBe('');
    wrapper.unmount();
  });
});
