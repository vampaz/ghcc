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

interface ToastTimer {
  timer: ReturnType<typeof setTimeout> | null;
  remainingMs: number;
  startedAt: number;
}

export function useToastStack() {
  const toastStack = ref<ToastStackState>(EMPTY_TOAST_STACK);
  const timers = new Map<number, ToastTimer>();
  let nextId = 1;
  let pauseDepth = 0;

  function clearTimer(id: number): void {
    const entry = timers.get(id);
    if (entry !== undefined) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
      }
      timers.delete(id);
    }
  }

  function startTimer(id: number, entry: ToastTimer): void {
    entry.startedAt = Date.now();
    entry.timer = setTimeout(() => dismissToast(id), entry.remainingMs);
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

    const entry: ToastTimer = {
      timer: null,
      remainingMs: toast.durationMs,
      startedAt: 0,
    };
    timers.set(id, entry);
    if (pauseDepth === 0) {
      startTimer(id, entry);
    }
    return id;
  }

  function pauseToasts(): void {
    pauseDepth += 1;
    if (pauseDepth > 1) {
      return;
    }
    const current = Date.now();
    for (const entry of timers.values()) {
      if (entry.timer === null) {
        continue;
      }
      clearTimeout(entry.timer);
      entry.timer = null;
      entry.remainingMs = Math.max(0, entry.remainingMs - (current - entry.startedAt));
    }
  }

  function resumeToasts(): void {
    if (pauseDepth === 0) {
      return;
    }
    pauseDepth -= 1;
    if (pauseDepth > 0) {
      return;
    }
    for (const [id, entry] of timers) {
      if (entry.timer === null) {
        startTimer(id, entry);
      }
    }
  }

  function clearToasts(): void {
    for (const timerId of timers.keys()) {
      clearTimer(timerId);
    }
    toastStack.value = EMPTY_TOAST_STACK;
  }

  onUnmounted(() => {
    for (const entry of timers.values()) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
      }
    }
    timers.clear();
  });

  return { toastStack, pushToast, dismissToast, clearToasts, pauseToasts, resumeToasts };
}
