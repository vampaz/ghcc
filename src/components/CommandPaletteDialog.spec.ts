import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import CommandPaletteDialog from '@/components/CommandPaletteDialog.vue';
import { mountWithDeps } from '@/test/mount-with-deps';
import type { PaletteCommand } from '@/utils/command-palette';

function makeCommand(overrides: Partial<PaletteCommand> = {}): PaletteCommand {
  return {
    id: 'cmd-1',
    category: 'App',
    title: 'Force refresh from GitHub',
    run: vi.fn<() => void>(),
    ...overrides,
  };
}

describe('CommandPaletteDialog', () => {
  it('skips disabled commands and runs enabled ones', async () => {
    const disabledRun = vi.fn<() => void>();
    const enabledRun = vi.fn<() => void>();
    const wrapper = mountWithDeps(CommandPaletteDialog, {
      props: {
        open: true,
        commands: [
          makeCommand({
            id: 'bulk-sync',
            title: 'Sync behind PRs',
            disabled: true,
            run: disabledRun,
          }),
          makeCommand({ id: 'app-refresh', title: 'Force refresh', run: enabledRun }),
        ],
      },
    });
    await flushPromises();

    const options = wrapper.findAll('.palette-option');
    expect(options).toHaveLength(2);

    const disabledOption = wrapper.find('.palette-option.disabled');
    expect(disabledOption.attributes('aria-disabled')).toBe('true');
    await disabledOption.trigger('click');
    expect(disabledRun).not.toHaveBeenCalled();
    expect(wrapper.emitted('close')).toBeUndefined();

    await wrapper.find('.palette-option:not(.disabled)').trigger('click');
    expect(enabledRun).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted('close')).toHaveLength(1);

    wrapper.unmount();
  });
});
