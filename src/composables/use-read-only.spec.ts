import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useReadOnly } from '@/composables/use-read-only';

function mountHarness(): ReturnType<typeof useReadOnly> {
  let api!: ReturnType<typeof useReadOnly>;
  const Harness = defineComponent({
    setup() {
      api = useReadOnly();
      return () => null;
    },
  });
  mount(Harness);
  return api;
}

describe('useReadOnly', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('starts in read-only mode and persists each toggle', () => {
    const api = mountHarness();
    expect(api.readOnly.value).toBe(true);

    api.toggleReadOnly();
    expect(api.readOnly.value).toBe(false);
    expect(window.sessionStorage.getItem('ghcc:read-only')).toBe('0');

    api.toggleReadOnly();
    expect(api.readOnly.value).toBe(true);
    expect(window.sessionStorage.getItem('ghcc:read-only')).toBe('1');
  });

  it('hydrates a stored write-enabled preference on mount', () => {
    window.sessionStorage.setItem('ghcc:read-only', '0');
    const api = mountHarness();
    expect(api.readOnly.value).toBe(false);
  });
});
