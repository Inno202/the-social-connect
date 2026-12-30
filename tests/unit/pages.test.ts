import { describe, expect, it } from 'vitest';
import { pageFrom, pageNumbers } from '../../src/lib/pages';

describe('page numbers', () => {
  it('shows every page when there are up to 7', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('shows the first, last and nearby pages with gaps when there are more', () => {
    expect(pageNumbers(1, 12)).toEqual([1, 2, 3, 4, '…', 12]);
    expect(pageNumbers(6, 12)).toEqual([1, '…', 5, 6, 7, '…', 12]);
    expect(pageNumbers(12, 12)).toEqual([1, '…', 9, 10, 11, 12]);
  });
  it('reads the page from the address, kept in range', () => {
    expect(pageFrom(null, 3)).toBe(1);
    expect(pageFrom('2', 3)).toBe(2);
    expect(pageFrom('9', 3)).toBe(3);
    expect(pageFrom('-4', 3)).toBe(1);
    expect(pageFrom('abc', 3)).toBe(1);
    expect(pageFrom('2', 0)).toBe(1);
  });
});
