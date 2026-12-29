import { describe, expect, it } from 'vitest';
import { mediaFolder, place, MEDIA_ROOT } from '../../src/lib/cloudinary';

describe('Cloudinary folders', () => {
  it('keeps every upload inside the main folder', () => {
    expect(MEDIA_ROOT).toBe('msbmedia');
  });
  it('files event posters per event', () => {
    expect(mediaFolder(place.eventPoster('summer-blow-2026'))).toBe('msbmedia/events/summer-blow-2026');
    expect(mediaFolder(place.eventPoster(''))).toBe('msbmedia/events/new-event');
  });
  it('files gallery photos by season, then album, with safe names', () => {
    expect(mediaFolder(place.gallery('Soulful Blow: VIP & Friends', 2025))).toBe('msbmedia/gallery/2025/soulful-blow-vip-friends');
    expect(mediaFolder(place.gallery('', null))).toBe('msbmedia/gallery/general');
    expect(mediaFolder(place.gallery('../../etc', 2026))).toBe('msbmedia/gallery/2026/etc');
  });
  it('files news and site pictures', () => {
    expect(mediaFolder(place.news())).toBe('msbmedia/news');
    expect(mediaFolder(place.site('calendar'))).toBe('msbmedia/site/calendar');
    expect(mediaFolder(place.site('featured'))).toBe('msbmedia/site/featured');
  });
});
