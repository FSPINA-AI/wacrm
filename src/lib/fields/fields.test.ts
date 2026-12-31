import { describe, expect, it } from 'vitest';
import { diffValues, fieldChoices, parseChoices } from './fields';

describe('custom fields', () => {
  it('writes only changed values and clears emptied ones', () => {
    expect(diffValues({ a: '1', b: '2', c: '3' }, { a: '1', b: ' ', c: '4', d: 'x', e: '' })).toEqual({
      changed: { c: '4', d: 'x' },
      cleared: ['b'],
    });
  });
  it('parses and reads list options', () => {
    expect(parseChoices(' Vida, Auto,, Vida ')).toEqual(['Vida', 'Auto']);
    expect(fieldChoices({ field_options: { options: ['Vida', 3] } })).toEqual(['Vida']);
    expect(fieldChoices({ field_options: null })).toEqual([]);
  });
});
