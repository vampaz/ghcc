import { describe, expect, it } from 'vitest';
import {
  dashboardFiltersToPresetFilters,
  presetFiltersEqual,
  presetFiltersToDashboardFilters,
} from '@/utils/presets';

const base = {
  view: 'all' as const,
  bucket: 'needs-me' as const,
  q: '',
  repos: 'all' as const,
  drafts: false,
  snoozed: false,
  staleOnly: false,
};

describe('presetFiltersEqual', () => {
  it('matches identical filters, including repo subsets in any order', () => {
    expect(presetFiltersEqual(base, { ...base })).toBe(true);
    expect(
      presetFiltersEqual(
        { ...base, repos: ['a/one', 'b/two'] },
        { ...base, repos: ['b/two', 'a/one'] },
      ),
    ).toBe(true);
  });

  it('restores dependency-only maps and treats older presets as unfiltered', () => {
    const preset = { ...base, dependenciesOnly: true };
    expect(presetFiltersEqual(base, preset)).toBe(false);
    expect(presetFiltersEqual(base, { ...base, dependenciesOnly: false })).toBe(true);
    expect(dashboardFiltersToPresetFilters(presetFiltersToDashboardFilters(preset))).toEqual(
      preset,
    );
  });

  it('detects differences in bucket, query, toggles, and repos', () => {
    expect(presetFiltersEqual(base, { ...base, bucket: 'ready' })).toBe(false);
    expect(presetFiltersEqual(base, { ...base, q: 'auth' })).toBe(false);
    expect(presetFiltersEqual(base, { ...base, drafts: true })).toBe(false);
    expect(presetFiltersEqual(base, { ...base, repos: 'none' })).toBe(false);
    expect(presetFiltersEqual(base, { ...base, groupByMission: true })).toBe(false);
  });
});
