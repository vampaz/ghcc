export type ToastTone = 'info' | 'success' | 'error';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  durationMs: number;
  action?: ToastAction;
}

export type ToastStackState = { status: 'empty' } | { status: 'active'; toasts: Toast[] };

export type ToastStackEvent =
  | { type: 'PUSH'; toast: Toast }
  | { type: 'DISMISS'; id: number }
  | { type: 'CLEAR' };

export const EMPTY_TOAST_STACK: ToastStackState = { status: 'empty' };
export const MAX_VISIBLE_TOASTS = 3;
export const DEFAULT_TOAST_DURATION_MS = 6_000;
export const UNDO_TOAST_DURATION_MS = 10_000;

export function transitionToastStack(
  current: ToastStackState,
  event: ToastStackEvent,
): ToastStackState {
  switch (event.type) {
    case 'PUSH': {
      const existing = current.status === 'active' ? current.toasts : [];
      const toasts = [...existing, event.toast].slice(-MAX_VISIBLE_TOASTS);
      return { status: 'active', toasts };
    }
    case 'DISMISS': {
      if (current.status !== 'active') {
        return current;
      }
      const toasts = current.toasts.filter((toast) => toast.id !== event.id);
      return toasts.length === 0 ? EMPTY_TOAST_STACK : { status: 'active', toasts };
    }
    case 'CLEAR': {
      return EMPTY_TOAST_STACK;
    }
  }
}
