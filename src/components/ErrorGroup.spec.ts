import { describe, expect, it } from 'vitest';
import ErrorGroup from '@/components/ErrorGroup.vue';
import { mountWithDeps } from '@/test/mount-with-deps';

describe('ErrorGroup', () => {
  it('renders a single failure inline without a toggle', () => {
    const wrapper = mountWithDeps(ErrorGroup, {
      props: { errors: [{ label: 'Merge', message: 'Insufficient permissions.' }] },
    });

    expect(wrapper.attributes('role')).toBe('alert');
    expect(wrapper.find('.error-group-single').text()).toContain('Merge:');
    expect(wrapper.find('.error-group-single').text()).toContain('Insufficient permissions.');
    expect(wrapper.find('.error-group-toggle').exists()).toBe(false);
  });

  it('summarises multiple failures and expands the full list on demand', async () => {
    const wrapper = mountWithDeps(ErrorGroup, {
      props: {
        errors: [
          { label: 'Merge', message: 'Merge failed.' },
          { label: 'Sync', message: 'Sync failed.' },
          { label: 'Labels', message: 'Label update failed.' },
        ],
      },
    });

    expect(wrapper.find('.error-group-count').text()).toBe('3 actions failed');
    expect(wrapper.find('.error-group-first').text()).toBe('Merge failed.');
    const list = wrapper.find('.error-group-list');
    expect((list.element as HTMLElement).style.display).toBe('none');

    const toggle = wrapper.find('.error-group-toggle');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    await toggle.trigger('click');

    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect((list.element as HTMLElement).style.display).not.toBe('none');
    expect(list.findAll('li')).toHaveLength(3);
    expect(list.text()).toContain('Label update failed.');
  });
});
