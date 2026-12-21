import type { GalleryItem } from './types';
import { saYear } from './content';

/** Photos filed without an event name go under this general set (it always comes last in a season). */
export const GENERAL_ALBUM = 'MSB events';
/** The earliest season the database accepts (0 means the season is not known). */
export const FIRST_SEASON = 2015;

export interface Album { name: string; photos: GalleryItem[] }
export interface Season { year: number; count: number; albums: Album[] }

/**
 * The gallery as staff file it: by season (newest first, "not known" last), then by event in the order its first photo
 * was added, with the general set last. Photos keep their saved order inside an event.
 */
export function bySeason(items: readonly GalleryItem[]): Season[] {
  const seasons = new Map<number, Map<string, GalleryItem[]>>();
  for (const g of [...items].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))) {
    const year = g.year || 0;
    const name = g.group.trim() || GENERAL_ALBUM;
    const albums = seasons.get(year) ?? seasons.set(year, new Map()).get(year)!;
    (albums.get(name) ?? albums.set(name, []).get(name)!).push(g);
  }
  const general = (a: Album) => Number(a.name === GENERAL_ALBUM);
  return [...seasons.entries()]
    .sort(([a], [b]) => (a === 0 ? 1 : b === 0 ? -1 : b - a))
    .map(([year, albums]) => {
      const list = [...albums.entries()].map(([name, photos]) => ({ name, photos }));
      list.sort((a, b) => general(a) - general(b) || a.photos[0].order - b.photos[0].order || a.name.localeCompare(b.name));
      return { year, count: list.reduce((n, a) => n + a.photos.length, 0), albums: list };
    });
}

/** Seasons staff can file photos under: next year back to the first season. */
export function seasonOptions(now = Date.now()): number[] {
  const last = saYear(now) + 1;
  return Array.from({ length: last - FIRST_SEASON + 1 }, (_, i) => last - i);
}

/** The description a photo gets until staff write one (the database needs one; it is read aloud to blind visitors). */
export function defaultAlt(album: string, year: number): string {
  return `Photo from ${album}${year ? ` ${year}` : ''}`;
}

/** The caption under a photo in the full-screen viewer: the event and season, plus the description if staff wrote one. */
export function photoCaption(g: Pick<GalleryItem, 'alt' | 'group' | 'year'>): string {
  const album = g.group.trim() || GENERAL_ALBUM;
  const where = `${album}${g.year ? ` ${g.year}` : ''}`;
  return g.alt && g.alt !== defaultAlt(album, g.year) ? `${where}: ${g.alt}` : where;
}

/**
 * New order values for an event's photos after moving one of them by `step` places. The event keeps the same set of
 * order numbers (so it stays where it is in its season); returns only the photos whose number changes.
 */
export function reorder(list: readonly GalleryItem[], index: number, step: -1 | 1): { id: string; order: number }[] {
  const to = index + step;
  if (to < 0 || to >= list.length) return [];
  const sorted = list.map((g) => g.order).sort((a, b) => a - b);
  // Photos added at the same time can share a number; spread them out first so the move sticks.
  const slots = new Set(sorted).size === sorted.length ? sorted : sorted.map((_, i) => sorted[0] + i);
  const moved = [...list];
  [moved[index], moved[to]] = [moved[to], moved[index]];
  return moved.flatMap((g, i) => (g.order === slots[i] ? [] : [{ id: g.id, order: slots[i] }]));
}
