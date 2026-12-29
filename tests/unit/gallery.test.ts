import { describe, expect, it } from 'vitest';
import { bySeason, defaultAlt, photoCaption, reorder, seasonOptions, GENERAL_ALBUM } from '../../src/lib/gallery';
import type { GalleryItem } from '../../src/lib/types';

const photo = (id: string, group: string, year: number, order: number, alt = `Alt ${id}`): GalleryItem => ({ id, src: `/photos/${id}`, alt, group, year, order });

describe('gallery by season', () => {
  const items = [
    photo('a', 'Spring Blow', 2026, 5),
    photo('b', 'MSB events', 2026, 1),
    photo('c', 'Fun Walk', 2025, 2),
    photo('d', 'Summer Blow', 0, 3),
    photo('e', 'Fun Walk', 2026, 2),
    photo('f', 'Spring Blow', 2026, 4),
    photo('g', '', 2024, 9),
  ];
  const seasons = bySeason(items);
  it('puts the newest season first and photos with no known season last', () => {
    expect(seasons.map((s) => s.year)).toEqual([2026, 2025, 2024, 0]);
    expect(seasons.map((s) => s.count)).toEqual([4, 1, 1, 1]);
  });
  it('lists events in the order their first photo was added, the general set last, photos in saved order', () => {
    expect(seasons[0].albums.map((a) => a.name)).toEqual(['Fun Walk', 'Spring Blow', 'MSB events']);
    expect(seasons[0].albums[1].photos.map((p) => p.id)).toEqual(['f', 'a']);
  });
  it('files photos with no event name under the general set', () => {
    expect(seasons[2].albums.map((a) => a.name)).toEqual([GENERAL_ALBUM]);
  });
});

describe('moving a photo inside its event', () => {
  it('swaps the two order numbers and leaves the rest', () => {
    const list = [photo('x', 'E', 2026, 10), photo('y', 'E', 2026, 11), photo('z', 'E', 2026, 12)];
    expect(reorder(list, 1, -1)).toEqual([{ id: 'y', order: 10 }, { id: 'x', order: 11 }]);
    expect(reorder(list, 2, 1)).toEqual([]);
    expect(reorder(list, 0, -1)).toEqual([]);
  });
  it('spreads out photos that share a number, so the move sticks', () => {
    const list = [photo('x', 'E', 2026, 3), photo('y', 'E', 2026, 3), photo('z', 'E', 2026, 3)];
    const changes = reorder(list, 0, 1);
    const after = list.map((g) => ({ ...g, order: changes.find((c) => c.id === g.id)?.order ?? g.order }));
    expect(bySeason(after)[0].albums[0].photos.map((p) => p.id)).toEqual(['y', 'x', 'z']);
    expect(Math.min(...after.map((g) => g.order))).toBe(3); // the event keeps its place in the season
  });
});

describe('captions and seasons', () => {
  it('shows the description only when staff wrote one', () => {
    expect(photoCaption({ group: 'Spring Blow', year: 2026, alt: defaultAlt('Spring Blow', 2026) })).toBe('Spring Blow 2026');
    expect(photoCaption({ group: 'Spring Blow', year: 2026, alt: 'The crowd at sunset' })).toBe('Spring Blow 2026: The crowd at sunset');
    expect(photoCaption({ group: 'Spin Blow', year: 0, alt: defaultAlt('Spin Blow', 0) })).toBe('Spin Blow');
  });
  it('offers next year back to 2015, by the South African calendar', () => {
    const late = seasonOptions(Date.parse('2026-12-31T22:30:00Z')); // already 1 January 2027 in South Africa
    expect(late[0]).toBe(2028);
    expect(late.at(-1)).toBe(2015);
    expect(seasonOptions(Date.parse('2026-06-01T12:00:00Z'))[0]).toBe(2027);
  });
});

describe('drag to sort and event choices', () => {
  it('moves a photo to any place, keeping the event\'s numbers', async () => {
    const { moveTo } = await import('../../src/lib/gallery');
    const list = [photo('a', 'E', 2026, 10), photo('b', 'E', 2026, 11), photo('c', 'E', 2026, 12), photo('d', 'E', 2026, 13)];
    const changes = moveTo(list, 3, 0);
    const after = list.map((g) => ({ ...g, order: changes.find((c) => c.id === g.id)?.order ?? g.order }));
    expect(bySeason(after)[0].albums[0].photos.map((p) => p.id)).toEqual(['d', 'a', 'b', 'c']);
    expect(after.map((g) => g.order).sort()).toEqual([10, 11, 12, 13]);
    expect(moveTo(list, 1, 1)).toEqual([]);
  });
  it('offers the season\'s events first, without the year in the name', async () => {
    const { albumChoices, albumName } = await import('../../src/lib/gallery');
    expect(albumName('Spring Blow 2026')).toBe('Spring Blow');
    expect(albumName('Soulful Blow (2025)')).toBe('Soulful Blow');
    expect(albumName('MSB Fun Walk & Family Day')).toBe('MSB Fun Walk & Family Day');
    const events = [
      { title: 'Spring Blow 2026', startsAt: '2026-09-20T10:00:00+02:00' },
      { title: 'Soulful Blow 2025', startsAt: '2025-12-14T12:00:00+02:00' },
      { title: 'Summer Blow 2026', startsAt: '2026-12-26T12:00:00+02:00' },
    ];
    expect(albumChoices(events, ['Spin Blow', GENERAL_ALBUM, 'Spring Blow'], 2026)).toEqual({
      season: ['Spring Blow', 'Summer Blow'],
      other: ['Soulful Blow', 'Spin Blow'],
    });
  });
});

describe('latest uploads first', () => {
  it('a photo with a lower order number leads its event, and its event leads the season', () => {
    const items = [photo('old1', 'Spring Blow', 2026, 1), photo('old2', 'Summer Blow', 2026, 2), photo('new', 'Summer Blow', 2026, -1)];
    const season = bySeason(items)[0];
    expect(season.albums.map((a) => a.name)).toEqual(['Summer Blow', 'Spring Blow']);
    expect(season.albums[0].photos.map((p) => p.id)).toEqual(['new', 'old2']);
  });
});
