import { describe, expect, it } from 'vitest';
import {
  parseDeepLinkFromSearch,
  parseFiltersFromSearch,
  serializeFiltersToSearch,
  type DashboardFilters,
} from '@/composables/use-url-state';

const filters: DashboardFilters = {
  view: 'review',
  bucket: 'needs-me',
  q: 'auth',
  repoSelection: { mode: 'subset', repos: ['acme/core-api', 'acme/web-app'] },
  drafts: true,
  snoozed: false,
  staleOnly: true,
  groupByMission: true,
  dependenciesOnly: false,
};

describe('use-url-state deep links', () => {
  it('round-trips filters, the open PR, and the bulk selection', () => {
    const search = serializeFiltersToSearch(filters, {
      prKey: 'acme/core-api#101',
      bulkKeys: ['acme/core-api#101', 'acme/web-app#202'],
    });
    const params = new URLSearchParams(search);

    expect(parseFiltersFromSearch(search)).toEqual(filters);
    expect(params.get('pr')).toBe('acme/core-api#101');
    expect(params.get('sel')).toBe('acme/core-api#101,acme/web-app#202');
    expect(parseDeepLinkFromSearch(search)).toEqual({
      prKey: 'acme/core-api#101',
      bulkKeys: ['acme/core-api#101', 'acme/web-app#202'],
    });
  });

  it('opens the dependency map only for an explicitly enabled filter', () => {
    const search = serializeFiltersToSearch({ ...filters, dependenciesOnly: true });
    expect(parseFiltersFromSearch(search).dependenciesOnly).toBe(true);
    expect(parseDeepLinkFromSearch(search).activityMap).toBe(true);
    expect(parseFiltersFromSearch('?deps=0').dependenciesOnly).toBe(false);
    expect(parseFiltersFromSearch('?deps=invalid').dependenciesOnly).toBe(false);
    expect(serializeFiltersToSearch(filters)).not.toContain('deps=');
  });

  it('omits deep-link params when nothing is open or selected', () => {
    const search = serializeFiltersToSearch(filters, { prKey: null, bulkKeys: [] });
    expect(search).not.toContain('pr=');
    expect(search).not.toContain('sel=');
  });

  it('deduplicates and trims selected PR keys', () => {
    expect(parseDeepLinkFromSearch('?sel=%20a%231%20,a%231,,b%232')).toEqual({
      prKey: null,
      bulkKeys: ['a#1', 'b#2'],
    });
  });
});
