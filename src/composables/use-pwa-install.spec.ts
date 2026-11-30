import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePwaInstall } from '@/composables/use-pwa-install';

describe('usePwaInstall', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (navigator as { install?: unknown }).install;
    delete (navigator as { standalone?: unknown }).standalone;
  });

  it('stays hidden when neither navigator.install nor beforeinstallprompt is available', () => {
    let api!: ReturnType<typeof usePwaInstall>;
    const Harness = defineComponent({
      setup() {
        api = usePwaInstall();
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    expect(api.installState.value.status).toBe('unavailable');
    expect(api.canInstall.value).toBe(false);
    wrapper.unmount();
  });

  it('captures beforeinstallprompt and consumes the single-use event on install', async () => {
    let api!: ReturnType<typeof usePwaInstall>;
    const Harness = defineComponent({
      setup() {
        api = usePwaInstall();
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    const prompt = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    event.prompt = prompt;
    event.userChoice = Promise.resolve({ outcome: 'accepted' });

    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(api.canInstall.value).toBe(true);
    expect(api.installState.value.status).toBe('available');

    await api.installApp();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(api.installState.value.status).toBe('installed');
    expect(api.canInstall.value).toBe(false);
    expect(api.installStatusMessage.value).toBe('ghcc was installed.');

    wrapper.unmount();
  });

  it('prefers navigator.install() when supported and allows retry after AbortError', async () => {
    const abortErr = new Error('User canceled');
    abortErr.name = 'AbortError';
    const installMock = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(abortErr)
      .mockResolvedValueOnce(undefined);

    Object.defineProperty(navigator, 'install', {
      configurable: true,
      writable: true,
      value: installMock,
    });

    let api!: ReturnType<typeof usePwaInstall>;
    const Harness = defineComponent({
      setup() {
        api = usePwaInstall();
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    expect(api.canInstall.value).toBe(true);
    await api.installApp();
    expect(installMock).toHaveBeenCalledTimes(1);
    expect(api.canInstall.value).toBe(true);
    expect(api.installStatusMessage.value).toContain('canceled');

    await api.installApp();
    expect(installMock).toHaveBeenCalledTimes(2);
    expect(api.installState.value.status).toBe('installed');
    expect(api.canInstall.value).toBe(false);

    wrapper.unmount();
  });

  it('treats already-standalone windows as installed', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query === '(display-mode: standalone)',
        media: query,
        addEventListener: vi.fn<() => void>(),
        removeEventListener: vi.fn<() => void>(),
      })),
    );

    let api!: ReturnType<typeof usePwaInstall>;
    const Harness = defineComponent({
      setup() {
        api = usePwaInstall();
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    expect(api.installState.value.status).toBe('installed');
    expect(api.canInstall.value).toBe(false);
    wrapper.unmount();
  });
});
