import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNotifications } from '@/composables/use-notifications';

describe('useNotifications', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('toggles opt-in browser notifications and dispatches for notifiable events', async () => {
    const created: Array<{ title: string; body?: string; icon?: string }> = [];
    class MockNotification {
      static permission: NotificationPermission = 'default';
      static requestPermission = vi.fn<() => Promise<NotificationPermission>>(async () => {
        MockNotification.permission = 'granted';
        return 'granted';
      });
      onclick: (() => void) | null = null;
      close = vi.fn<() => void>();
      constructor(title: string, opts?: NotificationOptions) {
        created.push({ title, body: opts?.body, icon: opts?.icon });
      }
    }
    vi.stubGlobal('Notification', MockNotification);

    let api!: ReturnType<typeof useNotifications>;
    const Harness = defineComponent({
      setup() {
        api = useNotifications();
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    expect(api.notificationMode.value).toBe('off');
    await api.toggleNotifications();
    expect(api.notificationMode.value).toBe('on');

    api.notifyEvents([
      {
        id: '1',
        kind: 'ready',
        prKey: 'acme/app#1',
        repository: 'acme/app',
        title: 'feat: ready',
        summary: 'acme/app#1 is now ready to merge',
        tone: 'ok',
        detectedAt: '2026-11-29T10:00:00Z',
        notifiable: true,
      },
      {
        id: '2',
        kind: 'closed',
        prKey: 'acme/app#2',
        repository: 'acme/app',
        title: 'old',
        summary: 'closed',
        tone: 'muted',
        detectedAt: '2026-11-29T10:00:00Z',
        notifiable: false,
      },
    ]);
    expect(created).toHaveLength(1);
    expect(created[0]!.title).toBe('acme/app#1 is now ready to merge');
    expect(created[0]!.icon).toBe('/icons/icon-192.png');

    await api.toggleNotifications();
    expect(api.notificationMode.value).toBe('off');
    wrapper.unmount();
  });

  it('summarises changes beyond the three-notification cap instead of dropping them', async () => {
    const created: Array<{ title: string; body?: string }> = [];
    class MockNotification {
      static permission: NotificationPermission = 'granted';
      static requestPermission = vi.fn<() => Promise<NotificationPermission>>(
        async () => 'granted',
      );
      onclick: (() => void) | null = null;
      close = vi.fn<() => void>();
      constructor(title: string, opts?: NotificationOptions) {
        created.push({ title, body: opts?.body });
      }
    }
    vi.stubGlobal('Notification', MockNotification);
    window.localStorage.setItem('ghcc:notifications-enabled', '1');

    let api!: ReturnType<typeof useNotifications>;
    const Harness = defineComponent({
      setup() {
        api = useNotifications();
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    api.notifyEvents(
      Array.from({ length: 5 }, (_, index) => ({
        id: String(index),
        kind: 'ready' as const,
        prKey: `acme/app#${index}`,
        repository: 'acme/app',
        title: `feat: ${index}`,
        summary: `acme/app#${index} changed`,
        tone: 'ok' as const,
        detectedAt: '2026-11-29T10:00:00Z',
        notifiable: true,
      })),
    );

    expect(created).toHaveLength(4);
    expect(created[3]!.title).toBe('2 more pull request changes');
    expect(created[3]!.body).toContain('full recent-changes list');

    wrapper.unmount();
  });
});
