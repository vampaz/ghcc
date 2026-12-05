import { onUnmounted, ref } from 'vue';
import {
  DEFAULT_TOAST_DURATION_MS,
  EMPTY_TOAST_STACK,
  transitionToastStack,
  type Toast,
  type ToastAction,
  type ToastStackState,
  type ToastTone,
} from '@/utils/toast-stack';

export interface PushToastInput {
  message: string;
  tone?: ToastTone;
  durationMs?: number;
  action?: ToastAction;
}

export function useToastStack() {
  const toastStack = ref<ToastStackState>(EMPTY_TOAST_STACK);
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  let nextId = 1;

  function clearTimer(id: number): void {
    const timer = timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(id);
    }
  }

  function dismissToast(id: number): void {
    clearTimer(id);
    toastStack.value = transitionToastStack(toastStack.value, { type: 'DISMISS', id });
  }

  function pushToast(input: PushToastInput): number {
    const id = nextId++;
    const toast: Toast = {
      id,
      message: input.message,
      tone: input.tone ?? 'info',
      durationMs: input.durationMs ?? DEFAULT_TOAST_DURATION_MS,
      ...(input.action ? { action: input.action } : {}),
    };
    toastStack.value = transitionToastStack(toastStack.value, { type: 'PUSH', toast });

    // Prune timers for toasts the visible cap evicted so they cannot fire later.
    const visibleIds = new Set(
      toastStack.value.status === 'active' ? toastStack.value.toasts.map((t) => t.id) : [],
    );
    for (const timerId of timers.keys()) {
      if (!visibleIds.has(timerId)) {
        clearTimer(timerId);
      }
    }

    timers.set(
      id,
      setTimeout(() => dismissToast(id), toast.durationMs),
    );
    return id;
  }

  function clearToasts(): void {
    for (const timerId of timers.keys()) {
      clearTimer(timerId);
    }
    toastStack.value = EMPTY_TOAST_STACK;
  }

  onUnmounted(() => {
    for (const timerId of timers.keys()) {
      clearTimer(timerId);
    }
  });

  return { toastStack, pushToast, dismissToast, clearToasts };
}
