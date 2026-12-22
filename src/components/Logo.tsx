import { asset } from '../lib/data';

/** The MSB Events logo (white lettering for dark backgrounds, black for light ones), transparent background.
 *  A vector image, so it stays sharp on every screen and when zoomed. */
export function Logo({ className = 'h-8 w-auto', tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) {
  return (
    <img
      src={asset(tone === 'light' ? '/brand/msb-logo-white.svg' : '/brand/msb-logo-black.svg')}
      width={264}
      height={100}
      alt="MSB Events"
      className={className}
      decoding="async"
    />
  );
}
