import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { PageHero } from '../components/Layout';
import { useTitle } from '../lib/useTitle';
import { posterImg } from '../lib/data';
import { splitHeading, useSiteContent } from '../lib/content';

/* The wording comes from Dashboard → Site content (built-in default: the draft written from facts MSB Events supplied). */
export default function About() {
  useTitle('About');
  const img = posterImg('/photos/festival-aerial-night');
  const { about } = useSiteContent();
  return (
    <>
      <PageHero title="About MSB Events" photo="/photos/festival-crowd-day-stage" position="center 65%" />
      <div className="wrap py-20 md:py-28 grid gap-14 lg:grid-cols-[1.3fr_1fr] items-start">
        <div className="space-y-12 text-lg min-w-0">
          {about.map((a, i) => {
            const [lead, last] = splitHeading(a.heading);
            return (
              <section key={i}>
                <h2 className="t-section">{lead} {lead && ' '}<span className="text-leaf">{last}</span></h2>
                <p className="mt-4 text-ink-soft prose-w whitespace-pre-line break-any">{a.body}</p>
              </section>
            );
          })}
          <Link to="/events" className="btn btn-primary btn-lg">See upcoming events <ArrowRight className="btn-arrow text-lime" aria-hidden /></Link>
        </div>
        <figure className="frame aspect-square lg:sticky lg:top-24">
          {img && <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 1024px) 40vw, 100vw" width={img.width} height={img.height} alt="Aerial view of a packed MSB festival field at night" className="w-full h-full object-cover" loading="lazy" decoding="async" />}
        </figure>
      </div>
    </>
  );
}
