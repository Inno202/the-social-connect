import { describe, expect, it } from 'vitest';
import { latestUploads, pickHomeGallery } from '../../src/lib/homeGallery';
import type { GalleryItem } from '../../src/lib/types';

const g = (id: string, order: number, added?: number, src = `/photos/${id}`): GalleryItem => ({ id, src, alt: id, group: 'MSB events', year: 2026, order, added });
const items = [
  g('old-top', -5), g('old-next', 0), g('poster', -9, undefined, '/posters/summer'),
  g('new-1', 3, 1000), g('new-3', 9, 3000), g('new-2', -1, 2000),
];

describe('home gallery', () => {
  it('latest uploads: newest upload time first, then older photos by gallery position; posters left out', () => {
    expect(latestUploads(items).map((x) => x.id)).toEqual(['new-3', 'new-2', 'new-1', 'old-top', 'old-next']);
  });
  it('shows the four latest by default', () => {
    expect(pickHomeGallery(items, { mode: 'recent', ids: ['old-next'] }).map((x) => x.id)).toEqual(['new-3', 'new-2', 'new-1', 'old-top']);
  });
  it('shows chosen photos in the chosen order, filling empty places with the latest, skipping deleted ones', () => {
    expect(pickHomeGallery(items, { mode: 'chosen', ids: ['old-next', 'gone', 'new-1'] }).map((x) => x.id)).toEqual(['old-next', 'new-1', 'new-3', 'new-2']);
    expect(pickHomeGallery(items, { mode: 'chosen', ids: [] }).map((x) => x.id)).toEqual(['new-3', 'new-2', 'new-1', 'old-top']);
  });
});
