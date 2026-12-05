import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToastStack } from '@/composables/use-toast-stack';
import { MAX_VISIBLE_TOASTS } from '@/utils/toast-stack';

function mountHarness(): { api: ReturnType<typeof useToastStack>; unmount: () => void } {
  let api!: ReturnType<typeof useToastStack>;
  const Harness = defineComponent({
    setup() {
      api = useToastStack();
      return () => null;
    },
  });
  const wrapper = mount(Harness);
  return { api: api!, unmount: () => wrapper.unmount() };
}

describe('useToastStack', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('pushes a toast and auto-dismisses it after the default duration', async () => {
    const { api } = mountHarness();
    const id = api.pushToast({ message: 'Snoozed acme/core-api#101.' });
    expect(api.toastStack.value).toEqual({
      status: 'active',
      toasts: [{ id, message: 'Snoozed acme/core-api#101.', tone: 'info', durationMs: 6_000 }],
    });

    vi.advanceTimersByTime(6_000);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });

  it('honours a custom duration and keeps the toast until it elapses', async () => {
    const { api } = mountHarness();
    api.pushToast({ message: 'Merged acme/web-app#202.', tone: 'success', durationMs: 10_000 });

    vi.advanceTimersByTime(9_999);
    await flushPromises();
    expect(api.toastStack.value.status).toBe('active');

    vi.advanceTimersByTime(1);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });

  it('dismisses immediately and cancels the pending timer', async () => {
    const { api } = mountHarness();
    const id = api.pushToast({ message: 'Pinned acme/core-api#101.' });
    api.dismissToast(id);
    expect(api.toastStack.value).toEqual({ status: 'empty' });

    vi.advanceTimersByTime(10_000);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });

  it('evicts the oldest toast beyond the cap and prunes its timer', async () => {
    const { api } = mountHarness();
    const ids: number[] = [];
    for (let index = 0; index < MAX_VISIBLE_TOASTS + 1; index++) {
      ids.push(api.pushToast({ message: `Toast ${index}` }));
    }

    const toasts = api.toastStack.value.status === 'active' ? api.toastStack.value.toasts : [];
    expect(toasts.map((toast) => toast.id)).toEqual(ids.slice(1));

    vi.advanceTimersByTime(6_000);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });

  it('clearToasts empties the stack and cancels timers', async () => {
    const { api } = mountHarness();
    api.pushToast({ message: 'Snoozed acme/core-api#101.' });
    api.clearToasts();
    expect(api.toastStack.value).toEqual({ status: 'empty' });

    vi.advanceTimersByTime(10_000);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });

  it('clears pending timers on unmount', async () => {
    const { api, unmount } = mountHarness();
    api.pushToast({ message: 'Snoozed acme/core-api#101.' });
    unmount();

    vi.advanceTimersByTime(10_000);
    await flushPromises();
    expect(api.toastStack.value.status).toBe('active');
  });

  it('pauses auto-dismiss and resumes with the remaining time', async () => {
    const { api } = mountHarness();
    api.pushToast({ message: 'Snoozed acme/core-api#101.', durationMs: 6_000 });

    vi.advanceTimersByTime(2_000);
    api.pauseToasts();
    vi.advanceTimersByTime(60_000);
    await flushPromises();
    expect(api.toastStack.value.status).toBe('active');

    api.resumeToasts();
    vi.advanceTimersByTime(3_999);
    await flushPromises();
    expect(api.toastStack.value.status).toBe('active');

    vi.advanceTimersByTime(1);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });

  it('stays paused until every pause reason resumes', async () => {
    const { api } = mountHarness();
    api.pushToast({ message: 'Snoozed acme/core-api#101.', durationMs: 6_000 });

    vi.advanceTimersByTime(1_000);
    api.pauseToasts();
    api.pauseToasts();
    api.resumeToasts();
    vi.advanceTimersByTime(60_000);
    await flushPromises();
    expect(api.toastStack.value.status).toBe('active');

    api.resumeToasts();
    vi.advanceTimersByTime(4_999);
    await flushPromises();
    expect(api.toastStack.value.status).toBe('active');

    vi.advanceTimersByTime(1);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });

  it('does not auto-dismiss a toast pushed while paused until it resumes', async () => {
    const { api } = mountHarness();
    api.pauseToasts();
    api.pushToast({ message: 'Merged acme/web-app#202.', tone: 'success', durationMs: 6_000 });

    vi.advanceTimersByTime(60_000);
    await flushPromises();
    expect(api.toastStack.value.status).toBe('active');

    api.resumeToasts();
    vi.advanceTimersByTime(6_000);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });

  it('ignores resume without a matching pause', async () => {
    const { api } = mountHarness();
    api.pushToast({ message: 'Snoozed acme/core-api#101.', durationMs: 6_000 });
    api.resumeToasts();

    vi.advanceTimersByTime(6_000);
    await flushPromises();
    expect(api.toastStack.value).toEqual({ status: 'empty' });
  });
});
