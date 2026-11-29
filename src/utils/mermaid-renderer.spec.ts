import { beforeEach, describe, expect, it, vi } from 'vitest';

const initializeMock = vi.fn<(config: Record<string, unknown>) => void>();
const renderMock = vi.fn<(id: string, text: string) => Promise<{ svg: string }>>();

vi.mock('mermaid', () => ({
  default: {
    initialize: initializeMock,
    render: renderMock,
  },
}));

import {
  extractSvgDimensions,
  hasExplicitLightMermaidTheme,
  mountSanitizedMermaidSvg,
  renderMermaidDiagram,
} from '@/utils/mermaid-renderer';

describe('mermaid-renderer', () => {
  beforeEach(() => {
    initializeMock.mockReset();
    renderMock.mockReset();
  });

  it('extracts dimensions from viewBox and falls back to width/height', () => {
    expect(extractSvgDimensions('<svg viewBox="0 0 640 320"></svg>')).toEqual({
      width: 640,
      height: 320,
    });
    expect(extractSvgDimensions('<svg width="420px" height="180px"></svg>')).toEqual({
      width: 420,
      height: 180,
    });
  });

  it('detects explicit light theme init directives', () => {
    expect(hasExplicitLightMermaidTheme("%%{init: {'theme': 'neutral'}}%%\nflowchart LR")).toBe(
      true,
    );
    expect(hasExplicitLightMermaidTheme("%%{init: {'theme': 'dark'}}%%\nflowchart LR")).toBe(false);
    expect(hasExplicitLightMermaidTheme('flowchart LR\n  A --> B')).toBe(false);
  });

  it('renders mermaid diagrams with strict security and theme awareness', async () => {
    renderMock.mockResolvedValue({
      svg: '<svg viewBox="0 0 500 200"><g></g></svg>',
    });

    const darkResult = await renderMermaidDiagram('flowchart LR\n  A --> B', 'dark');
    expect(initializeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'dark',
      }),
    );
    expect(darkResult).toEqual({
      svg: '<svg viewBox="0 0 500 200"><g></g></svg>',
      width: 500,
      height: 200,
      usesLightCanvas: false,
    });

    const neutralResult = await renderMermaidDiagram(
      "%%{init: {'theme': 'neutral'}}%%\nflowchart LR\n  A --> B",
      'dark',
    );
    expect(neutralResult.usesLightCanvas).toBe(true);
  });

  it('rejects empty mermaid input', async () => {
    await expect(renderMermaidDiagram('   ', 'dark')).rejects.toThrow('Empty Mermaid diagram');
  });

  it('mounts Mermaid SVGs containing HTML5 <br> inside foreignObject while stripping scripts and handlers', () => {
    const host = document.createElement('div');
    const htmlStyleSvg =
      '<svg viewBox="0 0 320 140"><g onclick="alert(1)"><foreignObject width="120" height="40"><div xmlns="http://www.w3.org/1999/xhtml">Line 1<br>Line 2</div></foreignObject><a href="javascript:alert(1)">bad</a><script>evil()</script></g></svg>';

    expect(mountSanitizedMermaidSvg(host, htmlStyleSvg)).toBe(true);
    expect(host.querySelector('svg')).not.toBeNull();
    expect(host.querySelector('script')).toBeNull();
    expect(host.querySelector('g')?.getAttribute('onclick')).toBeNull();
    expect(host.querySelector('a')).not.toBeNull();
    expect(host.querySelector('a')?.getAttribute('href')).toBeNull();
    expect(host.textContent).toContain('Line 1');
    expect(host.textContent).toContain('Line 2');
  });
});
