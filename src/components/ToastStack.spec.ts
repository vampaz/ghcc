import { describe, expect, it, vi } from 'vitest';
import ToastStack from '@/components/ToastStack.vue';
import { mountWithDeps } from '@/test/mount-with-deps';
import type { ToastStackState } from '@/utils/toast-stack';

describe('ToastStack', () => {
  it('renders nothing for an empty stack', () => {
    const wrapper = mountWithDeps(ToastStack, { props: { stack: { status: 'empty' } } });
    expect(wrapper.find('.toast-stack').exists()).toBe(false);
  });

  it('renders each toast with its message and tone class', () => {
    const stack: ToastStackState = {
      status: 'active',
      toasts: [
        { id: 1, message: 'Snoozed acme/core-api#101.', tone: 'info', durationMs: 6_000 },
        { id: 2, message: 'Merged acme/web-app#202.', tone: 'success', durationMs: 10_000 },
      ],
    };
    const wrapper = mountWithDeps(ToastStack, { props: { stack } });
    const toasts = wrapper.findAll('.toast');
    expect(toasts).toHaveLength(2);
    expect(toasts[0]!.text()).toContain('Snoozed acme/core-api#101.');
    expect(toasts[0]!.classes()).toContain('toast-info');
    expect(toasts[1]!.classes()).toContain('toast-success');
  });

  it('runs the toast action and dismisses it', async () => {
    const run = vi.fn<() => void>();
    const stack: ToastStackState = {
      status: 'active',
      toasts: [
        {
          id: 1,
          message: 'Snoozed acme/core-api#101.',
          tone: 'info',
          durationMs: 6_000,
          action: { label: 'Undo', run },
        },
      ],
    };
    const wrapper = mountWithDeps(ToastStack, { props: { stack } });
    await wrapper.find('.toast-action-btn').trigger('click');
    expect(run).toHaveBeenCalledOnce();
    expect(wrapper.emitted('dismiss')).toEqual([[1]]);
  });

  it('emits dismiss with the toast id from the dismiss button', async () => {
    const stack: ToastStackState = {
      status: 'active',
      toasts: [
        { id: 1, message: 'Snoozed acme/core-api#101.', tone: 'info', durationMs: 6_000 },
        { id: 2, message: 'Merged acme/web-app#202.', tone: 'success', durationMs: 10_000 },
      ],
    };
    const wrapper = mountWithDeps(ToastStack, { props: { stack } });
    const dismissButtons = wrapper.findAll('.toast-dismiss-btn');
    await dismissButtons[1]!.trigger('click');
    expect(wrapper.emitted('dismiss')).toEqual([[2]]);
  });
});
