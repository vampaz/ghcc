import { onMounted, onUnmounted, watch, type Ref } from 'vue';

export const BASE_DOCUMENT_TITLE = 'ghcc — GitHub Command Center';

export function formatDocumentTitle(needsAttentionCount: number): string {
  const safeCount = Number.isFinite(needsAttentionCount)
    ? Math.max(0, Math.floor(needsAttentionCount))
    : 0;
  return safeCount > 0 ? `(${safeCount}) ${BASE_DOCUMENT_TITLE}` : BASE_DOCUMENT_TITLE;
}

export function syncAppBadgeAndTitle(needsAttentionCount: number): void {
  const safeCount = Number.isFinite(needsAttentionCount)
    ? Math.max(0, Math.floor(needsAttentionCount))
    : 0;

  if (typeof document !== 'undefined') {
    document.title = formatDocumentTitle(safeCount);
  }

  if (typeof navigator === 'undefined') {
    return;
  }

  try {
    if (safeCount > 0 && typeof navigator.setAppBadge === 'function') {
      void Promise.resolve(navigator.setAppBadge(safeCount)).catch(() => {
        // Ignore platform permission/context rejections for optional app badging.
      });
    } else if (safeCount === 0 && typeof navigator.clearAppBadge === 'function') {
      void Promise.resolve(navigator.clearAppBadge()).catch(() => {
        // Ignore platform permission/context rejections for optional app badging.
      });
    }
  } catch {
    // Ignore synchronous badging errors in restricted contexts.
  }
}

export function useAppBadge(needsAttentionCount: Readonly<Ref<number>>): void {
  watch(needsAttentionCount, (count) => {
    syncAppBadgeAndTitle(count);
  });

  onMounted(() => {
    syncAppBadgeAndTitle(needsAttentionCount.value);
  });

  onUnmounted(() => {
    syncAppBadgeAndTitle(0);
  });
}
