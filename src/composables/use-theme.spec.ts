import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTheme } from '@/composables/use-theme';

function setupHeadMetas(): {
  schemeMeta: HTMLMetaElement;
  lightThemeMeta: HTMLMetaElement;
  darkThemeMeta: HTMLMetaElement;
} {
  document.head.innerHTML = '';

  const schemeMeta = document.createElement('meta');
  schemeMeta.name = 'color-scheme';
  schemeMeta.content = 'light dark';
  document.head.appendChild(schemeMeta);

  const lightThemeMeta = document.createElement('meta');
  lightThemeMeta.name = 'theme-color';
  lightThemeMeta.media = '(prefers-color-scheme: light)';
  lightThemeMeta.content = '#ffffff';
  lightThemeMeta.dataset.themeColor = 'light';
  document.head.appendChild(lightThemeMeta);

  const darkThemeMeta = document.createElement('meta');
  darkThemeMeta.name = 'theme-color';
  darkThemeMeta.media = '(prefers-color-scheme: dark)';
  darkThemeMeta.content = '#121923';
  darkThemeMeta.dataset.themeColor = 'dark';
  document.head.appendChild(darkThemeMeta);

  return { schemeMeta, lightThemeMeta, darkThemeMeta };
}

describe('useTheme', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.head.innerHTML = '';
    window.localStorage.clear();
  });

  it('syncs color-scheme and theme-color meta tags across system, light, and dark toggles', () => {
    const { schemeMeta, lightThemeMeta, darkThemeMeta } = setupHeadMetas();
    const listeners: Array<(event: MediaQueryListEvent) => void> = [];

    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query === '(prefers-color-scheme: dark)',
        media: query,
        addEventListener: (_: string, cb: (event: MediaQueryListEvent) => void) => {
          listeners.push(cb);
        },
        removeEventListener: vi.fn<() => void>(),
      })),
    );

    let api!: ReturnType<typeof useTheme>;
    const Harness = defineComponent({
      setup() {
        api = useTheme();
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    // Starts following dark system theme
    expect(schemeMeta.content).toBe('light dark');
    expect(lightThemeMeta.content).toBe('#ffffff');
    expect(darkThemeMeta.content).toBe('#121923');

    // Toggle to light override
    api.toggleTheme();
    expect(schemeMeta.content).toBe('light');
    expect(lightThemeMeta.content).toBe('#ffffff');
    expect(darkThemeMeta.content).toBe('#ffffff');

    // Toggle back to system dark -> clears override and restores media-driven defaults
    api.toggleTheme();
    expect(schemeMeta.content).toBe('light dark');
    expect(lightThemeMeta.content).toBe('#ffffff');
    expect(darkThemeMeta.content).toBe('#121923');

    wrapper.unmount();
  });

  it('applies stored dark theme-color override on mount', () => {
    const { schemeMeta, lightThemeMeta, darkThemeMeta } = setupHeadMetas();
    window.localStorage.setItem('color-scheme', 'dark');

    const Harness = defineComponent({
      setup() {
        useTheme();
        return () => null;
      },
    });
    const wrapper = mount(Harness);

    expect(schemeMeta.content).toBe('dark');
    expect(lightThemeMeta.content).toBe('#121923');
    expect(darkThemeMeta.content).toBe('#121923');

    wrapper.unmount();
  });
});
