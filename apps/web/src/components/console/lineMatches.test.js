import { describe, expect, it } from 'vitest';
import { lineMatches } from './lineMatches';

describe('the search over a list of lines', () => {
  it('finds a line by any of its words, in any order and any capitals, and never one without them', () => {
    const line = ['Gold 12 Months', 'Small groups, evenings', null];
    for (const typed of ['', '   ', 'gold', 'GOLD', 'months gold', 'evening', '12', ' gold  12 ']) expect(lineMatches(line, typed), typed).toBe(true);
    for (const typed of ['silver', 'gold silver', 'gold 13']) expect(lineMatches(line, typed), typed).toBe(false);
    expect(lineMatches(['Élan · Йога'], 'йога')).toBe(true);
    // A line with no description is found by its name, and "null" typed finds nothing.
    expect(lineMatches(['Spin', null], 'null')).toBe(false);
  });
});
