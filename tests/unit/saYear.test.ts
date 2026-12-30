import { describe, expect, it } from 'vitest';
import { saYear } from '../../src/lib/content';

describe('South African year (for the MSB calendar on Home)', () => {
  it('turns over at midnight on 1 January in South Africa, two hours before UTC', () => {
    expect(saYear(Date.parse('2026-12-31T21:59:00Z'))).toBe(2026); // 23:59 in Welkom
    expect(saYear(Date.parse('2026-12-31T22:00:00Z'))).toBe(2027); // 00:00 on 1 January in Welkom
    expect(saYear(Date.parse('2027-06-15T10:00:00Z'))).toBe(2027);
  });
});
