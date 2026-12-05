<template>
  <div
    ref="rootRef"
    class="toast-stack"
    role="log"
    aria-label="Notifications"
    aria-live="polite"
    aria-atomic="false"
    @mouseenter="onMouseEnter"
    @mouseleave="onMouseLeave"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
  >
    <div v-for="toast in toasts" :key="toast.id" class="toast" :class="`toast-${toast.tone}`">
      <p class="toast-message">{{ toast.message }}</p>
      <div class="toast-controls">
        <button
          v-if="toast.action"
          type="button"
          class="toast-action-btn"
          :aria-label="`${toast.action.label}: ${toast.message}`"
          @click="onAction(toast)"
        >
          {{ toast.action.label }}
        </button>
        <button
          type="button"
          class="toast-dismiss-btn"
          :aria-label="`Dismiss notification: ${toast.message}`"
          @click="emit('dismiss', toast.id)"
        >
          ×
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { Toast, ToastStackState } from '@/utils/toast-stack';

interface Props {
  stack: ToastStackState;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  dismiss: [id: number];
  pause: [];
  resume: [];
}>();

const rootRef = ref<HTMLElement | null>(null);
const toasts = computed<Toast[]>(() => (props.stack.status === 'active' ? props.stack.toasts : []));

let hoverActive = false;
let focusActive = false;
let paused = false;

function syncPaused(): void {
  const next = hoverActive || focusActive;
  if (next === paused) {
    return;
  }
  paused = next;
  if (next) {
    emit('pause');
  } else {
    emit('resume');
  }
}

function onMouseEnter(): void {
  hoverActive = true;
  syncPaused();
}

function onMouseLeave(): void {
  hoverActive = false;
  syncPaused();
}

function onFocusIn(): void {
  focusActive = true;
  syncPaused();
}

function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget;
  const root = event.currentTarget;
  if (next instanceof Node && root instanceof Node && root.contains(next)) {
    return;
  }
  focusActive = false;
  syncPaused();
}

// Removing the focused toast may not fire focusout, so re-check whenever the stack changes.
watch(
  () => props.stack,
  async () => {
    if (!focusActive) {
      return;
    }
    await nextTick();
    const root = rootRef.value;
    if (!root || !root.contains(document.activeElement)) {
      focusActive = false;
      syncPaused();
    }
  },
);

function onAction(toast: Toast): void {
  toast.action?.run();
  emit('dismiss', toast.id);
}
</script>

<style scoped>
.toast-stack {
  position: absolute;
  inset-block-end: max(1rem, env(safe-area-inset-bottom, 0px));
  inset-inline-end: max(1rem, env(safe-area-inset-right, 0px));
  z-index: 80;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  inline-size: min(22rem, calc(100vw - 2rem));
  pointer-events: none;
}

/* Compact layout scrolls the whole document, so anchor toasts to the
   viewport instead of the (document-tall) workspace body. */
@media (max-width: 1023px) {
  .toast-stack {
    position: fixed;
  }
}

.toast {
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--border-strong);
  border-inline-start: 3px solid var(--accent-blue);
  border-radius: 0.5rem;
  background-color: var(--bg-surface);
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.32);
  animation: toast-enter 160ms ease-out;
}

.toast-success {
  border-inline-start-color: var(--accent-emerald);
}

.toast-error {
  border-inline-start-color: var(--accent-red);
}

.toast-message {
  margin: 0;
  font-size: 0.8rem;
  color: var(--ink-primary);
  overflow-wrap: anywhere;
}

.toast-controls {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex: 0 0 auto;
}

.toast-action-btn {
  padding: 0.15rem 0.5rem;
  border: 1px solid var(--accent-blue);
  border-radius: 0.375rem;
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
}

.toast-action-btn:hover {
  background-color: color-mix(in srgb, var(--accent-blue-bg) 70%, var(--bg-surface-hover));
}

.toast-dismiss-btn {
  padding: 0.1rem 0.35rem;
  border: 0;
  background: transparent;
  color: var(--ink-muted);
  font-size: 0.9rem;
  line-height: 1;
  cursor: pointer;
}

.toast-dismiss-btn:hover {
  color: var(--ink-primary);
}

@keyframes toast-enter {
  from {
    opacity: 0;
    transform: translateY(0.375rem);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (pointer: coarse) {
  .toast-action-btn,
  .toast-dismiss-btn {
    min-block-size: var(--target-size, 2.75rem);
  }

  .toast-action-btn {
    padding-inline: 0.65rem;
  }

  .toast-dismiss-btn {
    min-inline-size: var(--target-size, 2.75rem);
  }
}

@media (prefers-reduced-motion: reduce) {
  .toast {
    animation: none;
  }
}
</style>
