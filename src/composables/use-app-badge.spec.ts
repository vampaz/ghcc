import { mount } from '@vue/test-utils';
import { defineComponent, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASE_DOCUMENT_TITLE, formatDocumentTitle, useAppBadge } from '@/composables/use-app-badge';

describe('useAppBadge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.title = BASE_DOCUMENT_TITLE;
    delete (navigator as { setAppBadge?: unknown }).setAppBadge;
    delete (navigator as { clearAppBadge?: unknown }).clearAppBadge;
  });

  it('formats document titles with positive attention counts', () => {
    expect(formatDocumentTitle(0)).toBe(BASE_DOCUMENT_TITLE);
    expect(formatDocumentTitle(-2)).toBe(BASE_DOCUMENT_TITLE);
    expect(formatDocumentTitle(3)).toBe(`(3) ${BASE_DOCUMENT_TITLE}`);
  });

  it('syncs document.title and navigator app badge as count changes and clears on unmount', async () => {
    const setAppBadge = vi.fn<(count?: number) => Promise<void>>().mockResolvedValue(undefined);
    const clearAppBadge = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'setAppBadge', {
      configurable: true,
      writable: true,
      value: setAppBadge,
    });
    Object.defineProperty(navigator, 'clearAppBadge', {
      configurable: true,
      writable: true,
      value: clearAppBadge,
    });

    const count = ref(2);
    const Harness = defineComponent({
      setup() {
        useAppBadge(count);
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    expect(document.title).toBe(`(2) ${BASE_DOCUMENT_TITLE}`);
    expect(setAppBadge).toHaveBeenCalledWith(2);

    count.value = 0;
    await nextTick();
    expect(document.title).toBe(BASE_DOCUMENT_TITLE);
    expect(clearAppBadge).toHaveBeenCalledTimes(1);

    count.value = 5;
    await nextTick();
    expect(document.title).toBe(`(5) ${BASE_DOCUMENT_TITLE}`);
    expect(setAppBadge).toHaveBeenLastCalledWith(5);

    wrapper.unmount();
    expect(document.title).toBe(BASE_DOCUMENT_TITLE);
    expect(clearAppBadge).toHaveBeenCalledTimes(2);
  });
});
