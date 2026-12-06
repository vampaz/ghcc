import { onMounted, ref } from 'vue';
import type { SnapshotChangeEvent } from '@/utils/snapshot-diff';

export type NotificationMode = 'unsupported' | 'off' | 'on' | 'denied';

const STORAGE_KEY = 'ghcc:notifications-enabled';

function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.Notification === 'function';
}

export function useNotifications() {
  const mode = ref<NotificationMode>('off');

  function syncMode(): void {
    if (!isNotificationSupported()) {
      mode.value = 'unsupported';
      return;
    }
    if (window.Notification.permission === 'denied') {
      mode.value = 'denied';
      return;
    }
    let stored = false;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      stored = false;
    }
    mode.value = stored && window.Notification.permission === 'granted' ? 'on' : 'off';
  }

  async function toggleNotifications(): Promise<void> {
    if (!isNotificationSupported()) {
      mode.value = 'unsupported';
      return;
    }
    if (mode.value === 'on') {
      try {
        window.localStorage.setItem(STORAGE_KEY, '0');
      } catch {
        // Ignore storage errors
      }
      mode.value = 'off';
      return;
    }

    let permission = window.Notification.permission;
    if (permission === 'default') {
      try {
        permission = await window.Notification.requestPermission();
      } catch {
        permission = 'denied';
      }
    }

    if (permission === 'granted') {
      try {
        window.localStorage.setItem(STORAGE_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      mode.value = 'on';
    } else if (permission === 'denied') {
      mode.value = 'denied';
    } else {
      mode.value = 'off';
    }
  }

  function notifyEvents(
    events: readonly SnapshotChangeEvent[],
    onSelectPrKey?: (prKey: string) => void,
  ): void {
    if (mode.value !== 'on' || !isNotificationSupported()) {
      return;
    }
    const candidates = events.filter((e) => e.notifiable);
    const notifiable = candidates.slice(0, 3);
    for (const evt of notifiable) {
      try {
        const note = new window.Notification(evt.summary, {
          body: evt.title,
          icon: '/icons/icon-192.png',
          tag: `ghcc-${evt.prKey}-${evt.kind}`,
        });
        if (onSelectPrKey) {
          note.onclick = () => {
            window.focus();
            onSelectPrKey(evt.prKey);
            note.close();
          };
        }
      } catch {
        // Ignore notification constructor errors in restricted environments
      }
    }
    const remaining = candidates.length - notifiable.length;
    if (remaining > 0) {
      try {
        const note = new window.Notification(
          `${remaining} more pull request change${remaining === 1 ? '' : 's'}`,
          {
            body: 'Open ghcc to review the full recent-changes list.',
            icon: '/icons/icon-192.png',
            tag: 'ghcc-more-changes',
          },
        );
        note.onclick = () => {
          window.focus();
          note.close();
        };
      } catch {
        // Ignore notification constructor errors in restricted environments
      }
    }
  }

  onMounted(syncMode);

  return {
    notificationMode: mode,
    toggleNotifications,
    notifyEvents,
  };
}
