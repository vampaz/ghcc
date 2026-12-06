import { describe, expect, it } from 'vitest';
import { buildAgentPrompt } from '@/utils/agent-prompt';
import type { PrView } from '@/types/pr';

const pr = {
  key: 'acme/core-api#101',
  title: 'fix: stabilize retry loop',
  repository: 'acme/core-api',
  headRefName: 'fix/retry-loop',
  baseRefName: 'main',
  url: 'https://github.com/acme/core-api/pull/101',
  blockerSummary: 'CI 1 failing · waiting on @ana',
  merge: { state: 'clean' },
  ci: {
    state: 'failing',
    failing: [{ name: 'unit-tests', url: 'https://example.com' }],
  },
  unresolvedThreadCount: 2,
  mission: { label: 'SEC-16', peerCount: 1 },
  overlaps: [{ number: 202, sharedCount: 3 }],
} as unknown as PrView;

describe('buildAgentPrompt', () => {
  it('includes the PR context and the safety instruction', () => {
    const prompt = buildAgentPrompt(pr);
    expect(prompt).toContain('acme/core-api#101');
    expect(prompt).toContain('fix/retry-loop -> main');
    expect(prompt).toContain('Failing checks: unit-tests');
    expect(prompt).toContain('Unresolved review threads: 2');
    expect(prompt).toContain('Mission: SEC-16');
    expect(prompt).toContain('#202 shares 3 file(s)');
    expect(prompt).toContain('Do not push, comment, or change GitHub state');
  });

  it('omits optional sections when there is nothing to report', () => {
    const prompt = buildAgentPrompt({
      ...pr,
      unresolvedThreadCount: 0,
      mission: undefined,
      overlaps: [],
      ci: { state: 'passing', failing: [] },
    } as unknown as PrView);
    expect(prompt).not.toContain('Failing checks:');
    expect(prompt).not.toContain('Unresolved review threads:');
    expect(prompt).not.toContain('Mission:');
    expect(prompt).not.toContain('File overlaps:');
  });
});
