import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { OptionPicker } from './OptionPicker';

const options = ['Kafka topic', 'Kafka', 'Redis'].map((label) => ({ value: label, label }));
const open = (words: string) => {
  const [onChange, onCreate] = [vi.fn(), vi.fn()];
  const given = { label: 'Concepts', options, value: [], multiple: false, words };
  render(<OptionPicker {...given} onChange={onChange} onCreate={onCreate} />);
  return { onChange, onCreate };
};

it.each([
  ['the option that is called so', 'kafka', 'onChange', ['Kafka']],
  ['a new one with all of its lines', 'Kafka\nstreams', 'onCreate', 'Kafka\nstreams'],
  ['a new one before others that fit', 'Kafk', 'onCreate', 'Kafk'],
] as const)('takes %s with nothing but Enter', async (_, words, name, expected) => {
  const called = open(words);
  await userEvent.keyboard('{Enter}');
  expect(called[name]).toHaveBeenCalledExactlyOnceWith(expected);
});

it('finds what is typed instead of the words', async () => {
  const { onChange, onCreate } = open('Kafk');
  await userEvent.keyboard('red{Enter}');
  expect(onChange).toHaveBeenCalledExactlyOnceWith(['Redis']);
  expect(onCreate).not.toHaveBeenCalled();
});
