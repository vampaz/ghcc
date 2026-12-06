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

  it('exposes the active option and supports Home, End, and paging keys', async () => {
    const commands = Array.from({ length: 15 }, (_, index) =>
      makeCommand({ id: `cmd-${index}`, title: `Command ${index}` }),
    );
    const wrapper = mountWithDeps(CommandPaletteDialog, {
      props: { open: true, commands },
    });
    await flushPromises();

    const input = wrapper.find('.palette-input');
    expect(input.attributes('role')).toBe('combobox');
    expect(input.attributes('aria-controls')).toBe(
      wrapper.find('[role="listbox"]').attributes('id'),
    );

    const firstId = input.attributes('aria-activedescendant');
    expect(firstId).toBeTruthy();
    expect(wrapper.find(`#${firstId}`).text()).toContain('Command 0');

    await input.trigger('keydown', { key: 'End' });
    const endId = input.attributes('aria-activedescendant');
    expect(wrapper.find(`#${endId}`).text()).toContain('Command 14');

    await input.trigger('keydown', { key: 'Home' });
    expect(wrapper.find(`#${input.attributes('aria-activedescendant')}`).text()).toContain(
      'Command 0',
    );

    await input.trigger('keydown', { key: 'PageDown' });
    expect(wrapper.find(`#${input.attributes('aria-activedescendant')}`).text()).toContain(
      'Command 10',
    );

    wrapper.unmount();
  });
});
