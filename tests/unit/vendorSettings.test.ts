import { describe, expect, it } from 'vitest';
import { fromLocalInput, toLocalInput, vendorPhase } from '../../src/lib/vendorSettings';

const base = { open: true, note: '', opensAt: null, closesAt: null };

describe('vendor application period', () => {
  it('is open with no period, closed when switched off whatever the dates', () => {
    expect(vendorPhase(base)).toBe('open');
    expect(vendorPhase({ ...base, open: false })).toBe('closed');
    expect(vendorPhase({ ...base, open: false, opensAt: 0, closesAt: 9e15 })).toBe('closed');
  });
  it('opens exactly at the opening time and closes exactly at the closing time', () => {
    const s = { ...base, opensAt: 1000, closesAt: 2000 };
    expect(vendorPhase(s, 999)).toBe('before');
    expect(vendorPhase(s, 1000)).toBe('open');
    expect(vendorPhase(s, 1999)).toBe('open');
    expect(vendorPhase(s, 2000)).toBe('after');
    expect(vendorPhase({ ...base, closesAt: 2000 }, 0)).toBe('open');
    expect(vendorPhase({ ...base, opensAt: 1000 }, 9e12)).toBe('open');
  });
  it('reads and writes the date fields in South African time (UTC+2)', () => {
    const ms = Date.parse('2027-03-01T06:00:00Z');
    expect(toLocalInput(ms)).toBe('2027-03-01T08:00');
    expect(fromLocalInput('2027-03-01T08:00')).toBe(ms);
    expect(fromLocalInput(toLocalInput(ms))).toBe(ms);
    expect(toLocalInput(null)).toBe('');
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('not a date')).toBeNull();
  });
});
