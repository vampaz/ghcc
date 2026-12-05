import { describe, expect, it, vi } from 'vitest';
import ToastStack from '@/components/ToastStack.vue';
import { mountWithDeps } from '@/test/mount-with-deps';
import type { ToastStackState } from '@/utils/toast-stack';

function activeStack(): ToastStackState {
  return {
    status: 'active',
    toasts: [
      { id: 1, message: 'Snoozed acme/core-api#101.', tone: 'info', durationMs: 6_000 },
      { id: 2, message: 'Merged acme/web-app#202.', tone: 'success', durationMs: 10_000 },
    ],
  };
}

describe('ToastStack', () => {
  it('always renders a polite live region, even for an empty stack', () => {
    const wrapper = mountWithDeps(ToastStack, { props: { stack: { status: 'empty' } } });
    const root = wrapper.find('.toast-stack');
    expect(root.exists()).toBe(true);
    expect(root.attributes('role')).toBe('log');
    expect(root.attributes('aria-live')).toBe('polite');
    expect(root.attributes('aria-atomic')).toBe('false');
    expect(wrapper.findAll('.toast')).toHaveLength(0);
  });

  it('renders each toast with its message and tone class', () => {
    const wrapper = mountWithDeps(ToastStack, { props: { stack: activeStack() } });
    const toasts = wrapper.findAll('.toast');
    expect(toasts).toHaveLength(2);
    expect(toasts[0]!.text()).toContain('Snoozed acme/core-api#101.');
    expect(toasts[0]!.classes()).toContain('toast-info');
    expect(toasts[1]!.classes()).toContain('toast-success');
  });

  it('names each dismiss button after its toast message', () => {
    const wrapper = mountWithDeps(ToastStack, { props: { stack: activeStack() } });
    const dismissButtons = wrapper.findAll('.toast-dismiss-btn');
    expect(dismissButtons[0]!.attributes('aria-label')).toBe(
      'Dismiss notification: Snoozed acme/core-api#101.',
    );
    expect(dismissButtons[1]!.attributes('aria-label')).toBe(
      'Dismiss notification: Merged acme/web-app#202.',
    );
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
    const actionButton = wrapper.find('.toast-action-btn');
    expect(actionButton.attributes('aria-label')).toBe('Undo: Snoozed acme/core-api#101.');
    await actionButton.trigger('click');
    expect(run).toHaveBeenCalledOnce();
    expect(wrapper.emitted('dismiss')).toEqual([[1]]);
  });

  it('emits dismiss with the toast id from the dismiss button', async () => {
    const wrapper = mountWithDeps(ToastStack, { props: { stack: activeStack() } });
    const dismissButtons = wrapper.findAll('.toast-dismiss-btn');
    await dismissButtons[1]!.trigger('click');
    expect(wrapper.emitted('dismiss')).toEqual([[2]]);
  });

  it('emits pause and resume while the pointer is over the stack', async () => {
    const wrapper = mountWithDeps(ToastStack, { props: { stack: activeStack() } });
    const root = wrapper.find('.toast-stack');
    await root.trigger('mouseenter');
    expect(wrapper.emitted('pause')).toEqual([[]]);
    await root.trigger('mouseleave');
    expect(wrapper.emitted('resume')).toEqual([[]]);
  });

  it('emits pause and resume while focus enters and leaves the stack', async () => {
    const wrapper = mountWithDeps(ToastStack, { props: { stack: activeStack() } });
    const root = wrapper.find('.toast-stack').element;
    const dismissButton = wrapper.find('.toast-dismiss-btn').element;

    root.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: null }));
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('pause')).toEqual([[]]);

    dismissButton.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('resume')).toEqual([[]]);
  });

  it('emits a single pause across internal focus moves and resumes on exit', async () => {
    const wrapper = mountWithDeps(ToastStack, { props: { stack: activeStack() } });
    const root = wrapper.find('.toast-stack').element;
    const dismissButtons = wrapper.findAll('.toast-dismiss-btn');

    root.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: null }));
    dismissButtons[0]!.element.dispatchEvent(
      new FocusEvent('focusout', {
        bubbles: true,
        relatedTarget: dismissButtons[1]!.element,
      }),
    );
    dismissButtons[1]!.element.dispatchEvent(
      new FocusEvent('focusin', { bubbles: true, relatedTarget: null }),
    );
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('pause')).toEqual([[]]);
    expect(wrapper.emitted('resume')).toBeUndefined();

    dismissButtons[1]!.element.dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: null }),
    );
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('resume')).toEqual([[]]);
  });
});
