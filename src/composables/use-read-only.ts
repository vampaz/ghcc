import { onMounted, ref } from 'vue';

const STORAGE_KEY = 'ghcc:read-only';

function readStoredReadOnly(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    const val = window.sessionStorage.getItem(STORAGE_KEY);
    return val === null ? true : val === '1';
  } catch {
    return true;
  }
}

export function useReadOnly() {
  // Keep initial values SSR-identical (read-only on); hydrate the stored preference in onMounted.
  const readOnly = ref<boolean>(true);

  function toggleReadOnly(): void {
    readOnly.value = !readOnly.value;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, readOnly.value ? '1' : '0');
    } catch {
      // Ignore storage errors when site data is blocked.
    }
  }

  onMounted(() => {
    readOnly.value = readStoredReadOnly();
  });

  return { readOnly, toggleReadOnly };
}
