import { describe, expect, it } from 'vitest';
import {
  EMPTY_TOAST_STACK,
  MAX_VISIBLE_TOASTS,
  transitionToastStack,
  type Toast,
  type ToastStackState,
} from '@/utils/toast-stack';

function makeToast(id: number, overrides: Partial<Toast> = {}): Toast {
  return {
    id,
    message: `Toast ${id}`,
    tone: 'info',
    durationMs: 6_000,
    ...overrides,
  };
}

describe('transitionToastStack', () => {
  it('activates the stack on the first push', () => {
    const next = transitionToastStack(EMPTY_TOAST_STACK, { type: 'PUSH', toast: makeToast(1) });
    expect(next).toEqual({ status: 'active', toasts: [makeToast(1)] });
  });

  it('appends pushes in order', () => {
    const first = transitionToastStack(EMPTY_TOAST_STACK, { type: 'PUSH', toast: makeToast(1) });
    const next = transitionToastStack(first, { type: 'PUSH', toast: makeToast(2) });
    expect(next.status === 'active' && next.toasts.map((toast) => toast.id)).toEqual([1, 2]);
  });

  it('evicts the oldest toasts beyond the visible cap', () => {
    let stack: ToastStackState = EMPTY_TOAST_STACK;
    for (let id = 1; id <= MAX_VISIBLE_TOASTS + 2; id++) {
      stack = transitionToastStack(stack, { type: 'PUSH', toast: makeToast(id) });
    }
    expect(stack.status === 'active' && stack.toasts.map((toast) => toast.id)).toEqual([
      MAX_VISIBLE_TOASTS,
      MAX_VISIBLE_TOASTS + 1,
      MAX_VISIBLE_TOASTS + 2,
    ]);
  });

  it('removes a toast on dismiss and returns to empty when the last one leaves', () => {
    const first = transitionToastStack(EMPTY_TOAST_STACK, { type: 'PUSH', toast: makeToast(1) });
    const second = transitionToastStack(first, { type: 'PUSH', toast: makeToast(2) });
    const afterDismiss = transitionToastStack(second, { type: 'DISMISS', id: 1 });
    expect(afterDismiss.status === 'active' && afterDismiss.toasts.map((t) => t.id)).toEqual([2]);
    expect(transitionToastStack(afterDismiss, { type: 'DISMISS', id: 2 })).toEqual(
      EMPTY_TOAST_STACK,
    );
  });

  it('ignores dismissals for unknown ids and dismisses on an empty stack', () => {
    const first = transitionToastStack(EMPTY_TOAST_STACK, { type: 'PUSH', toast: makeToast(1) });
    expect(transitionToastStack(first, { type: 'DISMISS', id: 99 })).toEqual(first);
    expect(transitionToastStack(EMPTY_TOAST_STACK, { type: 'DISMISS', id: 1 })).toEqual(
      EMPTY_TOAST_STACK,
    );
  });

  it('clears the stack', () => {
    const first = transitionToastStack(EMPTY_TOAST_STACK, { type: 'PUSH', toast: makeToast(1) });
    expect(transitionToastStack(first, { type: 'CLEAR' })).toEqual(EMPTY_TOAST_STACK);
  });
});
