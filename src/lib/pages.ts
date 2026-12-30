/** Page numbers to show for a list split into pages: every page when there are few, otherwise the first, the last
 *  and the pages next to the current one, with a gap ('…') between. */
export function pageNumbers(current: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const keep = new Set([1, total, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((n) => keep.add(n));
  if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((n) => keep.add(n));
  const nums = [...keep].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  nums.forEach((n, i) => { if (i && n - nums[i - 1] > 1) out.push('…'); out.push(n); });
  return out;
}

/** The page asked for in the address (?page=2), kept between 1 and the last page. */
export function pageFrom(param: string | null, total: number): number {
  const n = Number.parseInt(param ?? '', 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), Math.max(total, 1)) : 1;
}
