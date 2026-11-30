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
});
